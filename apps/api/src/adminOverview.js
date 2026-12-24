import {pool} from './db.js';

// Read-only executive dashboard. No DEMO data, no ledger or stock modifications.
const localDay=`(now() AT TIME ZONE 'Europe/Chisinau')::date`;
const atDay=(expression)=>`((${expression})::timestamp AT TIME ZONE 'Europe/Chisinau')`;
export function registerAdminOverviewRoutes(app,authenticate){
 app.get('/api/admin/overview',authenticate,async(req,res,next)=>{
  if(req.user?.role!=='admin')return res.status(403).json({error:'FORBIDDEN'});
  const branchId=typeof req.query.branchId==='string'&&req.query.branchId.trim()?req.query.branchId.trim():'all';
  if(branchId.length>80)return res.status(400).json({error:'INVALID_BRANCH'});
  try{
   const branches=await pool.query(`SELECT id,name FROM om_branches WHERE is_active=true ORDER BY name`);
   if(branchId!=='all'&&!branches.rows.some(b=>b.id===branchId))return res.status(400).json({error:'INVALID_BRANCH'});
   const whereSales=`($1='all' OR branch_id=$1)`;
   const dayStart=atDay(localDay);
   const dayEnd=atDay(`${localDay} + 1`);
   const [sales,returns,history,orders,stock,transfers,transactions]=await Promise.all([
    pool.query(`SELECT COUNT(*) FILTER (WHERE created_at >= ${dayStart} AND created_at < ${dayEnd})::int AS count,
     COALESCE(SUM(total) FILTER (WHERE created_at >= ${dayStart} AND created_at < ${dayEnd}),0)::float8 AS gross
     FROM om_sales WHERE ${whereSales}`,[branchId]),
    pool.query(`SELECT COUNT(*) FILTER (WHERE created_at >= ${dayStart} AND created_at < ${dayEnd})::int AS count,
     COALESCE(SUM(amount) FILTER (WHERE created_at >= ${dayStart} AND created_at < ${dayEnd}),0)::float8 AS refunded
     FROM om_returns WHERE ${whereSales}`,[branchId]),
    pool.query(`WITH days AS (SELECT (${localDay} - g.n)::date AS day FROM generate_series(6,0,-1) AS g(n)),
     s AS (SELECT (created_at AT TIME ZONE 'Europe/Chisinau')::date AS day,SUM(total)::float8 gross
       FROM om_sales WHERE ${whereSales} AND created_at >= ${atDay(`${localDay} - 6`)}
       GROUP BY 1),
     r AS (SELECT (created_at AT TIME ZONE 'Europe/Chisinau')::date AS day,SUM(amount)::float8 refunded
       FROM om_returns WHERE ${whereSales} AND created_at >= ${atDay(`${localDay} - 6`)}
       GROUP BY 1)
     SELECT to_char(days.day,'YYYY-MM-DD') AS day,GREATEST(COALESCE(s.gross,0)-COALESCE(r.refunded,0),0)::float8 AS net
     FROM days LEFT JOIN s ON s.day=days.day LEFT JOIN r ON r.day=days.day ORDER BY days.day`,[branchId]),
    pool.query(`SELECT status,COUNT(*)::int AS count FROM om_online_orders
     WHERE ($1='all' OR COALESCE(assigned_branch_id,origin_branch_id)=$1)
     GROUP BY status`,[branchId]),
    pool.query(`WITH variants AS (SELECT v.id,COALESCE(SUM(i.quantity) FILTER (WHERE $1='all' OR i.branch_id=$1),0)::int AS quantity
     FROM om_product_variants v JOIN om_products p ON p.id=v.product_id AND p.is_active=true
     LEFT JOIN om_inventory i ON i.variant_id=v.id WHERE v.is_active=true GROUP BY v.id)
     SELECT COUNT(*)::int AS total,
      COUNT(*) FILTER(WHERE quantity>5)::int AS available,
      COUNT(*) FILTER(WHERE quantity>0 AND quantity<=5)::int AS low,
      COUNT(*) FILTER(WHERE quantity=0)::int AS unavailable FROM variants`,[branchId]),
    pool.query(`SELECT COUNT(*)::int AS count FROM om_stock_transfers
     WHERE status='in_transit' AND ($1='all' OR source_branch_id=$1 OR destination_branch_id=$1)`,[branchId]),
    pool.query(`SELECT at,kind,id,amount,payment_method,operator_name,description FROM (
     SELECT s.created_at AS at,'sale' AS kind,s.id::text AS id,s.total::float8 AS amount,s.payment_method,
      u.name AS operator_name,
      COALESCE((SELECT string_agg(x.product_name || ' (' || x.size || ')', ', ' ORDER BY x.product_name)
        FROM (SELECT product_name,size FROM om_sale_items WHERE sale_id=s.id ORDER BY product_name LIMIT 2) x),'Vânzare') AS description
     FROM om_sales s JOIN auth_users u ON u.id=s.seller_id WHERE ($1='all' OR s.branch_id=$1)
     UNION ALL
     SELECT r.created_at,'return',r.id::text,-r.amount::float8,r.refund_method,u.name,'Retur client'
     FROM om_returns r JOIN auth_users u ON u.id=r.operator_id WHERE ($1='all' OR r.branch_id=$1)
    ) t ORDER BY at DESC LIMIT 8`,[branchId])
   ]);
   const countByStatus=Object.fromEntries(orders.rows.map(r=>[r.status,r.count]));
   const gross=sales.rows[0].gross,refunded=returns.rows[0].refunded;
   res.set('Cache-Control','no-store');
   res.json({asOf:new Date().toISOString(),localDate:new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Chisinau',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
    branchId,branches:branches.rows,
    sales:{gross,refunded,net:gross-refunded,count:sales.rows[0].count,returnCount:returns.rows[0].count,
     average:sales.rows[0].count?gross/sales.rows[0].count:0},
    history:history.rows,orders:countByStatus,stock:stock.rows[0],transfers:{inTransit:transfers.rows[0].count},
    transactions:transactions.rows});
  }catch(e){next(e)}
 });
}
