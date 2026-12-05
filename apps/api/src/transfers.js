// ORTOMED 08.57.2: server-authorized stock transfers, separate from DEMO.
import {pool,audit} from './db.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad=(res,error,status=400)=>res.status(status).json({error});
const admin=req=>req.user.role==='admin';
const canReceive=(req,branchId)=>admin(req)||(req.user.role==='branch'&&req.user.branch_id===branchId);
const transferSelect=`SELECT t.id,t.source_branch_id AS "sourceBranchId",src.name AS "sourceName",t.destination_branch_id AS "destinationBranchId",dst.name AS "destinationName",t.variant_id AS "variantId",t.quantity,t.status,t.note,t.dispatched_at AS "dispatchedAt",t.received_at AS "receivedAt",t.cancelled_at AS "cancelledAt",p.sku,p.name AS "productName",v.size,v.side,creator.name AS "createdByName",receiver.name AS "receivedByName",canceller.name AS "cancelledByName"
 FROM om_stock_transfers t JOIN om_branches src ON src.id=t.source_branch_id JOIN om_branches dst ON dst.id=t.destination_branch_id
 JOIN om_product_variants v ON v.id=t.variant_id JOIN om_products p ON p.id=v.product_id
 JOIN auth_users creator ON creator.id=t.created_by LEFT JOIN auth_users receiver ON receiver.id=t.received_by LEFT JOIN auth_users canceller ON canceller.id=t.cancelled_by`;
const lockKey=(branchId,variantId)=>branchId+':'+variantId;
// Lock the same advisory key used by inventory adjustments. First-insert races are serialized.
async function changeStock(client,branchId,variantId,delta,actorId,reason){
 await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[lockKey(branchId,variantId)]);
 await client.query('INSERT INTO om_inventory(branch_id,variant_id,quantity) VALUES($1,$2,0) ON CONFLICT DO NOTHING',[branchId,variantId]);
 const {rows}=await client.query('SELECT quantity FROM om_inventory WHERE branch_id=$1 AND variant_id=$2 FOR UPDATE',[branchId,variantId]);
 const before=rows[0].quantity,after=before+delta;
 if(!Number.isSafeInteger(after)||after<0||after>2147483647){const e=new Error('INSUFFICIENT_STOCK');e.status=409;throw e}
 await client.query('UPDATE om_inventory SET quantity=$3,updated_at=now() WHERE branch_id=$1 AND variant_id=$2',[branchId,variantId,after]);
 await client.query(`INSERT INTO om_inventory_adjustments(branch_id,variant_id,actor_id,delta,before_quantity,after_quantity,reason)
 VALUES($1,$2,$3,$4,$5,$6,$7)`,[branchId,variantId,actorId,delta,before,after,reason]);
 return {before,after};
}
async function inTransaction(req,res,next,callback){
 const client=await pool.connect();try{
  await client.query('BEGIN');
  const result=await callback(client);
  if(result?.error){await client.query('ROLLBACK');return bad(res,result.error,result.status||400)}
  await client.query('COMMIT');res.status(result.statusCode||200).json(result.body);
 }catch(e){await client.query('ROLLBACK');if(e.status)return bad(res,e.message,e.status);next(e)}finally{client.release()}
}
export function registerTransferRoutes(app,authenticate){
 app.get('/api/transfers',authenticate,async(req,res,next)=>{
  if(req.user.role==='doctor')return bad(res,'FORBIDDEN',403);
  const branchId=admin(req)?(typeof req.query.branchId==='string'?req.query.branchId:''):req.user.branch_id;
  if(!admin(req)&&!branchId)return bad(res,'BRANCH_NOT_ASSIGNED',403);
  if(!admin(req)&&req.query.branchId&&req.query.branchId!==branchId)return bad(res,'FORBIDDEN_BRANCH',403);
  try{
   const {rows}=await pool.query(`${transferSelect} WHERE ($1::text='' OR t.source_branch_id=$1 OR t.destination_branch_id=$1) ORDER BY t.dispatched_at DESC LIMIT 200`,[branchId||'']);
   res.json({transfers:rows});
  }catch(e){next(e)}
 });
 app.post('/api/transfers',authenticate,async(req,res,next)=>{
  if(!admin(req))return bad(res,'FORBIDDEN',403);
  const {sourceBranchId,destinationBranchId,variantId,quantity}=req.body||{};
  const note=req.body?.note??'';
  if(typeof sourceBranchId!=='string'||typeof destinationBranchId!=='string'||sourceBranchId===destinationBranchId||!uuid.test(variantId)||!Number.isSafeInteger(quantity)||quantity<=0||quantity>1000000||typeof note!=='string'||note.length>500)return bad(res,'INVALID_TRANSFER');
  await inTransaction(req,res,next,async client=>{
   const branches=await client.query('SELECT id FROM om_branches WHERE id=ANY($1::text[]) AND is_active=true',[ [sourceBranchId,destinationBranchId] ]);
   if(branches.rowCount!==2)return {error:'INVALID_BRANCH_OR_VARIANT',status:409};
   const variants=await client.query('SELECT v.id FROM om_product_variants v JOIN om_products p ON p.id=v.product_id WHERE v.id=$1 AND v.is_active AND p.is_active',[variantId]);
   if(!variants.rowCount)return {error:'INVALID_BRANCH_OR_VARIANT',status:409};
   const {rows}=await client.query(`INSERT INTO om_stock_transfers(source_branch_id,destination_branch_id,variant_id,quantity,note,created_by)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[sourceBranchId,destinationBranchId,variantId,quantity,note.trim(),req.user.id]);
   await changeStock(client,sourceBranchId,variantId,-quantity,req.user.id,'Transfer '+rows[0].id+' — expediere');
   await audit(client,req.user.id,'TRANSFER_DISPATCHED',null,{transferId:rows[0].id,sourceBranchId,destinationBranchId,variantId,quantity});
   return {statusCode:201,body:{ok:true,id:rows[0].id,status:'in_transit'}};
  });
 });
 app.post('/api/transfers/:id/receive',authenticate,async(req,res,next)=>{
  if(!uuid.test(req.params.id))return bad(res,'INVALID_ID');
  await inTransaction(req,res,next,async client=>{
   const {rows}=await client.query('SELECT * FROM om_stock_transfers WHERE id=$1 FOR UPDATE',[req.params.id]);
   const t=rows[0];if(!t)return {error:'NOT_FOUND',status:404};
   if(!canReceive(req,t.destination_branch_id))return {error:'FORBIDDEN_BRANCH',status:403};
   if(t.status!=='in_transit')return {error:'TRANSFER_ALREADY_FINALIZED',status:409};
   // Receiving may be performed even if the destination was deactivated after dispatch, so goods cannot be stranded.
   await changeStock(client,t.destination_branch_id,t.variant_id,t.quantity,req.user.id,'Transfer '+t.id+' — recepție');
   await client.query("UPDATE om_stock_transfers SET status='received',received_by=$2,received_at=now() WHERE id=$1",[t.id,req.user.id]);
   await audit(client,req.user.id,'TRANSFER_RECEIVED',null,{transferId:t.id,quantity:t.quantity,destinationBranchId:t.destination_branch_id});
   return {body:{ok:true,status:'received'}};
  });
 });
 app.post('/api/transfers/:id/cancel',authenticate,async(req,res,next)=>{
  if(!admin(req))return bad(res,'FORBIDDEN',403);
  if(!uuid.test(req.params.id))return bad(res,'INVALID_ID');
  await inTransaction(req,res,next,async client=>{
   const {rows}=await client.query('SELECT * FROM om_stock_transfers WHERE id=$1 FOR UPDATE',[req.params.id]);
   const t=rows[0];if(!t)return {error:'NOT_FOUND',status:404};
   if(t.status!=='in_transit')return {error:'TRANSFER_ALREADY_FINALIZED',status:409};
   await changeStock(client,t.source_branch_id,t.variant_id,t.quantity,req.user.id,'Transfer '+t.id+' — anulare');
   await client.query("UPDATE om_stock_transfers SET status='cancelled',cancelled_by=$2,cancelled_at=now() WHERE id=$1",[t.id,req.user.id]);
   await audit(client,req.user.id,'TRANSFER_CANCELLED',null,{transferId:t.id,quantity:t.quantity,sourceBranchId:t.source_branch_id});
   return {body:{ok:true,status:'cancelled'}};
  });
 });
}
