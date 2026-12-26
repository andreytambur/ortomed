// ORTOMED administrative reporting. Read-only, existing cash/stock/commission ledgers unchanged.
import {pool} from './db.js';
const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const interval=(column,idx=1)=>`${column} >= ($${idx}::date::timestamp AT TIME ZONE 'Europe/Chisinau') AND ${column} < (($${idx+1}::date + 1)::timestamp AT TIME ZONE 'Europe/Chisinau')`;
export function registerBusinessReportRoutes(app,authenticate){
 app.get('/api/admin/business-reports',authenticate,async(req,res,next)=>{
  if(req.user?.role!=='admin')return res.status(403).json({error:'FORBIDDEN'});
  const {from,to,branchId='all'}=req.query;
  if(!validDay(from)||!validDay(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>3660)return res.status(400).json({error:'INVALID_PERIOD'});
  if(typeof branchId!=='string'||branchId.length>80)return res.status(400).json({error:'INVALID_BRANCH'});
  try{
   const branches=await pool.query('SELECT id,name FROM om_branches WHERE is_active=true ORDER BY name');
   if(branchId!=='all'&&!branches.rows.some(b=>b.id===branchId))return res.status(400).json({error:'INVALID_BRANCH'});
   const p=[from,to,branchId];
   // A sale has one marketing source, independent from its payment method.
   const salesCte=`WITH s0 AS (SELECT s.*,CASE WHEN s.doctor_id IS NOT NULL THEN 'medic' WHEN pos.sale_id IS NOT NULL THEN 'partener' ELSE 'direct' END AS attribution,
    COALESCE(r.refunded,0) AS refunded FROM om_sales s
    LEFT JOIN om_partner_offline_sales pos ON pos.sale_id=s.id
    LEFT JOIN (SELECT sale_id,SUM(amount) AS refunded FROM om_returns GROUP BY sale_id) r ON r.sale_id=s.id
    WHERE ${interval('s.created_at')} AND ($3='all' OR s.branch_id=$3))`;
   const [sales,byBranch,byChannel,products,online,partners,doctorCount]=await Promise.all([
    pool.query(`${salesCte} SELECT COUNT(*)::int AS count,COALESCE(SUM(COALESCE(original_total,total)),0)::float8 AS "catalogGross",COALESCE(SUM(discount_total),0)::float8 AS discount,COALESCE(SUM(total),0)::float8 AS gross,COALESCE(SUM(refunded),0)::float8 AS refunded,COALESCE(SUM(total-refunded),0)::float8 AS net,COALESCE(SUM(total) FILTER (WHERE payment_method='cash'),0)::float8 AS cash,COALESCE(SUM(total) FILTER (WHERE payment_method='card'),0)::float8 AS card,COALESCE(SUM(total) FILTER (WHERE payment_method='bank'),0)::float8 AS bank FROM s0`,p),
    pool.query(`${salesCte} SELECT b.id,b.name,COUNT(*)::int AS count,COALESCE(SUM(s.total),0)::float8 AS gross,COALESCE(SUM(s.refunded),0)::float8 AS refunded,COALESCE(SUM(s.total-s.refunded),0)::float8 AS net FROM s0 s JOIN om_branches b ON b.id=s.branch_id GROUP BY b.id,b.name ORDER BY net DESC`,p),
    pool.query(`${salesCte} SELECT attribution AS source,COUNT(*)::int AS count,COALESCE(SUM(total),0)::float8 AS gross,COALESCE(SUM(refunded),0)::float8 AS refunded,COALESCE(SUM(total-refunded),0)::float8 AS net FROM s0 GROUP BY attribution ORDER BY net DESC`,p),
    pool.query(`${salesCte} , ret AS (SELECT ri.sale_item_id,SUM(ri.quantity)::int AS quantity,SUM(ri.subtotal)::float8 AS amount FROM om_return_items ri JOIN om_returns r ON r.id=ri.return_id GROUP BY ri.sale_item_id) SELECT i.sku,i.product_name AS "productName",SUM(i.quantity)::int AS quantity,COALESCE(SUM(ret.quantity),0)::int AS "returnedQuantity",SUM(i.subtotal)::float8 AS gross,COALESCE(SUM(ret.amount),0)::float8 AS refunded,SUM(i.subtotal-COALESCE(ret.amount,0))::float8 AS net FROM s0 s JOIN om_sale_items i ON i.sale_id=s.id LEFT JOIN ret ON ret.sale_item_id=i.id GROUP BY i.sku,i.product_name ORDER BY net DESC LIMIT 300`,p),
    pool.query(`SELECT COUNT(*)::int AS count,COALESCE(SUM(total),0)::float8 AS total FROM om_online_orders o WHERE status='completed' AND ${interval('o.created_at')} AND ($3='all' OR COALESCE(o.assigned_branch_id,o.origin_branch_id)=$3)`,p),
    pool.query(`SELECT p.id,p.name,COUNT(DISTINCT s.id)::int AS "posCount",COALESCE(SUM(s.total),0)::float8 AS "posGross",COALESCE(SUM(s.total-COALESCE(r.refunded,0)),0)::float8 AS "posNet",0::float8 AS "onlineCompleted" FROM om_marketing_partners p LEFT JOIN om_partner_offline_sales a ON a.partner_id=p.id LEFT JOIN om_sales s ON s.id=a.sale_id AND ${interval('s.created_at')} AND ($3='all' OR s.branch_id=$3) LEFT JOIN (SELECT sale_id,SUM(amount) AS refunded FROM om_returns GROUP BY sale_id) r ON r.sale_id=s.id GROUP BY p.id,p.name ORDER BY "posNet" DESC`,p),
    pool.query(`${salesCte} SELECT COUNT(*)::int AS count FROM s0 WHERE doctor_id IS NOT NULL`,p)
   ]);
   // Online orders are a separate operational total. No automatic addition to POS revenue without reconciliation.
   const attributed=await pool.query(`SELECT a.partner_id,COUNT(*)::int AS count,COALESCE(SUM(o.total),0)::float8 AS total FROM om_partner_online_attributions a JOIN om_online_orders o ON o.id=a.order_id WHERE o.status='completed' AND ${interval('o.created_at')} AND ($3='all' OR COALESCE(o.assigned_branch_id,o.origin_branch_id)=$3) GROUP BY a.partner_id`,p);
   const byPartner=new Map(attributed.rows.map(x=>[x.partner_id,x]));
   res.set('Cache-Control','no-store');
   return res.json({from,to,branchId,branches:branches.rows,pos:sales.rows[0],byBranch:byBranch.rows,byChannel:byChannel.rows,products:products.rows,online:{...online.rows[0],basis:'completed orders grouped by creation date; reconciliation with POS not established'},partners:partners.rows.map(x=>({...x,onlineCompletedCount:byPartner.get(x.id)?.count||0,onlineCompletedTotal:byPartner.get(x.id)?.total||0})),doctorSales:doctorCount.rows[0].count,warning:'POS and completed online orders are shown separately to prevent unverified double counting. Refunds are attributed to originating POS sales, including later refunds.'});
  }catch(e){next(e)}
 });
}
