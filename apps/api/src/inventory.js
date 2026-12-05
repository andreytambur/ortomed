// ORTOMED 08.57.1: server inventory foundation; no DEMO migration or real sales yet.
import {pool,audit} from './db.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowedSide=new Set(['L','R','Universal']);
const plain=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max?v.trim():null;
const money=v=>{
 if(!['string','number'].includes(typeof v)||! /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(String(v)))return null;
 const n=Number(v);return Number.isFinite(n)&&n<1e12?n.toFixed(2):null;
};
const bad=(res,code,status=400)=>res.status(status).json({error:code});
const listSql=`SELECT p.id,p.sku,p.name,p.category,p.purchase_price AS "purchasePrice",p.retail_price AS "retailPrice",p.is_active AS "active",p.created_at AS "createdAt" FROM om_products p`;
function readScope(req,res){
 if(req.user.role==='doctor')return bad(res,'FORBIDDEN',403),false;
 if(req.user.role==='admin')return typeof req.query.branchId==='string'?req.query.branchId:'central';
 if(!req.user.branch_id)return bad(res,'BRANCH_NOT_ASSIGNED',403),false;
 if(req.query.branchId && req.query.branchId!==req.user.branch_id)return bad(res,'FORBIDDEN_BRANCH',403),false;
 return req.user.branch_id;
}
function adminOnly(req,res){if(req.user.role!=='admin')return bad(res,'FORBIDDEN',403),false;return true}
export function registerInventoryRoutes(app,authenticate){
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
