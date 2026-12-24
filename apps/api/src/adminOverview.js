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

 // Itemized POS sales report by Moldova local calendar dates; read-only and admin-only.
 // Online orders are intentionally excluded until converted into an actual POS sale.
 const validateReport=async(req,res)=>{
  if(req.user?.role!=='admin'){res.status(403).json({error:'FORBIDDEN'});return null}
  const {from,to,branchId='all'}=req.query;
  const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  if(!validDate(from)||!validDate(to)||from>to||(+new Date(to)- +new Date(from))/86400000>366){res.status(400).json({error:'INVALID_PERIOD'});return null}
  if(typeof branchId!=='string'||branchId.length>80){res.status(400).json({error:'INVALID_BRANCH'});return null}
  if(branchId!=='all'){
   const branch=await pool.query('SELECT id FROM om_branches WHERE id=$1',[branchId]);
   if(!branch.rowCount){res.status(400).json({error:'INVALID_BRANCH'});return null}
  }
  return {from,to,branchId};
 };
 const reportWhere=`s.created_at >= ($1::date::timestamp AT TIME ZONE 'Europe/Chisinau')
  AND s.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Europe/Chisinau')
  AND ($3='all' OR s.branch_id=$3)`;
 const linesSql=`SELECT s.id::text AS "saleId",s.created_at AS "soldAt",b.name AS "branchName",
  si.id::text AS "itemId",si.sku,si.product_name AS "productName",si.size,si.side,
  si.quantity,si.unit_price::float8 AS "unitPrice",si.subtotal::float8 AS "amount",
  s.payment_method AS "paymentMethod"
  FROM om_sales s JOIN om_sale_items si ON si.sale_id=s.id
  JOIN om_branches b ON b.id=s.branch_id WHERE ${reportWhere}`;
 const reportTotalsSql=`SELECT
   (SELECT COUNT(*)::int FROM om_sales s WHERE ${reportWhere}) AS "saleCount",
   (SELECT COUNT(*)::int FROM om_sales s JOIN om_sale_items si ON si.sale_id=s.id WHERE ${reportWhere}) AS "lineCount",
   (SELECT COALESCE(SUM(total),0)::float8 FROM om_sales s WHERE ${reportWhere}) AS gross,
   (SELECT COALESCE(SUM(total) FILTER(WHERE payment_method='cash'),0)::float8 FROM om_sales s WHERE ${reportWhere}) AS cash,
   (SELECT COALESCE(SUM(total) FILTER(WHERE payment_method='card'),0)::float8 FROM om_sales s WHERE ${reportWhere}) AS card,
   (SELECT COALESCE(SUM(total) FILTER(WHERE payment_method='bank'),0)::float8 FROM om_sales s WHERE ${reportWhere}) AS bank,
   (SELECT COALESCE(SUM(r.amount),0)::float8 FROM om_returns r
      WHERE r.created_at >= ($1::date::timestamp AT TIME ZONE 'Europe/Chisinau')
        AND r.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Europe/Chisinau')
        AND ($3='all' OR r.branch_id=$3)) AS refunded`;
 app.get('/api/admin/sales-report',authenticate,async(req,res,next)=>{
  try{
   const opts=await validateReport(req,res);if(!opts)return;
   const page=Number(req.query.page??1),pageSize=50;
   if(!Number.isSafeInteger(page)||page<1||page>100000)return res.status(400).json({error:'INVALID_PAGE'});
   const params=[opts.from,opts.to,opts.branchId];
   const [totals,items]=await Promise.all([
    pool.query(reportTotalsSql,params),
    pool.query(`${linesSql} ORDER BY s.created_at DESC,s.id DESC,si.id DESC LIMIT $4 OFFSET $5`,[...params,pageSize,(page-1)*pageSize])
   ]);
   res.set('Cache-Control','no-store');
   res.json({...opts,page,pageSize,totals:{...totals.rows[0],net:totals.rows[0].gross-totals.rows[0].refunded},items:items.rows});
  }catch(e){next(e)}
 });
 // Server-side CSV export avoids browser-side pagination truncation. Fail explicitly if too large.
 app.get('/api/admin/sales-report.csv',authenticate,async(req,res,next)=>{
  try{
   const opts=await validateReport(req,res);if(!opts)return;
   const params=[opts.from,opts.to,opts.branchId];
   const count=await pool.query(`SELECT COUNT(*)::int AS count FROM om_sales s JOIN om_sale_items si ON si.sale_id=s.id WHERE ${reportWhere}`,params);
   if(count.rows[0].count>20000)return res.status(413).json({error:'REPORT_TOO_LARGE'});
   const items=await pool.query(`${linesSql} ORDER BY s.created_at DESC,s.id DESC,si.id DESC`,params);
   const csvCell=v=>{
    let txt=String(v??'');
    if(/^[\s]*[=+@\-\t\r]/.test(txt) && !/^-?\d+(\.\d+)?$/.test(txt))txt="'"+txt; // spreadsheet formula injection
    return '"'+txt.replace(/"/g,'""')+'"';
   };
   const formatDate=v=>new Intl.DateTimeFormat('ro-RO',{timeZone:'Europe/Chisinau',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v));
   const header=['Data / ora','SKU','Denumire produs','Mărime','Parte','Cantitate','Preț unitar (MDL)','Sumă (MDL)','Plată','Filială','ID vânzare'];
   const lines=[header.join(';'),...items.rows.map(r=>[
    formatDate(r.soldAt),r.sku,r.productName,r.size,r.side,r.quantity,r.unitPrice.toFixed(2).replace('.',','),r.amount.toFixed(2).replace('.',','),
    ({cash:'Numerar',card:'Card',bank:'Transfer bancar'})[r.paymentMethod]??r.paymentMethod,r.branchName,r.saleId
   ].map(csvCell).join(';'))];
   res.set({'Cache-Control':'no-store','Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="ORTOMED_vanzari_${opts.from}_${opts.to}.csv"`});
   res.send('\ufeff'+lines.join('\r\n'));
  }catch(e){next(e)}
 });

}
