// ORTOMED 08.57.1: server inventory foundation; no DEMO migration or real sales yet.
import {pool,audit} from './db.js';
import express from 'express';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowedSide=new Set(['L','R','Universal']);
const plain=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max?v.trim():null;
const money=v=>{
 if(!['string','number'].includes(typeof v)||! /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(String(v)))return null;
 const n=Number(v);return Number.isFinite(n)&&n<1e12?n.toFixed(2):null;
};
const bad=(res,code,status=400)=>res.status(status).json({error:code});
const photoBytesMax=2*1024*1024;
const photoType=(buffer)=>{
 if(!Buffer.isBuffer(buffer))return null;
 if(buffer.length>=3&&buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff)return 'image/jpeg';
 if(buffer.length>=8&&buffer.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'image/png';
 if(buffer.length>=12&&buffer.subarray(0,4).toString('ascii')==='RIFF'&&buffer.subarray(8,12).toString('ascii')==='WEBP')return 'image/webp';
 return null;
};
const listSql=`SELECT p.id,p.sku,p.name,p.category,p.purchase_price AS "purchasePrice",p.retail_price AS "retailPrice",p.is_active AS "active",p.created_at AS "createdAt",EXISTS(SELECT 1 FROM om_product_photos ph WHERE ph.product_id=p.id) AS "hasPhoto" FROM om_products p`;
function readScope(req,res){
 if(req.user.role==='doctor')return bad(res,'FORBIDDEN',403),false;
 if(req.user.role==='admin')return typeof req.query.branchId==='string'?req.query.branchId:'central';
 if(!req.user.branch_id)return bad(res,'BRANCH_NOT_ASSIGNED',403),false;
 if(req.query.branchId && req.query.branchId!==req.user.branch_id)return bad(res,'FORBIDDEN_BRANCH',403),false;
 return req.user.branch_id;
}
function adminOnly(req,res){if(req.user.role!=='admin')return bad(res,'FORBIDDEN',403),false;return true}
export function registerInventoryRoutes(app,authenticate){
 // Images contain public product data only; raw bytes live in PostgreSQL, not localStorage.
 app.get('/api/inventory/products/:productId/photo',async(req,res,next)=>{
  if(!uuid.test(req.params.productId))return bad(res,'INVALID_ID');
  try{
   const {rows}=await pool.query(`SELECT ph.mime_type,ph.image_data FROM om_product_photos ph
    JOIN om_products p ON p.id=ph.product_id WHERE p.id=$1 AND p.is_active=true`,[req.params.productId]);
   if(!rows.length)return res.status(404).end();
   // Product photos are public assets loaded by the web app on a different localhost port.
   // Helmet defaults to CORP same-origin, which blocks <img> on localhost:5173.
   res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
   res.setHeader('Content-Type',rows[0].mime_type);
   res.setHeader('Cache-Control','public, max-age=60');
   res.setHeader('X-Content-Type-Options','nosniff');
   return res.send(rows[0].image_data);
  }catch(e){next(e)}
 });
 app.put('/api/inventory/products/:productId/photo',authenticate,
  express.raw({type:['image/jpeg','image/png','image/webp'],limit:'2mb'}),async(req,res,next)=>{
   if(!adminOnly(req,res))return;
   if(!uuid.test(req.params.productId))return bad(res,'INVALID_ID');
   const actual=photoType(req.body);
   if(!actual||actual!==req.headers['content-type']?.split(';')[0]||req.body.length>photoBytesMax)
    return bad(res,'INVALID_IMAGE');
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    const product=await client.query('SELECT id,sku FROM om_products WHERE id=$1 FOR UPDATE',[req.params.productId]);
    if(!product.rowCount){await client.query('ROLLBACK');return bad(res,'NOT_FOUND',404)}
    await client.query(`INSERT INTO om_product_photos(product_id,mime_type,image_data,updated_by)
     VALUES($1,$2,$3,$4) ON CONFLICT(product_id) DO UPDATE SET
     mime_type=excluded.mime_type,image_data=excluded.image_data,updated_by=excluded.updated_by,updated_at=now()`,
     [req.params.productId,actual,req.body,req.user.id]);
    await audit(client,req.user.id,'PRODUCT_PHOTO_UPDATED',null,{productId:req.params.productId,sku:product.rows[0].sku});
    await client.query('COMMIT');return res.json({ok:true});
   }catch(e){await client.query('ROLLBACK');next(e)}finally{client.release()}
  });
 app.delete('/api/inventory/products/:productId/photo',authenticate,async(req,res,next)=>{
  if(!adminOnly(req,res))return;
  if(!uuid.test(req.params.productId))return bad(res,'INVALID_ID');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   const product=await client.query('SELECT sku FROM om_products WHERE id=$1 FOR UPDATE',[req.params.productId]);
   if(!product.rowCount){await client.query('ROLLBACK');return bad(res,'NOT_FOUND',404)}
   await client.query('DELETE FROM om_product_photos WHERE product_id=$1',[req.params.productId]);
   await audit(client,req.user.id,'PRODUCT_PHOTO_REMOVED',null,{productId:req.params.productId,sku:product.rows[0].sku});
   await client.query('COMMIT');res.json({ok:true});
  }catch(e){await client.query('ROLLBACK');next(e)}finally{client.release()}
 });
 // Additional gallery images. The existing /photo endpoint remains the primary image
 // for the public catalog and Telegram; all previous images are preserved.
 app.get('/api/inventory/products/:productId/gallery',async(req,res,next)=>{
  if(!uuid.test(req.params.productId))return bad(res,'INVALID_ID');
  try{
   const {rows}=await pool.query(`SELECT id,sort_order AS "sortOrder" FROM om_product_gallery
    WHERE product_id=$1 ORDER BY sort_order,created_at,id`,[req.params.productId]);
   res.json({photos:rows});
  }catch(e){next(e)}
 });
 app.get('/api/inventory/gallery/:photoId/image',async(req,res,next)=>{
  if(!uuid.test(req.params.photoId))return bad(res,'INVALID_ID');
  try{
   const {rows}=await pool.query(`SELECT g.mime_type,g.image_data FROM om_product_gallery g
    JOIN om_products p ON p.id=g.product_id WHERE g.id=$1 AND p.is_active=true`,[req.params.photoId]);
   if(!rows.length)return res.status(404).end();
   res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
   res.setHeader('Content-Type',rows[0].mime_type);
   res.setHeader('Cache-Control','public, max-age=60');
   res.setHeader('X-Content-Type-Options','nosniff');
   res.send(rows[0].image_data);
  }catch(e){next(e)}
 });
 app.put('/api/inventory/products/:productId/gallery',authenticate,
  express.raw({type:['image/jpeg','image/png','image/webp'],limit:'2mb'}),async(req,res,next)=>{
   if(!adminOnly(req,res))return;
   if(!uuid.test(req.params.productId))return bad(res,'INVALID_ID');
   const actual=photoType(req.body);
   if(!actual||actual!==req.headers['content-type']?.split(';')[0]||req.body.length>photoBytesMax)
    return bad(res,'INVALID_IMAGE');
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    const product=await client.query('SELECT sku FROM om_products WHERE id=$1 FOR UPDATE',[req.params.productId]);
    if(!product.rowCount){await client.query('ROLLBACK');return bad(res,'NOT_FOUND',404)}
    const result=await client.query(`SELECT count(*)::int AS n,COALESCE(max(sort_order),0)::int AS last
     FROM om_product_gallery WHERE product_id=$1`,[req.params.productId]);
    if(result.rows[0].n>=5){await client.query('ROLLBACK');return bad(res,'GALLERY_LIMIT_REACHED',409)}
    const created=await client.query(`INSERT INTO om_product_gallery(product_id,mime_type,image_data,sort_order,created_by)
     VALUES($1,$2,$3,$4,$5) RETURNING id`,[req.params.productId,actual,req.body,result.rows[0].last+1,req.user.id]);
    await audit(client,req.user.id,'PRODUCT_GALLERY_PHOTO_ADDED',null,{productId:req.params.productId,sku:product.rows[0].sku,photoId:created.rows[0].id});
    await client.query('COMMIT');res.status(201).json({ok:true,id:created.rows[0].id});
   }catch(e){await client.query('ROLLBACK').catch(()=>{});next(e)}finally{client.release()}
  });
 // POST intentionally: the current project CORS allowlist does not include DELETE.
 app.post('/api/inventory/products/:productId/gallery/:photoId/remove',authenticate,async(req,res,next)=>{
  if(!adminOnly(req,res))return;
  if(!uuid.test(req.params.productId)||!uuid.test(req.params.photoId))return bad(res,'INVALID_ID');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   const product=await client.query('SELECT sku FROM om_products WHERE id=$1 FOR UPDATE',[req.params.productId]);
   if(!product.rowCount){await client.query('ROLLBACK');return bad(res,'NOT_FOUND',404)}
   const deleted=await client.query('DELETE FROM om_product_gallery WHERE id=$1 AND product_id=$2 RETURNING id',[req.params.photoId,req.params.productId]);
   if(!deleted.rowCount){await client.query('ROLLBACK');return bad(res,'NOT_FOUND',404)}
   await audit(client,req.user.id,'PRODUCT_GALLERY_PHOTO_REMOVED',null,{productId:req.params.productId,sku:product.rows[0].sku,photoId:req.params.photoId});
   await client.query('COMMIT');res.json({ok:true});
  }catch(e){await client.query('ROLLBACK').catch(()=>{});next(e)}finally{client.release()}
 });
 app.post('/api/inventory/products/:productId/gallery/order',authenticate,async(req,res,next)=>{
  if(!adminOnly(req,res))return;
  if(!uuid.test(req.params.productId))return bad(res,'INVALID_ID');
  const ids=req.body?.ids;
  if(!Array.isArray(ids)||ids.length>5||ids.some(x=>!uuid.test(x))||new Set(ids).size!==ids.length)return bad(res,'INVALID_ORDER');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   const product=await client.query('SELECT sku FROM om_products WHERE id=$1 FOR UPDATE',[req.params.productId]);
   if(!product.rowCount){await client.query('ROLLBACK');return bad(res,'NOT_FOUND',404)}
   const current=await client.query('SELECT id FROM om_product_gallery WHERE product_id=$1 FOR UPDATE',[req.params.productId]);
   if(current.rowCount!==ids.length||current.rows.some(row=>!ids.includes(row.id))){await client.query('ROLLBACK');return bad(res,'GALLERY_CHANGED',409)}
   for(let i=0;i<ids.length;i++)await client.query('UPDATE om_product_gallery SET sort_order=$3 WHERE id=$1 AND product_id=$2',[ids[i],req.params.productId,i+1]);
   await audit(client,req.user.id,'PRODUCT_GALLERY_REORDERED',null,{productId:req.params.productId,sku:product.rows[0].sku,photoIds:ids});
   await client.query('COMMIT');res.json({ok:true});
  }catch(e){await client.query('ROLLBACK').catch(()=>{});next(e)}finally{client.release()}
 });
 // CORS-friendly alias for removing the legacy primary photo (DELETE remains for older clients).
 app.post('/api/inventory/products/:productId/photo/remove',authenticate,async(req,res,next)=>{
  if(!adminOnly(req,res))return;
  if(!uuid.test(req.params.productId))return bad(res,'INVALID_ID');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   const p=await client.query('SELECT sku FROM om_products WHERE id=$1 FOR UPDATE',[req.params.productId]);
   if(!p.rowCount){await client.query('ROLLBACK');return bad(res,'NOT_FOUND',404)}
   await client.query('DELETE FROM om_product_photos WHERE product_id=$1',[req.params.productId]);
   await audit(client,req.user.id,'PRODUCT_PHOTO_REMOVED',null,{productId:req.params.productId,sku:p.rows[0].sku});
   await client.query('COMMIT');res.json({ok:true});
  }catch(e){await client.query('ROLLBACK').catch(()=>{});next(e)}finally{client.release()}
 });
 app.get('/api/inventory/catalog',authenticate,async(req,res,next)=>{
  const branchId=readScope(req,res);if(branchId===false)return;
  try{
   const b=await pool.query('SELECT id,name FROM om_branches WHERE id=$1',[branchId]);
   if(!b.rows[0])return bad(res,'INVALID_BRANCH',404);
   const products=await pool.query(`${listSql} WHERE p.is_active=true OR $1::boolean ORDER BY p.name LIMIT 500`,[req.user.role==='admin']);
   const variants=await pool.query(`SELECT v.id,v.product_id AS "productId",v.size,v.side,v.is_active AS "active",COALESCE(i.quantity,0)::int AS quantity
    FROM om_product_variants v LEFT JOIN om_inventory i ON i.variant_id=v.id AND i.branch_id=$1
    JOIN om_products p ON p.id=v.product_id WHERE (v.is_active AND p.is_active) OR $2::boolean
    ORDER BY p.name,v.size,v.side LIMIT 4000`,[branchId,req.user.role==='admin']);
   const safe=req.user.role==='admin'?products.rows:products.rows.map(({purchasePrice,...p})=>p);
   res.json({branch:b.rows[0],products:safe,variants:variants.rows});
  }catch(e){next(e)}
 });
 app.post('/api/inventory/products',authenticate,async(req,res,next)=>{
  if(!adminOnly(req,res))return;
  const sku=plain(req.body?.sku,64),name=plain(req.body?.name,240),category=req.body?.category===''?'':plain(req.body?.category??'',100);
  const purchase=money(req.body?.purchasePrice),retail=money(req.body?.retailPrice);
  if(!sku||!name||name.length<2||category===null&&req.body?.category!==''||purchase===null||retail===null)return bad(res,'INVALID_PRODUCT');
  const client=await pool.connect();try{await client.query('BEGIN');
   const {rows}=await client.query(`INSERT INTO om_products(sku,name,category,purchase_price,retail_price) VALUES($1,$2,$3,$4,$5) RETURNING id`,[sku,name,category||'',purchase,retail]);
   await audit(client,req.user.id,'INVENTORY_PRODUCT_CREATED',null,{productId:rows[0].id,sku});
   await client.query('COMMIT');res.status(201).json({id:rows[0].id});
  }catch(e){await client.query('ROLLBACK');if(e.code==='23505')return bad(res,'SKU_EXISTS',409);next(e)}finally{client.release()}
 });
 // SKU is a business-facing label, not the internal product identity.
 // Product UUIDs, variant UUIDs, stock, sales and order references remain stable.
 app.patch('/api/inventory/products/:productId',authenticate,async(req,res,next)=>{
  if(!adminOnly(req,res))return;
  if(!uuid.test(req.params.productId))return bad(res,'INVALID_ID');
  const body=req.body;
  if(!body||typeof body!=='object'||Array.isArray(body))return bad(res,'INVALID_PRODUCT_EDIT');
  const keys=Object.keys(body).sort().join(',');
  if(keys!=='active,category,name,purchasePrice,retailPrice'&&
     keys!=='active,category,name,purchasePrice,retailPrice,sku')return bad(res,'INVALID_PRODUCT_EDIT');
  const name=plain(body.name,240);
  const category=body.category===''?'':plain(body.category,100);
  const purchase=money(body.purchasePrice),retail=money(body.retailPrice);
  const hasSku=Object.prototype.hasOwnProperty.call(body,'sku');
  const sku=hasSku?plain(body.sku,64):null;
  if(!name||name.length<2||category===null||purchase===null||retail===null||
     typeof body.active!=='boolean'||(hasSku&&(!sku||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(sku))))
   return bad(res,'INVALID_PRODUCT_EDIT');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   const oldResult=await client.query(`SELECT id,sku,name,category,purchase_price,retail_price,is_active
    FROM om_products WHERE id=$1 FOR UPDATE`,[req.params.productId]);
   if(!oldResult.rowCount){await client.query('ROLLBACK');return bad(res,'NOT_FOUND',404)}
   const old=oldResult.rows[0];
   const newSku=hasSku?sku:old.sku;
   if(newSku!==old.sku){
    const collision=await client.query('SELECT id FROM om_products WHERE lower(sku)=lower($1) AND id<>$2 LIMIT 1',[newSku,old.id]);
    if(collision.rowCount){await client.query('ROLLBACK');return bad(res,'SKU_EXISTS',409)}
   }
   const updated=await client.query(`UPDATE om_products SET sku=$2,name=$3,category=$4,
    purchase_price=$5,retail_price=$6,is_active=$7,updated_at=now()
    WHERE id=$1 RETURNING id,sku,name,category,purchase_price AS "purchasePrice",
    retail_price AS "retailPrice",is_active AS active`,
    [old.id,newSku,name,category,purchase,retail,body.active]);
   await audit(client,req.user.id,'INVENTORY_PRODUCT_UPDATED',null,{
    productId:old.id,sku:old.sku,newSku,
    before:{sku:old.sku,name:old.name,category:old.category,purchasePrice:old.purchase_price,
     retailPrice:old.retail_price,active:old.is_active},
    after:{sku:newSku,name,category,purchasePrice:purchase,retailPrice:retail,active:body.active}
   });
   await client.query('COMMIT');
   res.json({product:updated.rows[0]});
  }catch(e){await client.query('ROLLBACK').catch(()=>{});if(e.code==='23505')return bad(res,'SKU_EXISTS',409);next(e)}finally{client.release()}
 });
 app.post('/api/inventory/products/:productId/variants',authenticate,async(req,res,next)=>{
  if(!adminOnly(req,res))return;
  if(!uuid.test(req.params.productId))return bad(res,'INVALID_ID');
  const size=plain(req.body?.size,60),side=req.body?.side;
  if(!size||!allowedSide.has(side))return bad(res,'INVALID_VARIANT');
  const client=await pool.connect();try{await client.query('BEGIN');
   const {rows}=await client.query('INSERT INTO om_product_variants(product_id,size,side) VALUES($1,$2,$3) RETURNING id',[req.params.productId,size,side]);
   await audit(client,req.user.id,'INVENTORY_VARIANT_CREATED',null,{productId:req.params.productId,variantId:rows[0].id,size,side});
   await client.query('COMMIT');res.status(201).json({id:rows[0].id});
  }catch(e){await client.query('ROLLBACK');if(e.code==='23505')return bad(res,'VARIANT_EXISTS',409);if(e.code==='23503')return bad(res,'INVALID_PRODUCT',404);next(e)}finally{client.release()}
 });
 app.post('/api/inventory/adjustments',authenticate,async(req,res,next)=>{
  if(!adminOnly(req,res))return;
  const {branchId,variantId}=req.body||{},reason=plain(req.body?.reason,500),delta=req.body?.delta;
  if(typeof branchId!=='string'||!uuid.test(variantId)||!Number.isSafeInteger(delta)||delta===0||Math.abs(delta)>1000000||!reason||reason.length<3)return bad(res,'INVALID_ADJUSTMENT');
  const client=await pool.connect();try{await client.query('BEGIN');
   const branch=await client.query('SELECT id FROM om_branches WHERE id=$1 AND is_active=true',[branchId]);
   const variant=await client.query(`SELECT v.id FROM om_product_variants v JOIN om_products p ON p.id=v.product_id WHERE v.id=$1 AND v.is_active AND p.is_active`,[variantId]);
   if(!branch.rows[0]||!variant.rows[0]){await client.query('ROLLBACK');return bad(res,'INVALID_BRANCH_OR_VARIANT',409)}
   // Serialize competing changes for the same (branch,variant), including the first insert.
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[branchId+':'+variantId]);
   await client.query('INSERT INTO om_inventory(branch_id,variant_id,quantity) VALUES($1,$2,0) ON CONFLICT DO NOTHING',[branchId,variantId]);
   const found=await client.query('SELECT quantity FROM om_inventory WHERE branch_id=$1 AND variant_id=$2 FOR UPDATE',[branchId,variantId]);
   const before=found.rows[0].quantity,after=before+delta;
   if(after<0||!Number.isSafeInteger(after)||after>2147483647){await client.query('ROLLBACK');return bad(res,'INSUFFICIENT_STOCK',409)}
   await client.query('UPDATE om_inventory SET quantity=$3,updated_at=now() WHERE branch_id=$1 AND variant_id=$2',[branchId,variantId,after]);
   const {rows}=await client.query(`INSERT INTO om_inventory_adjustments(branch_id,variant_id,actor_id,delta,before_quantity,after_quantity,reason)
    VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,[branchId,variantId,req.user.id,delta,before,after,reason]);
   await audit(client,req.user.id,'INVENTORY_ADJUSTED',null,{adjustmentId:rows[0].id,branchId,variantId,delta,before,after});
   await client.query('COMMIT');res.status(201).json({ok:true,id:rows[0].id,quantity:after});
  }catch(e){await client.query('ROLLBACK');next(e)}finally{client.release()}
 });
 app.get('/api/inventory/adjustments',authenticate,async(req,res,next)=>{
  const branchId=readScope(req,res);if(branchId===false)return;
  try{const {rows}=await pool.query(`SELECT a.id,a.created_at AS "createdAt",a.delta,a.before_quantity AS "beforeQuantity",a.after_quantity AS "afterQuantity",a.reason,p.sku,p.name,v.size,v.side,u.name AS "operator"
    FROM om_inventory_adjustments a JOIN om_product_variants v ON v.id=a.variant_id JOIN om_products p ON p.id=v.product_id JOIN auth_users u ON u.id=a.actor_id
    WHERE a.branch_id=$1 ORDER BY a.created_at DESC LIMIT 100`,[branchId]);res.json({adjustments:rows})}catch(e){next(e)}
 });
}
