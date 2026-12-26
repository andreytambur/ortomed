// ORTOMED 08.57.3. Sales are server-side atomic, never from DEMO/localStorage.
import {pool,audit} from './db.js';
import {can} from './security.js';
import {priceSaleLines,moneyFromCents} from './discountPricing.js';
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
 // Daily POS turnover for administrators. This is a sales ledger summary, not the physical cash drawer.
 // Use Moldova calendar dates even when the VPS/database timezone differs.
 app.get('/api/sales/today-summary',authenticate,(req,res,next)=>req.user?.role==='admin'?next():bad(res,'FORBIDDEN',403),async(req,res,next)=>{
  const branchId=branch(req,res);if(branchId===false)return;
  try{
   const {rows}=await pool.query(`WITH day_bounds AS (
    SELECT ((now() AT TIME ZONE 'Europe/Chisinau')::date::timestamp AT TIME ZONE 'Europe/Chisinau') AS start_at,
           (((now() AT TIME ZONE 'Europe/Chisinau')::date + 1)::timestamp AT TIME ZONE 'Europe/Chisinau') AS end_at
   ), sales_today AS (
    SELECT count(*)::integer AS sale_count,COALESCE(sum(s.total),0) AS gross
    FROM om_sales s CROSS JOIN day_bounds d
    WHERE s.branch_id=$1 AND s.created_at>=d.start_at AND s.created_at<d.end_at
   ), returns_today AS (
    SELECT count(*)::integer AS return_count,COALESCE(sum(r.amount),0) AS refunded
    FROM om_returns r CROSS JOIN day_bounds d
    WHERE r.branch_id=$1 AND r.created_at>=d.start_at AND r.created_at<d.end_at
   )
   SELECT s.sale_count AS "saleCount",s.gross::text AS "gross",r.return_count AS "returnCount",r.refunded::text AS "refunded",(s.gross-r.refunded)::text AS "net",
    (now() AT TIME ZONE 'Europe/Chisinau')::date::text AS "localDate"
   FROM sales_today s CROSS JOIN returns_today r`,[branchId]);
   res.set('Cache-Control','no-store');
   res.json({summary:rows[0]});
  }catch(e){next(e)}
 });
 app.get('/api/sales',authenticate,allow,async(req,res,next)=>{
  const branchId=branch(req,res);if(branchId===false)return;
  try{
   const {rows}=await pool.query(`${selectSales} WHERE s.branch_id=$1 ORDER BY s.created_at DESC LIMIT 100`,[branchId]);
   res.json({sales:rows});
  }catch(e){next(e)}
 });
 app.get('/api/sales/partner-code',authenticate,allow,async(req,res,next)=>{
  const code=typeof req.query.code==='string'?req.query.code.trim().toUpperCase():'';
  if(!/^[A-Z0-9]{4,24}$/.test(code))return bad(res,'INVALID_PROMO_CODE');
  try{const r=await pool.query('SELECT name FROM om_marketing_partners WHERE promo_code=$1 AND is_active=true',[code]);
   if(!r.rowCount)return bad(res,'INVALID_OR_INACTIVE_PARTNER_CODE',404);
   res.json({valid:true,name:r.rows[0].name}); // No commission percentage is exposed to sellers.
  }catch(e){next(e)}
 });
 app.get('/api/partners/offline-sales',authenticate,(req,res,next)=>req.user?.role==='admin'?next():bad(res,'FORBIDDEN',403),async(req,res,next)=>{
  try{const {rows}=await pool.query(`SELECT v.sale_id AS "saleId",v.partner_id AS "partnerId",p.name AS "partnerName",v.promo_code AS "promoCode",
   v.percent_snapshot::float8 AS percent,v.basis_total::float8 AS gross,
   v.refunded_total::float8 AS refunded,v.net_total::float8 AS net,v.commission::float8 AS commission,
   v.state,v.approved_amount::float8 AS "approvedAmount",v.paid_amount::float8 AS "paidAmount",v.overpaid_amount::float8 AS "overpaidAmount",
   v.created_at AS "createdAt",v.branch_id AS "branchId",v.payment_method AS "paymentMethod"
   FROM om_partner_offline_finance_view v JOIN om_marketing_partners p ON p.id=v.partner_id ORDER BY v.created_at DESC LIMIT 2000`);
   res.json({sales:rows});
  }catch(e){next(e)}
 });
 app.post('/api/sales',authenticate,allow,async(req,res,next)=>{
  const branchId=branch(req,res);if(branchId===false)return;
  const requestId=req.body?.requestId,method=req.body?.paymentMethod,note=req.body?.note??'',items=req.body?.items,receiptDiscount=req.body?.discount??null,doctorId=req.body?.doctorId||null,promoCode=typeof req.body?.promoCode==='string'?req.body.promoCode.trim().toUpperCase():'';
  if((doctorId!==null&&(typeof doctorId!=='string'||!uuid.test(doctorId)))||typeof branchId!=='string'||!uuid.test(requestId)||!['cash','card','bank'].includes(method)||typeof note!=='string'||note.length>500||!Array.isArray(items)||items.length<1||items.length>40)return bad(res,'INVALID_SALE');
  if((promoCode&&!/^[A-Z0-9]{4,24}$/.test(promoCode))||(promoCode&&doctorId))return bad(res,promoCode&&doctorId?'REFERRAL_CONFLICT_DOCTOR':'INVALID_PROMO_CODE',409);
  if(items.some(i=>!i||!uuid.test(i.variantId)||!Number.isSafeInteger(i.quantity)||i.quantity<1||i.quantity>1000000))return bad(res,'INVALID_SALE');
  if(new Set(items.map(i=>i.variantId)).size!==items.length)return bad(res,'DUPLICATE_VARIANT');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   // The shift row is locked first, so close and sale cannot race.
   const shift=await client.query(`SELECT s.id,s.opened_by FROM om_cash_shifts s JOIN om_branches b ON b.id=s.branch_id WHERE s.branch_id=$1 AND s.status='open' AND b.is_active=true FOR UPDATE OF s`,[branchId]);
   if(!shift.rowCount){await client.query('ROLLBACK');return bad(res,'NO_OPEN_SHIFT',409)}
   const shiftId=shift.rows[0].id;
   let doctorPercent=null;let partner=null;
   if(promoCode){const pr=await client.query(`SELECT id,name,commission_percent FROM om_marketing_partners WHERE promo_code=$1 AND is_active=true FOR SHARE`,[promoCode]);if(!pr.rowCount){await client.query('ROLLBACK');return bad(res,'INVALID_OR_INACTIVE_PARTNER_CODE',422)}partner=pr.rows[0];}
   if(doctorId){const medic=await client.query('SELECT percent FROM om_medical_consultants WHERE id=$1 AND is_active=true FOR SHARE',[doctorId]);if(!medic.rowCount){await client.query('ROLLBACK');return bad(res,'INVALID_MEDIC',409)}doctorPercent=medic.rows[0].percent;}
   // First matching idempotency request always wins; repeat requests return stored result.
   const duplicate=await client.query('SELECT id,branch_id,total FROM om_sales WHERE request_id=$1',[requestId]);
   if(duplicate.rowCount){await client.query('ROLLBACK');if(duplicate.rows[0].branch_id!==branchId)return bad(res,'IDEMPOTENCY_CONFLICT',409);return res.json({ok:true,id:duplicate.rows[0].id,total:duplicate.rows[0].total,replayed:true})}
   const saleLines=[];
   // Consistent lock order prevents deadlocks for multi-item sales.
   for(const i of [...items].sort((a,b)=>a.variantId.localeCompare(b.variantId))){
    const variant=await client.query(`SELECT v.id,v.size,v.side,p.sku,p.name,p.retail_price FROM om_product_variants v JOIN om_products p ON p.id=v.product_id WHERE v.id=$1 AND v.is_active=true AND p.is_active=true`,[i.variantId]);
    if(!variant.rowCount){await client.query('ROLLBACK');return bad(res,'INVALID_VARIANT',409)}
    const v=variant.rows[0];const price=cents(v.retail_price);
    if(price===null||price<=0){await client.query('ROLLBACK');return bad(res,'INVALID_PRICE',409)}
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[branchId+':'+i.variantId]);
    await client.query('INSERT INTO om_inventory(branch_id,variant_id,quantity) VALUES($1,$2,0) ON CONFLICT DO NOTHING',[branchId,i.variantId]);
    const inv=await client.query('SELECT quantity FROM om_inventory WHERE branch_id=$1 AND variant_id=$2 FOR UPDATE',[branchId,i.variantId]);
    const before=inv.rows[0].quantity;
    if(before<i.quantity){await client.query('ROLLBACK');return bad(res,'INSUFFICIENT_STOCK',409)}
    saleLines.push({v,variantId:i.variantId,quantity:i.quantity,price,unitCents:price,discount:i.discount??null,before});
   }
   // Catalog prices are always fetched from PostgreSQL. Recalculate all discounts server-side.
   let priced;
   try{priced=priceSaleLines(saleLines,receiptDiscount,req.user.role)}
   catch(e){await client.query('ROLLBACK');return bad(res,e.message==='DISCOUNT_LIMIT_EXCEEDED'?e.message:e.message.startsWith('DISCOUNT')||e.message==='ZERO_TOTAL_SALE'?e.message:'INVALID_SALE',e.message==='DISCOUNT_LIMIT_EXCEEDED'?403:400)}
   const {originalCents,totalDiscountCents,totalCents}=priced;
   const {rows}=await client.query(`INSERT INTO om_sales(request_id,branch_id,shift_id,seller_id,payment_method,total,note,doctor_id,doctor_percent,original_total,discount_total,discount_type,discount_value)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [requestId,branchId,shiftId,req.user.id,method,moneyFromCents(totalCents),note.trim(),doctorId,doctorPercent,moneyFromCents(originalCents),moneyFromCents(totalDiscountCents),receiptDiscount?.type||null,receiptDiscount?.value??null]);
   const saleId=rows[0].id;
   for(const line of priced.lines){
    const {v,quantity,price,before,originalCents:base,netCents,totalDiscountCents:discountCents}=line;
    // unit_price is the approximate net unit price for display. Financial totals and returns
    // use the exact line subtotal, which preserves bani for fixed and mixed discounts.
    const approximateUnit=Math.round(netCents/quantity);
    await client.query(`INSERT INTO om_sale_items(sale_id,variant_id,sku,product_name,size,side,quantity,unit_price,subtotal,original_unit_price,original_subtotal,discount_amount,discount_type,discount_value)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
     [saleId,v.id,v.sku,v.name,v.size,v.side,quantity,moneyFromCents(approximateUnit),moneyFromCents(netCents),moneyFromCents(price),moneyFromCents(base),moneyFromCents(discountCents),line.discount?.type||null,line.discount?.value??null]);
    await client.query('UPDATE om_inventory SET quantity=$3,updated_at=now() WHERE branch_id=$1 AND variant_id=$2',[branchId,v.id,before-quantity]);
    await client.query(`INSERT INTO om_inventory_adjustments(branch_id,variant_id,actor_id,delta,before_quantity,after_quantity,reason) VALUES($1,$2,$3,$4,$5,$6,$7)`,[branchId,v.id,req.user.id,-quantity,before,before-quantity,`Vânzare ${saleId}`]);
   }
   if(partner){await client.query(`INSERT INTO om_partner_offline_sales(sale_id,partner_id,promo_code,percent_snapshot,basis_total) VALUES($1,$2,$3,$4,$5)`,[saleId,partner.id,promoCode,partner.commission_percent,moneyFromCents(totalCents)]);}
   await audit(client,req.user.id,'SALE_CREATED',null,{saleId,branchId,shiftId,paymentMethod:method,total:moneyFromCents(totalCents),originalTotal:moneyFromCents(originalCents),discount:moneyFromCents(totalDiscountCents),items:saleLines.length,doctorId,partnerId:partner?.id||null});
   await client.query('COMMIT');res.status(201).json({ok:true,id:saleId,total:moneyFromCents(totalCents),discount:moneyFromCents(totalDiscountCents)});
  }catch(e){await client.query('ROLLBACK');if(e.code==='23505'&&e.constraint==='om_sales_request_id_key'){
   try{const {rows}=await pool.query('SELECT id,branch_id,total FROM om_sales WHERE request_id=$1',[requestId]);if(rows[0]?.branch_id===branchId)return res.json({ok:true,id:rows[0].id,total:rows[0].total,replayed:true})}catch{}
   return bad(res,'IDEMPOTENCY_CONFLICT',409);
  }next(e)}finally{client.release()}
 });
}
