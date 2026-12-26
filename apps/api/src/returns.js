// ORTOMED 08.57.4: internal returns ledger; no payment processor or fiscal refund.
import {pool,audit} from './db.js';
import {can} from './security.js';
import {refundLineCents} from './discountPricing.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad=(res,error,status=400)=>res.status(status).json({error});
const toCents=(n)=>Math.round(Number(n)*100);
const money=(n)=>(n/100).toFixed(2);
export function registerReturnRoutes(app,authenticate){
 const allow=(req,res,next)=>can(req.user,'sales:write')?next():bad(res,'FORBIDDEN',403);
 const scoped=(req,res)=>{
  if(req.user.role==='admin')return req.body?.branchId||req.query?.branchId||'central';
  if(!req.user.branch_id){bad(res,'BRANCH_NOT_ASSIGNED',403);return false}
  const chosen=req.body?.branchId||req.query?.branchId;
  if(chosen&&chosen!==req.user.branch_id){bad(res,'FORBIDDEN_BRANCH',403);return false}
  return req.user.branch_id;
 };
 app.get('/api/returns',authenticate,allow,async(req,res,next)=>{
  const branchId=scoped(req,res);if(branchId===false)return;
  try{const {rows}=await pool.query(`SELECT r.id,r.sale_id AS "saleId",r.branch_id AS "branchId",r.amount,r.refund_method AS "refundMethod",r.reason,r.created_at AS "createdAt",u.name AS "operatorName" FROM om_returns r JOIN auth_users u ON u.id=r.operator_id WHERE r.branch_id=$1 ORDER BY r.created_at DESC LIMIT 100`,[branchId]);res.json({returns:rows})}catch(e){next(e)}
 });
 app.get('/api/returns/sales/:id',authenticate,allow,async(req,res,next)=>{
  const branchId=scoped(req,res);if(branchId===false)return;
  if(!uuid.test(req.params.id))return bad(res,'INVALID_ID');
  try{
   const sale=await pool.query(`SELECT id,branch_id AS "branchId",payment_method AS "paymentMethod",total,created_at AS "createdAt" FROM om_sales WHERE id=$1 AND branch_id=$2`,[req.params.id,branchId]);
   if(!sale.rowCount)return bad(res,'SALE_NOT_FOUND',404);
   const {rows}=await pool.query(`SELECT i.id AS "saleItemId",i.variant_id AS "variantId",i.sku,i.product_name AS "productName",i.size,i.side,i.quantity,i.unit_price AS "unitPrice",i.subtotal,COALESCE((SELECT sum(ri.quantity)::integer FROM om_return_items ri JOIN om_returns r ON r.id=ri.return_id WHERE ri.sale_item_id=i.id),0) AS "returnedQuantity" FROM om_sale_items i WHERE i.sale_id=$1 ORDER BY i.sku,i.size,i.side`,[req.params.id]);
   res.json({sale:sale.rows[0],items:rows});
  }catch(e){next(e)}
 });
 app.post('/api/returns',authenticate,allow,async(req,res,next)=>{
  const branchId=scoped(req,res);if(branchId===false)return;
  const {requestId,saleId,items,reason}=req.body||{};
  if(!uuid.test(requestId)||!uuid.test(saleId)||!Array.isArray(items)||items.length<1||items.length>40||typeof reason!=='string'||reason.trim().length<3||reason.trim().length>500||items.some(x=>!x||!uuid.test(x.saleItemId)||!Number.isSafeInteger(x.quantity)||x.quantity<1||x.quantity>1000000)||new Set(items.map(x=>x.saleItemId)).size!==items.length)return bad(res,'INVALID_RETURN');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   // A retry of an already committed return must be safe even if its shift has since closed.
   const existing=await client.query('SELECT id,sale_id,branch_id,amount FROM om_returns WHERE request_id=$1',[requestId]);
   if(existing.rowCount){await client.query('ROLLBACK');if(existing.rows[0].sale_id!==saleId||existing.rows[0].branch_id!==branchId)return bad(res,'IDEMPOTENCY_CONFLICT',409);return res.json({ok:true,id:existing.rows[0].id,amount:existing.rows[0].amount,replayed:true})}
   // Hold shift lock first: the same order is used by sales, cash movements and shift closure.
   const {rows:shifts}=await client.query(`SELECT s.id FROM om_cash_shifts s JOIN om_branches b ON b.id=s.branch_id WHERE s.branch_id=$1 AND s.status='open' AND b.is_active=true FOR UPDATE OF s`,[branchId]);
   if(!shifts.length){await client.query('ROLLBACK');return bad(res,'NO_OPEN_SHIFT',409)}
   const old=await client.query('SELECT id,sale_id,branch_id,amount FROM om_returns WHERE request_id=$1',[requestId]);
   if(old.rowCount){await client.query('ROLLBACK');if(old.rows[0].sale_id!==saleId||old.rows[0].branch_id!==branchId)return bad(res,'IDEMPOTENCY_CONFLICT',409);return res.json({ok:true,id:old.rows[0].id,amount:old.rows[0].amount,replayed:true})}
   // Lock the parent sale to serialize partial refunds against each other.
   const saleResult=await client.query('SELECT id,branch_id,payment_method FROM om_sales WHERE id=$1 AND branch_id=$2 FOR UPDATE',[saleId,branchId]);
   if(!saleResult.rowCount){await client.query('ROLLBACK');return bad(res,'SALE_NOT_FOUND',404)}
   const sale=saleResult.rows[0];const lines=[];let amountCents=0;
   for(const item of [...items].sort((a,b)=>a.saleItemId.localeCompare(b.saleItemId))){
    const {rows}=await client.query(`SELECT i.id,i.variant_id,i.quantity,i.unit_price,i.subtotal,COALESCE((SELECT sum(ri.quantity)::integer FROM om_return_items ri WHERE ri.sale_item_id=i.id),0) AS returned FROM om_sale_items i WHERE i.id=$1 AND i.sale_id=$2`,[item.saleItemId,saleId]);
    const line=rows[0];if(!line){await client.query('ROLLBACK');return bad(res,'INVALID_RETURN_ITEM',409)}
    if(item.quantity>line.quantity-line.returned){await client.query('ROLLBACK');return bad(res,'RETURN_QUANTITY_EXCEEDED',409)}
    const lineCents=refundLineCents(toCents(line.subtotal),line.quantity,line.returned,item.quantity);
    if(!Number.isSafeInteger(lineCents)||!Number.isSafeInteger(amountCents+lineCents)||lineCents<0){await client.query('ROLLBACK');return bad(res,'INVALID_AMOUNT')}
    amountCents+=lineCents;lines.push({...line,returnQty:item.quantity,lineCents});
   }
   if(sale.payment_method==='cash'){
    const cash=await client.query(`SELECT (s.opening_cash+COALESCE((SELECT sum(CASE WHEN m.kind='deposit' THEN m.amount ELSE -m.amount END) FROM om_cash_movements m WHERE m.shift_id=s.id),0)+COALESCE((SELECT sum(x.total) FROM om_sales x WHERE x.shift_id=s.id AND x.payment_method='cash'),0)-COALESCE((SELECT sum(r.amount) FROM om_returns r WHERE r.shift_id=s.id AND r.refund_method='cash'),0)) AS available FROM om_cash_shifts s WHERE s.id=$1`,[shifts[0].id]);
    if(toCents(cash.rows[0].available)<amountCents){await client.query('ROLLBACK');return bad(res,'INSUFFICIENT_CASH',409)}
   }
   const {rows:created}=await client.query(`INSERT INTO om_returns(request_id,sale_id,branch_id,shift_id,operator_id,refund_method,amount,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,[requestId,saleId,branchId,shifts[0].id,req.user.id,sale.payment_method,money(amountCents),reason.trim()]);
   const returnId=created[0].id;
   // Lock inventory with the same advisory key as sale/transfer operations.
   for(const line of [...lines].sort((a,b)=>a.variant_id.localeCompare(b.variant_id))){
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[branchId+':'+line.variant_id]);
    await client.query('INSERT INTO om_inventory(branch_id,variant_id,quantity) VALUES($1,$2,0) ON CONFLICT DO NOTHING',[branchId,line.variant_id]);
    const {rows:stock}=await client.query('SELECT quantity FROM om_inventory WHERE branch_id=$1 AND variant_id=$2 FOR UPDATE',[branchId,line.variant_id]);
    const before=stock[0].quantity,after=before+line.returnQty;
    if(after>2147483647){await client.query('ROLLBACK');return bad(res,'STOCK_LIMIT_EXCEEDED',409)}
    await client.query('INSERT INTO om_return_items(return_id,sale_item_id,quantity,unit_price,subtotal) VALUES($1,$2,$3,$4,$5)',[returnId,line.id,line.returnQty,money(Math.round(line.lineCents/line.returnQty)),money(line.lineCents)]);
    await client.query('UPDATE om_inventory SET quantity=$3,updated_at=now() WHERE branch_id=$1 AND variant_id=$2',[branchId,line.variant_id,after]);
    await client.query('INSERT INTO om_inventory_adjustments(branch_id,variant_id,actor_id,delta,before_quantity,after_quantity,reason) VALUES($1,$2,$3,$4,$5,$6,$7)',[branchId,line.variant_id,req.user.id,line.returnQty,before,after,`Retur ${returnId} / vânzare ${saleId}`]);
   }
   await audit(client,req.user.id,'SALE_RETURNED',null,{returnId,saleId,branchId,shiftId:shifts[0].id,refundMethod:sale.payment_method,amount:money(amountCents)});
   await client.query('COMMIT');res.status(201).json({ok:true,id:returnId,amount:money(amountCents)});
  }catch(e){await client.query('ROLLBACK');if(e.code==='23505'&&e.constraint==='om_returns_request_id_key'){
   try{const {rows}=await pool.query('SELECT id,sale_id,branch_id,amount FROM om_returns WHERE request_id=$1',[requestId]);if(rows[0]?.sale_id===saleId&&rows[0]?.branch_id===branchId)return res.json({ok:true,id:rows[0].id,amount:rows[0].amount,replayed:true})}catch{}
   return bad(res,'IDEMPOTENCY_CONFLICT',409)
  }next(e)}finally{client.release()}
 });
}
