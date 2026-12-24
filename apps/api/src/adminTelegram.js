// ORTOMED — admin Telegram pairing and stock check for existing online orders.
import {randomBytes,createHash} from 'node:crypto';
import {pool,audit} from './db.js';
const sha256=value=>createHash('sha256').update(value).digest('hex');
const forbidden=(res)=>res.status(403).json({error:'FORBIDDEN'});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function queryOrderStock(client,orderId){
 const {rows}=await client.query(`
 SELECT oi.variant_id AS "variantId",oi.sku,oi.product_name AS name,oi.size,oi.side,
        oi.quantity::int AS requested,b.id AS "branchId",b.name AS "branchName",
        COALESCE(inv.quantity,0)::int AS available
 FROM om_online_order_items oi
 CROSS JOIN om_branches b
 LEFT JOIN om_inventory inv ON inv.variant_id=oi.variant_id AND inv.branch_id=b.id
 WHERE oi.order_id=$1 AND b.is_active=true
 ORDER BY oi.sku,oi.size,oi.side,CASE WHEN b.id='central' THEN 0 ELSE 1 END,b.name`,[orderId]);
 const result=new Map();
 for(const row of rows){
  if(!result.has(row.variantId))result.set(row.variantId,{variantId:row.variantId,sku:row.sku,name:row.name,size:row.size,side:row.side,requested:row.requested,branches:[],centralAvailable:0,totalAvailable:0});
  const item=result.get(row.variantId);
  item.branches.push({id:row.branchId,name:row.branchName,available:row.available});
  item.totalAvailable+=row.available;
  if(row.branchId==='central')item.centralAvailable=row.available;
 }
 return [...result.values()].map(i=>({...i,centralOk:i.centralAvailable>=i.requested,anyBranchOk:i.branches.some(b=>b.available>=i.requested)}));
}
export function registerAdminTelegramRoutes(app,authenticate){
 const admin=(req,res,next)=>req.user.role==='admin'?next():forbidden(res);
 app.get('/api/admin/telegram/link',authenticate,admin,async(req,res,next)=>{
  try{const {rows}=await pool.query('SELECT linked_at FROM om_telegram_admin_links WHERE auth_user_id=$1',[req.user.id]);res.json({linked:!!rows.length,linkedAt:rows[0]?.linked_at??null})}catch(e){next(e)}
 });
 app.post('/api/admin/telegram/link-code',authenticate,admin,async(req,res,next)=>{
  try{
   const code=randomBytes(18).toString('hex');
   await pool.query(`INSERT INTO om_telegram_admin_codes(auth_user_id,code_hash,expires_at)
     VALUES($1,$2,now()+interval '10 minutes') ON CONFLICT(auth_user_id) DO UPDATE
     SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,created_at=now()`,[req.user.id,sha256(code)]);
   res.json({code,validMinutes:10});
  }catch(e){next(e)}
 });
 app.post('/api/admin/telegram/unlink',authenticate,admin,async(req,res,next)=>{
  const client=await pool.connect();
  try{await client.query('BEGIN');await client.query('DELETE FROM om_telegram_admin_links WHERE auth_user_id=$1',[req.user.id]);await client.query('DELETE FROM om_telegram_admin_codes WHERE auth_user_id=$1',[req.user.id]);await audit(client,req.user.id,'ADMIN_TELEGRAM_UNLINKED',req.user.id);await client.query('COMMIT');res.json({ok:true})}
  catch(e){await client.query('ROLLBACK').catch(()=>{});next(e)}finally{client.release()}
 });
 app.get('/api/online-orders/:id/stock-check',authenticate,async(req,res,next)=>{
  if(!['admin','sales'].includes(req.user.role))return forbidden(res);
  if(!uuid.test(req.params.id))return res.status(400).json({error:'INVALID_ID'});
  try{
   const found=await pool.query('SELECT 1 FROM om_online_orders WHERE id=$1',[req.params.id]);
   if(!found.rowCount)return res.status(404).json({error:'ORDER_NOT_FOUND'});
   const items=await queryOrderStock(pool,req.params.id);
   res.json({checkedAt:new Date().toISOString(),reserved:false,items});
  }catch(e){next(e)}
 });
}
