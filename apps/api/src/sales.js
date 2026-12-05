// ORTOMED 08.57.3. Sales are server-side atomic, never from DEMO/localStorage.
import {pool,audit} from './db.js';
import {can} from './security.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad=(res,error,status=400)=>res.status(status).json({error});
const formatCents=n=>(n/100).toFixed(2);
const cents=value=>{const s=String(value);if(!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(s))return null;const p=s.split('.');const n=Number(p[0])*100+Number((p[1]||'').padEnd(2,'0'));return Number.isSafeInteger(n)?n:null};
const selectSales=`SELECT s.id,s.request_id AS "requestId",s.branch_id AS "branchId",b.name AS "branchName",s.shift_id AS "shiftId",s.seller_id AS "sellerId",u.name AS "sellerName",s.payment_method AS "paymentMethod",s.total,s.note,s.doctor_id AS "doctorId",d.name AS "doctorName",s.created_at AS "createdAt" FROM om_sales s JOIN om_branches b ON b.id=s.branch_id JOIN auth_users u ON u.id=s.seller_id LEFT JOIN om_medical_consultants d ON d.id=s.doctor_id`;
export function registerSalesRoutes(app,authenticate){
 const allow=(req,res,next)=>can(req.user,'sales:write')?next():bad(res,'FORBIDDEN',403);
 const branch=(req,res)=>{
  if(req.user.role==='admin')return req.body?.branchId||req.query?.branchId||'central';
  if(!req.user.branch_id){bad(res,'BRANCH_NOT_ASSIGNED',403);return false}
  const provided=req.body?.branchId||req.query?.branchId;
  if(provided&&provided!==req.user.branch_id){bad(res,'FORBIDDEN_BRANCH',403);return false}
  return req.user.branch_id;
 };
 app.get('/api/sales',authenticate,allow,async(req,res,next)=>{
  const branchId=branch(req,res);if(branchId===false)return;
  try{
   const {rows}=await pool.query(`${selectSales} WHERE s.branch_id=$1 ORDER BY s.created_at DESC LIMIT 100`,[branchId]);
   res.json({sales:rows});
  }catch(e){next(e)}
 });
 app.post('/api/sales',authenticate,allow,async(req,res,next)=>{
  const branchId=branch(req,res);if(branchId===false)return;
  const requestId=req.body?.requestId,method=req.body?.paymentMethod,note=req.body?.note??'',items=req.body?.items,doctorId=req.body?.doctorId||null;
  if((doctorId!==null&&(typeof doctorId!=='string'||!uuid.test(doctorId)))||typeof branchId!=='string'||!uuid.test(requestId)||!['cash','card','bank'].includes(method)||typeof note!=='string'||note.length>500||!Array.isArray(items)||items.length<1||items.length>40)return bad(res,'INVALID_SALE');
  if(items.some(i=>!i||!uuid.test(i.variantId)||!Number.isSafeInteger(i.quantity)||i.quantity<1||i.quantity>1000000))return bad(res,'INVALID_SALE');
  if(new Set(items.map(i=>i.variantId)).size!==items.length)return bad(res,'DUPLICATE_VARIANT');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   // The shift row is locked first, so close and sale cannot race.
   const shift=await client.query(`SELECT s.id,s.opened_by FROM om_cash_shifts s JOIN om_branches b ON b.id=s.branch_id WHERE s.branch_id=$1 AND s.status='open' AND b.is_active=true FOR UPDATE OF s`,[branchId]);
   if(!shift.rowCount){await client.query('ROLLBACK');return bad(res,'NO_OPEN_SHIFT',409)}
   const shiftId=shift.rows[0].id;
   let doctorPercent=null;
   if(doctorId){const medic=await client.query('SELECT percent FROM om_medical_consultants WHERE id=$1 AND is_active=true FOR SHARE',[doctorId]);if(!medic.rowCount){await client.query('ROLLBACK');return bad(res,'INVALID_MEDIC',409)}doctorPercent=medic.rows[0].percent;}
   // First matching idempotency request always wins; repeat requests return stored result.
   const duplicate=await client.query('SELECT id,branch_id,total FROM om_sales WHERE request_id=$1',[requestId]);
   if(duplicate.rowCount){await client.query('ROLLBACK');if(duplicate.rows[0].branch_id!==branchId)return bad(res,'IDEMPOTENCY_CONFLICT',409);return res.json({ok:true,id:duplicate.rows[0].id,total:duplicate.rows[0].total,replayed:true})}
   const saleLines=[];
   let totalCents=0;
   // Consistent lock order prevents deadlocks for multi-item sales.
   for(const i of [...items].sort((a,b)=>a.variantId.localeCompare(b.variantId))){
    const variant=await client.query(`SELECT v.id,v.size,v.side,p.sku,p.name,p.retail_price FROM om_product_variants v JOIN om_products p ON p.id=v.product_id WHERE v.id=$1 AND v.is_active=true AND p.is_active=true`,[i.variantId]);
    if(!variant.rowCount){await client.query('ROLLBACK');return bad(res,'INVALID_VARIANT',409)}
    const v=variant.rows[0];const price=cents(v.retail_price);
    if(price===null||price<=0){await client.query('ROLLBACK');return bad(res,'INVALID_PRICE',409)}
    const line=price*i.quantity;
    if(!Number.isSafeInteger(line)||!Number.isSafeInteger(totalCents+line)||totalCents+line>99999999999999){await client.query('ROLLBACK');return bad(res,'INVALID_AMOUNT')}
    totalCents+=line;
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[branchId+':'+i.variantId]);
    await client.query('INSERT INTO om_inventory(branch_id,variant_id,quantity) VALUES($1,$2,0) ON CONFLICT DO NOTHING',[branchId,i.variantId]);
    const inv=await client.query('SELECT quantity FROM om_inventory WHERE branch_id=$1 AND variant_id=$2 FOR UPDATE',[branchId,i.variantId]);
    const before=inv.rows[0].quantity;
    if(before<i.quantity){await client.query('ROLLBACK');return bad(res,'INSUFFICIENT_STOCK',409)}
    saleLines.push({v,quantity:i.quantity,price,subtotal:line,before});
   }
   const {rows}=await client.query(`INSERT INTO om_sales(request_id,branch_id,shift_id,seller_id,payment_method,total,note,doctor_id,doctor_percent) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,[requestId,branchId,shiftId,req.user.id,method,formatCents(totalCents),note.trim(),doctorId,doctorPercent]);
   const saleId=rows[0].id;
   for(const line of saleLines){
    const {v,quantity,price,subtotal,before}=line;
    await client.query(`INSERT INTO om_sale_items(sale_id,variant_id,sku,product_name,size,side,quantity,unit_price,subtotal) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[saleId,v.id,v.sku,v.name,v.size,v.side,quantity,formatCents(price),formatCents(subtotal)]);
    await client.query('UPDATE om_inventory SET quantity=$3,updated_at=now() WHERE branch_id=$1 AND variant_id=$2',[branchId,v.id,before-quantity]);
    await client.query(`INSERT INTO om_inventory_adjustments(branch_id,variant_id,actor_id,delta,before_quantity,after_quantity,reason) VALUES($1,$2,$3,$4,$5,$6,$7)`,[branchId,v.id,req.user.id,-quantity,before,before-quantity,`Vânzare ${saleId}`]);
   }
   await audit(client,req.user.id,'SALE_CREATED',null,{saleId,branchId,shiftId,paymentMethod:method,total:formatCents(totalCents),items:saleLines.length,doctorId});
   await client.query('COMMIT');res.status(201).json({ok:true,id:saleId,total:formatCents(totalCents)});
  }catch(e){await client.query('ROLLBACK');if(e.code==='23505'&&e.constraint==='om_sales_request_id_key'){
   try{const {rows}=await pool.query('SELECT id,branch_id,total FROM om_sales WHERE request_id=$1',[requestId]);if(rows[0]?.branch_id===branchId)return res.json({ok:true,id:rows[0].id,total:rows[0].total,replayed:true})}catch{}
   return bad(res,'IDEMPOTENCY_CONFLICT',409);
  }next(e)}finally{client.release()}
 });
}
