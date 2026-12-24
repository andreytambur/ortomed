// ORTOMED 08.60.1 — public guest order intake, PostgreSQL source of truth.
// No stock reservation, stock deduction, fiscal receipt, card processing, or DEMO import.
import {randomUUID} from 'node:crypto';
import {pool,audit} from './db.js';
import {rateLimit} from 'express-rate-limit';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean=(s,n)=>typeof s==='string'&&s.length<=n?s.trim():null;
const money=n=>Number(n).toFixed(2);
const fail=(res,code,status=400)=>res.status(status).json({error:code});
function normalize(body){
 const kind=body?.customerKind,delivery=body?.deliveryMethod,payment=body?.paymentMethod;
 if(!['person','company'].includes(kind)||!['pickup','address','courier'].includes(delivery)||!['cod','bank','store'].includes(payment))return null;
 if(payment==='store'&&delivery!=='pickup')return null;
 const name=clean(body?.customerName,180),phone=clean(body?.phone,32),email=clean(body?.email,160)?.toLowerCase();
 const city=clean(body?.city??'',120),street=clean(body?.street??'',180),building=clean(body?.building??'',80),postcode=clean(body?.postcode??'',30),note=clean(body?.note??'',500);
 const companyName=clean(body?.companyName??'',180),companyIdno=clean(body?.companyIdno??'',13),companyAddress=clean(body?.companyAddress??'',240);
 if(!name||name.length<2||!phone||phone.replace(/\D/g,'').length<8||!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||city===null||street===null||building===null||postcode===null||note===null||companyName===null||companyIdno===null||companyAddress===null)return null;
 if(delivery!=='pickup'&&(!city||!street))return null;
 if(kind==='company'&&(!companyName||!/^\d{13}$/.test(companyIdno)||!companyAddress))return null;
 if(body?.consent!==true||!uuid.test(body?.requestId??''))return null;
 const items=body?.items;
 if(!Array.isArray(items)||items.length<1||items.length>30)return null;
 const seen=new Set();
 for(const l of items){if(!uuid.test(l?.variantId??'')||!Number.isSafeInteger(l?.quantity)||l.quantity<1||l.quantity>100||seen.has(l.variantId))return null;seen.add(l.variantId)}
 return {requestId:body.requestId,kind,delivery,payment,name,phone,email,city,street,building,postcode,note,companyName,companyIdno,companyAddress,items};
}
// Online processing statuses are administrative only; they never move inventory or pay partners.
const orderTransitions={
 pending:['processing','cancelled'],
 processing:['stock_checked','ready','completed','cancelled'],
 stock_checked:['assigned','ready','completed','cancelled'],
 assigned:['ready','shipped','completed','cancelled'],
 ready:['shipped','completed','cancelled'],
 shipped:['completed','cancelled'],
 completed:[],cancelled:[]
};
export function registerOnlineOrderRoutes(app,authenticate){
 const publicLimiter=rateLimit({windowMs:15*60_000,limit:15,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'TOO_MANY_ATTEMPTS'}});
 const catalogLimiter=rateLimit({windowMs:15*60_000,limit:300,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'TOO_MANY_ATTEMPTS'}});
 app.get('/api/public/catalog',catalogLimiter,async(_req,res,next)=>{
  try{const {rows}=await pool.query(`SELECT v.id AS variant_id,p.id AS product_id,p.sku,p.name,p.category,v.size,v.side,p.retail_price,
   EXISTS(SELECT 1 FROM om_product_photos ph WHERE ph.product_id=p.id) AS has_photo,
   COALESCE(i.quantity,0)::int AS central_quantity
   FROM om_product_variants v JOIN om_products p ON p.id=v.product_id
   LEFT JOIN om_inventory i ON i.variant_id=v.id AND i.branch_id='central'
   WHERE v.is_active=true AND p.is_active=true AND p.retail_price>0
   ORDER BY p.name,v.size,v.side LIMIT 2000`);
   res.json({products:rows.map(r=>({variantId:r.variant_id,productId:r.product_id,hasPhoto:r.has_photo,sku:r.sku,name:r.name,category:r.category,size:r.size,side:r.side,price:Number(r.retail_price),centralQuantity:r.central_quantity}))})
  }catch(e){next(e)}
 });
 app.post('/api/public/orders',publicLimiter,async(req,res,next)=>{
  const o=normalize(req.body);if(!o)return fail(res,'INVALID_ORDER');
  const promoCode=typeof req.body?.promoCode==='string'?req.body.promoCode.trim().toUpperCase():'';
  const referralSlug=typeof req.body?.referralSlug==='string'?req.body.referralSlug.trim().toLowerCase():'';
  if((promoCode&&!/^[A-Z0-9]{4,24}$/.test(promoCode))||(referralSlug&&!/^[a-z0-9][a-z0-9-]{2,63}$/.test(referralSlug)))return fail(res,'INVALID_PARTNER_CODE');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   // Idempotency locks the request before reading prices; retry returns the same order.
   const prev=await client.query('SELECT id,order_number,total FROM om_online_orders WHERE request_id=$1',[o.requestId]);
   if(prev.rowCount){await client.query('COMMIT');return res.json({orderId:prev.rows[0].id,orderNumber:String(prev.rows[0].order_number),total:Number(prev.rows[0].total),status:'pending',replayed:true})}
   // Explicit promo overrides the stored referral link. Both are resolved server-side.
   // An invalid typed promo is rejected rather than silently credited to another blogger.
   let partner=null,partnerSource=null,submittedCode=null;
   if(promoCode){
    const q=await client.query(`SELECT id,commission_percent FROM om_marketing_partners WHERE promo_code=$1 AND is_active=true FOR SHARE`,[promoCode]);
    if(!q.rows.length){await client.query('ROLLBACK');return fail(res,'INVALID_PARTNER_CODE',422)}
    partner=q.rows[0];partnerSource='promo';submittedCode=promoCode;
   }else if(referralSlug){
    const q=await client.query(`SELECT id,commission_percent FROM om_marketing_partners WHERE referral_slug=$1 AND is_active=true FOR SHARE`,[referralSlug]);
    if(q.rows.length){partner=q.rows[0];partnerSource='link';submittedCode=referralSlug}
   }
   const ids=o.items.map(i=>i.variantId);
   const {rows}=await client.query(`SELECT v.id,p.sku,p.name,v.size,v.side,p.retail_price,
    COALESCE(inv.quantity,0)::int AS available FROM om_product_variants v
    JOIN om_products p ON p.id=v.product_id
    LEFT JOIN om_inventory inv ON inv.variant_id=v.id AND inv.branch_id='central'
    WHERE v.id=ANY($1::uuid[]) AND v.is_active AND p.is_active AND p.retail_price>0
    FOR SHARE OF v,p`,[ids]);
   if(rows.length!==ids.length){await client.query('ROLLBACK');return fail(res,'PRODUCT_UNAVAILABLE',409)}
   const byId=new Map(rows.map(r=>[r.id,r]));
   let cents=0;
   for(const item of o.items){const p=byId.get(item.variantId);if(!p||p.available<item.quantity){await client.query('ROLLBACK');return fail(res,'STOCK_NOT_CONFIRMED',409)};cents+=Math.round(Number(p.retail_price)*100)*item.quantity}
   if(cents<=0||cents>1000000000){await client.query('ROLLBACK');return fail(res,'INVALID_TOTAL')}
   const amount=money(cents/100);
   const r=await client.query(`INSERT INTO om_online_orders(request_id,customer_kind,customer_name,customer_phone,customer_email,company_name,company_idno,company_address,delivery_method,delivery_city,delivery_street,delivery_building,delivery_postcode,payment_method,customer_note,subtotal,total)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16)
     RETURNING id,order_number`,[o.requestId,o.kind,o.name,o.phone,o.email,o.companyName,o.companyIdno,o.companyAddress,o.delivery,o.city,o.street,o.building,o.postcode,o.payment,o.note,amount]);
   for(const item of o.items){const p=byId.get(item.variantId),unit=money(p.retail_price);await client.query(`INSERT INTO om_online_order_items(order_id,variant_id,sku,product_name,size,side,quantity,unit_price,subtotal)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[r.rows[0].id,p.id,p.sku,p.name,p.size,p.side,item.quantity,unit,money(Number(unit)*item.quantity)])}
   if(partner){
    await client.query(`INSERT INTO om_partner_online_attributions(order_id,partner_id,attribution_source,submitted_code,percent_snapshot,attributed_total)
     VALUES($1,$2,$3,$4,$5,$6)`,[r.rows[0].id,partner.id,partnerSource,submittedCode,partner.commission_percent,amount]);
   }
   // Durable Telegram outbox: once per new order and active administrator.
   // No stock is reserved or deducted by notification creation.
   await client.query(`INSERT INTO om_telegram_admin_order_notifications(order_id,auth_user_id)
     SELECT $1,u.id FROM auth_users u WHERE u.role='admin' AND u.is_active=true
     ON CONFLICT(order_id,auth_user_id) DO NOTHING`,[r.rows[0].id]);
   await client.query('COMMIT');
   res.status(201).json({orderId:r.rows[0].id,orderNumber:String(r.rows[0].order_number),total:Number(amount),status:'pending'});
  }catch(e){await client.query('ROLLBACK').catch(()=>{});if(e.code==='23505'){
    // Another request with the same requestId committed concurrently.
    try{const q=await pool.query('SELECT id,order_number,total FROM om_online_orders WHERE request_id=$1',[o.requestId]);if(q.rowCount)return res.json({orderId:q.rows[0].id,orderNumber:String(q.rows[0].order_number),total:Number(q.rows[0].total),status:'pending',replayed:true})}catch(_){} }
    next(e)
   }finally{client.release()}
 });
 app.get('/api/online-orders',authenticate,async(req,res,next)=>{
  if(!['admin','sales'].includes(req.user.role))return fail(res,'FORBIDDEN',403);
  try{const {rows}=await pool.query(`SELECT o.id,o.order_number,o.status,o.customer_kind,o.customer_name,o.customer_phone,o.customer_email,o.delivery_method,o.delivery_city,o.delivery_street,o.delivery_building,o.payment_method,o.total,o.created_at,o.customer_note,
   COALESCE(json_agg(json_build_object('sku',i.sku,'name',i.product_name,'size',i.size,'side',i.side,'quantity',i.quantity,'unitPrice',i.unit_price)) FILTER(WHERE i.id IS NOT NULL),'[]'::json) AS items
   FROM om_online_orders o LEFT JOIN om_online_order_items i ON i.order_id=o.id GROUP BY o.id ORDER BY o.created_at DESC LIMIT 200`);
   res.json({orders:rows.map(o=>({...o,orderNumber:String(o.order_number),total:Number(o.total)}))});
  }catch(e){next(e)}
 });
 // Admin-only attribution report. Not commissions due; attribution is preliminary.
 app.get('/api/partners/online-attributions',authenticate,async(req,res,next)=>{
  if(req.user.role!=='admin')return fail(res,'FORBIDDEN',403);
  try{
   const {rows}=await pool.query(`SELECT a.order_id AS "orderId",o.order_number AS "orderNumber",o.status AS "orderStatus",
    a.partner_id AS "partnerId",p.name AS "partnerName",p.promo_code AS "promoCode",
    a.attribution_source AS "source",a.submitted_code AS "submittedCode",
    a.percent_snapshot AS "percentSnapshot",a.attributed_total AS "attributedTotal",a.created_at AS "createdAt"
    FROM om_partner_online_attributions a
    JOIN om_online_orders o ON o.id=a.order_id
    JOIN om_marketing_partners p ON p.id=a.partner_id
    ORDER BY a.created_at DESC LIMIT 500`);
   res.json({attributions:rows.map(r=>({...r,percentSnapshot:Number(r.percentSnapshot),attributedTotal:Number(r.attributedTotal),orderNumber:String(r.orderNumber)}))});
  }catch(e){next(e)}
 });
 // ORTOMED 08.60.2: order details and transactional edits. Admin only, no stock movement.
 app.get('/api/online-orders/:id',authenticate,async(req,res,next)=>{
  if(!['admin','sales'].includes(req.user.role))return fail(res,'FORBIDDEN',403);
  if(!uuid.test(req.params.id))return fail(res,'INVALID_ID');
  try{
   const {rows}=await pool.query('SELECT * FROM om_online_orders WHERE id=$1',[req.params.id]);
   if(!rows.length)return fail(res,'ORDER_NOT_FOUND',404);
   const items=await pool.query(`SELECT i.id,i.variant_id AS "variantId",i.sku,i.product_name AS "name",i.size,i.side,i.quantity,i.unit_price AS "unitPrice",i.subtotal FROM om_online_order_items i WHERE i.order_id=$1 ORDER BY i.sku,i.size,i.side`,[req.params.id]);
   const history=await pool.query(`SELECT h.id,h.action,h.created_at,u.name AS actor,h.before_data,h.after_data FROM om_online_order_history h JOIN auth_users u ON u.id=h.actor_id WHERE h.order_id=$1 ORDER BY h.created_at DESC LIMIT 50`,[req.params.id]);
   return res.json({order:{...rows[0],orderNumber:String(rows[0].order_number),total:Number(rows[0].total),items:items.rows.map(i=>({...i,unitPrice:Number(i.unitPrice),subtotal:Number(i.subtotal)}))},history:history.rows});
  }catch(e){next(e)}
 });
 app.put('/api/online-orders/:id',authenticate,async(req,res,next)=>{
  if(req.user.role!=='admin')return fail(res,'FORBIDDEN',403);
  if(!uuid.test(req.params.id))return fail(res,'INVALID_ID');
  const b=req.body;
  if(!b||!Number.isSafeInteger(b.revision)||b.revision<1||!Array.isArray(b.items)||b.items.length<1||b.items.length>30)return fail(res,'INVALID_ORDER_EDIT');
  const fields=['customer_name','customer_phone','customer_email','company_name','company_idno','company_address','delivery_method','delivery_city','delivery_street','delivery_building','delivery_postcode','payment_method','customer_note'];
  const max=[180,32,160,180,13,240,24,120,180,80,30,20,500];
  const data={};
  for(let k=0;k<fields.length;k++){
   const value=clean(b[fields[k]],max[k]);if(value===null)return fail(res,'INVALID_ORDER_EDIT');data[fields[k]]=value;
  }
  data.customer_email=data.customer_email.toLowerCase();
  if(data.customer_name.length<2||data.customer_phone.replace(/\D/g,'').length<8||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.customer_email))return fail(res,'INVALID_CUSTOMER');
  if(!['pickup','address','courier'].includes(data.delivery_method)||!['cod','bank','store'].includes(data.payment_method)||data.payment_method==='store'&&data.delivery_method!=='pickup'||data.delivery_method!=='pickup'&&(!data.delivery_city||!data.delivery_street))return fail(res,'INVALID_DELIVERY');
  const seen=new Set();
  for(const i of b.items){if(!uuid.test(i?.variantId??'')||!Number.isSafeInteger(i.quantity)||i.quantity<1||i.quantity>1000||seen.has(i.variantId))return fail(res,'INVALID_ITEMS');seen.add(i.variantId)}
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   const q=await c.query('SELECT * FROM om_online_orders WHERE id=$1 FOR UPDATE',[req.params.id]);
   if(!q.rowCount){await c.query('ROLLBACK');return fail(res,'ORDER_NOT_FOUND',404)}
   const old=q.rows[0];
   if(!['pending','processing','stock_checked','assigned','ready'].includes(old.status)){await c.query('ROLLBACK');return fail(res,'ORDER_NOT_EDITABLE',409)}
   if(old.revision!==b.revision){await c.query('ROLLBACK');return fail(res,'ORDER_REVISION_CONFLICT',409)}
   if(old.customer_kind==='company'&&(!data.company_name||!/^\d{13}$/.test(data.company_idno)||!data.company_address)) {await c.query('ROLLBACK');return fail(res,'INVALID_CUSTOMER')}
   const previous=await c.query('SELECT variant_id,sku,product_name,size,side,quantity,unit_price FROM om_online_order_items WHERE order_id=$1 ORDER BY variant_id',[req.params.id]);
   const oldById=new Map(previous.rows.map(i=>[i.variant_id,i]));
   const selected=await c.query(`SELECT v.id,p.sku,p.name,v.size,v.side,p.retail_price FROM om_product_variants v JOIN om_products p ON p.id=v.product_id WHERE v.id=ANY($1::uuid[]) AND v.is_active AND p.is_active AND p.retail_price>0 FOR SHARE OF v,p`,[b.items.map(i=>i.variantId)]);
   if(selected.rows.length!==b.items.length){await c.query('ROLLBACK');return fail(res,'PRODUCT_UNAVAILABLE',409)}
   const byId=new Map(selected.rows.map(i=>[i.id,i]));
   const lines=[];let totalCents=0;
   for(const item of b.items){const prod=byId.get(item.variantId),previousLine=oldById.get(item.variantId);if(!prod){await c.query('ROLLBACK');return fail(res,'PRODUCT_UNAVAILABLE',409)}
    // Preserve quoted unit price for existing line; newly added line uses current retail price.
    const unit=previousLine?Number(previousLine.unit_price):Number(prod.retail_price);
    const cents=Math.round(unit*100);if(!Number.isSafeInteger(cents)||cents<0||cents>100000000){await c.query('ROLLBACK');return fail(res,'INVALID_TOTAL')}
    totalCents+=cents*item.quantity;
    lines.push({variantId:item.variantId,sku:previousLine?.sku??prod.sku,name:previousLine?.product_name??prod.name,size:previousLine?.size??prod.size,side:previousLine?.side??prod.side,quantity:item.quantity,unitPrice:money(unit),subtotal:money(cents*item.quantity/100)});
   }
   if(totalCents<=0||totalCents>1000000000){await c.query('ROLLBACK');return fail(res,'INVALID_TOTAL')}
   const previousSnapshot={fields:Object.fromEntries(fields.map(f=>[f,old[f]])),items:previous.rows,total:old.total,revision:old.revision};
   const updates=fields.map((f,i)=>`${f}=$${i+1}`).join(',');
   await c.query(`UPDATE om_online_orders SET ${updates},subtotal=$14,total=$14,revision=revision+1,updated_at=now() WHERE id=$15`,[...fields.map(f=>data[f]),money(totalCents/100),req.params.id]);
   // An attribution follows the corrected order total; the contractual percentage snapshot stays unchanged.
   await c.query('UPDATE om_partner_online_attributions SET attributed_total=$2 WHERE order_id=$1',[req.params.id,money(totalCents/100)]);
   await c.query('DELETE FROM om_online_order_items WHERE order_id=$1',[req.params.id]);
   for(const i of lines)await c.query(`INSERT INTO om_online_order_items(order_id,variant_id,sku,product_name,size,side,quantity,unit_price,subtotal) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[req.params.id,i.variantId,i.sku,i.name,i.size,i.side,i.quantity,i.unitPrice,i.subtotal]);
   await c.query(`INSERT INTO om_online_order_history(order_id,actor_id,action,before_data,after_data) VALUES($1,$2,'edited',$3::jsonb,$4::jsonb)`,[req.params.id,req.user.id,JSON.stringify(previousSnapshot),JSON.stringify({fields:data,items:lines,total:money(totalCents/100),revision:old.revision+1})]);
   await c.query('COMMIT');return res.json({ok:true,revision:old.revision+1,total:totalCents/100});
  }catch(e){await c.query('ROLLBACK').catch(()=>{});next(e)}finally{c.release()}
 });

 // ORTOMED 08.61.2: controlled, audited status transitions. No stock or payment operations.
 app.patch('/api/online-orders/:id/status',authenticate,async(req,res,next)=>{
  if(req.user.role!=='admin')return fail(res,'FORBIDDEN',403);
  if(!uuid.test(req.params.id))return fail(res,'INVALID_ID');
  const {status,revision}=req.body??{};
  const note=clean(req.body?.note??'',500);
  if(typeof status!=='string'||!Object.hasOwn(orderTransitions,status)||!Number.isSafeInteger(revision)||revision<1||note===null)return fail(res,'INVALID_STATUS_CHANGE');
  if(status==='cancelled'&&note.length<3)return fail(res,'CANCELLATION_REASON_REQUIRED');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   const q=await client.query('SELECT id,status,revision,order_number,total FROM om_online_orders WHERE id=$1 FOR UPDATE',[req.params.id]);
   if(!q.rowCount){await client.query('ROLLBACK');return fail(res,'ORDER_NOT_FOUND',404)}
   const old=q.rows[0];
   if(old.revision!==revision){await client.query('ROLLBACK');return fail(res,'ORDER_REVISION_CONFLICT',409)}
   if(!orderTransitions[old.status]?.includes(status)) {await client.query('ROLLBACK');return fail(res,'INVALID_STATUS_TRANSITION',409)}
   await client.query('UPDATE om_online_orders SET status=$2,revision=revision+1,updated_at=now() WHERE id=$1',[req.params.id,status]);
   await client.query(`INSERT INTO om_online_order_history(order_id,actor_id,action,before_data,after_data)
    VALUES($1,$2,'status_changed',$3::jsonb,$4::jsonb)`,[req.params.id,req.user.id,
    JSON.stringify({status:old.status,revision:old.revision,total:Number(old.total)}),
    JSON.stringify({status,note,revision:old.revision+1,total:Number(old.total)})]);
   await client.query('COMMIT');
   res.json({ok:true,status,revision:old.revision+1});
  }catch(e){await client.query('ROLLBACK').catch(()=>{});next(e)}finally{client.release()}
 });

}
