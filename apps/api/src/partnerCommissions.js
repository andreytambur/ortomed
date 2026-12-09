// ORTOMED 08.61.3: admin-only affiliate commission ledger.
import {pool,audit} from './db.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const forbid=(res)=>res.status(403).json({error:'FORBIDDEN'});
const fields=`c.order_id AS "orderId",o.order_number AS "orderNumber",o.status AS "orderStatus",
 c.partner_id AS "partnerId",p.name AS "partnerName",p.promo_code AS "promoCode",
 c.percent_snapshot::float8 AS "percent",c.basis_total::float8 AS "basisTotal",
 c.amount::float8 AS "amount",c.state,c.created_at AS "createdAt",
 c.approved_at AS "approvedAt",c.paid_at AS "paidAt",c.void_at AS "voidAt",c.note`;
// Offline commissions are kept separate from doctors' salary and online commissions.
const offlineFields=`v.sale_id AS "saleId",v.partner_id AS "partnerId",p.name AS "partnerName",
 v.promo_code AS "promoCode",v.percent_snapshot::float8 AS percent,
 v.basis_total::float8 AS gross,v.refunded_total::float8 AS refunded,
 v.net_total::float8 AS net,v.commission::float8 AS commission,
 v.state,v.approved_amount::float8 AS "approvedAmount",v.paid_amount::float8 AS "paidAmount",
 v.overpaid_amount::float8 AS "overpaidAmount",v.created_at AS "createdAt",
 v.branch_id AS "branchId",v.payment_method AS "paymentMethod",v.note`;
export function registerPartnerCommissionRoutes(app,authenticate){
 const admin=(req,res,next)=>req.user?.role==='admin'?next():forbid(res);
 app.get('/api/partners/offline-commissions',authenticate,admin,async(_req,res,next)=>{
  try{const r=await pool.query(`SELECT ${offlineFields} FROM om_partner_offline_finance_view v
     JOIN om_marketing_partners p ON p.id=v.partner_id ORDER BY v.created_at DESC LIMIT 2000`);
    const totals={estimated:0,approved:0,paid:0,overpaid:0};
    for(const row of r.rows){if(row.state==='estimated')totals.estimated+=row.commission;
     if(row.state==='approved')totals.approved+=row.approvedAmount;
     if(row.state==='paid')totals.paid+=row.paidAmount;
     totals.overpaid+=row.overpaidAmount;}
    res.json({sales:r.rows,totals});
  }catch(e){next(e)}
 });
 async function updateOffline(client,saleId,action,userId,note){
  // Refund processing locks the parent sale, too. Lock it first for consistent serialization.
  const sale=await client.query('SELECT id FROM om_sales WHERE id=$1 FOR UPDATE',[saleId]);
  if(!sale.rowCount)return 'NOT_FOUND';
  const q=await client.query(`SELECT f.state,f.approved_amount,v.commission,v.partner_id
   FROM om_partner_offline_commissions f JOIN om_partner_offline_commission_view v ON v.sale_id=f.sale_id
   WHERE f.sale_id=$1 FOR UPDATE OF f`,[saleId]);
  if(!q.rowCount)return 'NOT_FOUND';
  const x=q.rows[0];const expected=action==='approve'?'estimated':action==='paid'?'approved':'estimated';
  if(x.state!==expected)return 'INVALID_COMMISSION_TRANSITION';
  if(action==='approve'){
   if(Number(x.commission)<=0)return 'ZERO_COMMISSION';
   await client.query(`UPDATE om_partner_offline_commissions SET state='approved',approved_amount=$2,
    approved_by=$3,approved_at=now(),note=$4,updated_at=now() WHERE sale_id=$1`,[saleId,x.commission,userId,note]);
  }else if(action==='paid'){
   if(Number(x.approved_amount)!==Number(x.commission))return 'AMOUNT_CHANGED_REVIEW_REQUIRED';
   await client.query(`UPDATE om_partner_offline_commissions SET state='paid',paid_amount=approved_amount,
    paid_by=$2,paid_at=now(),note=$3,updated_at=now() WHERE sale_id=$1`,[saleId,userId,note]);
  }else{
   await client.query(`UPDATE om_partner_offline_commissions SET state='void',void_by=$2,
    void_at=now(),note=$3,updated_at=now() WHERE sale_id=$1`,[saleId,userId,note]);
  }
  await audit(client,userId,'PARTNER_OFFLINE_COMMISSION_'+action.toUpperCase(),saleId,
   {previous:x.state,next:action==='approve'?'approved':action==='paid'?'paid':'void',amount:Number(x.commission),note});
  return null;
 }
 app.post('/api/partners/offline-commissions/:saleId/action',authenticate,admin,async(req,res,next)=>{
  if(!uuid.test(req.params.saleId))return res.status(400).json({error:'INVALID_ID'});
  const {action,paymentConfirmed,refundChecked,payoutConfirmed}=req.body||{};
  if(!['approve','paid','void'].includes(action)||Object.keys(req.body||{}).some(k=>!['action','paymentConfirmed','refundChecked','payoutConfirmed','note'].includes(k)))return res.status(400).json({error:'INVALID_ACTION'});
  const note=typeof req.body.note==='string'?req.body.note.trim():'';
  if(note.length>500)return res.status(400).json({error:'INVALID_NOTE'});
  if(action==='approve'&&(paymentConfirmed!==true||refundChecked!==true))return res.status(422).json({error:'PAYMENT_AND_REFUND_CHECK_REQUIRED'});
  if(action==='paid'&&payoutConfirmed!==true)return res.status(422).json({error:'PAYOUT_CONFIRMATION_REQUIRED'});
  if(action==='void'&&note.length<5)return res.status(422).json({error:'VOID_REASON_REQUIRED'});
  const client=await pool.connect();try{await client.query('BEGIN');
   const err=await updateOffline(client,req.params.saleId,action,req.user.id,note);
   if(err){await client.query('ROLLBACK');return res.status(err==='NOT_FOUND'?404:409).json({error:err});}
   await client.query('COMMIT');res.json({ok:true});
  }catch(e){await client.query('ROLLBACK').catch(()=>{});next(e)}finally{client.release()}
 });
 app.post('/api/partners/offline-commissions/bulk-approve',authenticate,admin,async(req,res,next)=>{
  const ids=req.body?.saleIds;
  if(!Array.isArray(ids)||ids.length===0||ids.length>100||ids.some(x=>!uuid.test(x))||new Set(ids).size!==ids.length||req.body.paymentConfirmed!==true||req.body.refundChecked!==true||Object.keys(req.body).some(k=>!['saleIds','paymentConfirmed','refundChecked'].includes(k)))return res.status(400).json({error:'INVALID_BULK_APPROVAL'});
  const client=await pool.connect();try{await client.query('BEGIN');
   for(const id of [...ids].sort()){
    const err=await updateOffline(client,id,'approve',req.user.id,'Aprobare în lot. Încasarea și retururile verificate.');
    if(err){await client.query('ROLLBACK');return res.status(409).json({error:err,saleId:id});}
   }
   await client.query('COMMIT');res.json({ok:true,count:ids.length});
  }catch(e){await client.query('ROLLBACK').catch(()=>{});next(e)}finally{client.release()}
 });

 app.get('/api/partners/commissions',authenticate,admin,async(req,res,next)=>{
  try{
   const result=await pool.query(`SELECT ${fields} FROM om_partner_commissions c
    JOIN om_online_orders o ON o.id=c.order_id JOIN om_marketing_partners p ON p.id=c.partner_id
    ORDER BY c.created_at DESC LIMIT 2000`);
   const rows=result.rows;
   const totals={estimated:0,approved:0,paid:0,void:0};
   for(const r of rows)totals[r.state]+=r.amount;
   res.json({commissions:rows,totals,warning:'Approved only after payment verification and refund check. Offline referrals not yet integrated.'});
  }catch(e){next(e)}
 });
 app.post('/api/partners/commissions/:orderId/action',authenticate,admin,async(req,res,next)=>{
  if(!uuid.test(req.params.orderId))return res.status(400).json({error:'INVALID_ID'});
  const action=req.body?.action;
  if(!['approve','paid','void'].includes(action)||!req.body||Object.keys(req.body).some(k=>!['action','paymentConfirmed','refundChecked','note'].includes(k)))return res.status(400).json({error:'INVALID_ACTION'});
  const note=typeof req.body.note==='string'?req.body.note.trim():'';
  if(note.length>500)return res.status(400).json({error:'INVALID_NOTE'});
  if(action==='approve'&&(req.body.paymentConfirmed!==true||req.body.refundChecked!==true))return res.status(422).json({error:'PAYMENT_AND_REFUND_CHECK_REQUIRED'});
  if(action==='paid'&&req.body.paymentConfirmed!==true)return res.status(422).json({error:'PAYOUT_CONFIRMATION_REQUIRED'});
  if(action==='void'&&note.length<5)return res.status(422).json({error:'VOID_REASON_REQUIRED'});
  const c=await pool.connect();try{
   await c.query('BEGIN');
   const q=await c.query(`SELECT pc.state,o.status FROM om_partner_commissions pc JOIN om_online_orders o ON o.id=pc.order_id WHERE pc.order_id=$1 FOR UPDATE OF pc`,[req.params.orderId]);
   if(!q.rowCount){await c.query('ROLLBACK');return res.status(404).json({error:'NOT_FOUND'})}
   const old=q.rows[0].state;
   const expected={approve:'estimated',paid:'approved',void:'estimated'}[action];
   if(old!==expected||q.rows[0].status!=='completed'){await c.query('ROLLBACK');return res.status(409).json({error:'INVALID_COMMISSION_TRANSITION'})}
   const state={approve:'approved',paid:'paid',void:'void'}[action];
   await c.query(`UPDATE om_partner_commissions SET state=$2,updated_at=now(),note=$3,
     approved_by=CASE WHEN $2='approved' THEN $4 ELSE approved_by END,
     approved_at=CASE WHEN $2='approved' THEN now() ELSE approved_at END,
     paid_by=CASE WHEN $2='paid' THEN $4 ELSE paid_by END,
     paid_at=CASE WHEN $2='paid' THEN now() ELSE paid_at END,
     void_by=CASE WHEN $2='void' THEN $4 ELSE void_by END,
     void_at=CASE WHEN $2='void' THEN now() ELSE void_at END
     WHERE order_id=$1`,[req.params.orderId,state,note||null,req.user.id]);
   await audit(c,req.user.id,'PARTNER_COMMISSION_'+action.toUpperCase(),req.params.orderId,{previous:old,next:state,note});
   await c.query('COMMIT');res.json({ok:true,state});
  }catch(e){await c.query('ROLLBACK').catch(()=>{});next(e)}finally{c.release()}
 });
}
