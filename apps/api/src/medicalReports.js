// ORTOMED: Confidential administrative reports for doctor-attributed POS sales.
// Returns against the original sales are subtracted, including returns registered after the sale period.
import {pool} from './db.js';
const moneyNumber=v=>Number(v||0);
const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const dateBounds=`s.created_at >= ($1::date::timestamp AT TIME ZONE 'Europe/Chisinau') AND s.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Europe/Chisinau')`;
const scoped=`${dateBounds} AND ($3::uuid IS NULL OR s.doctor_id=$3) AND ($4::text='all' OR s.branch_id=$4)`;
const salesLines=`WITH returned AS (
 SELECT ri.sale_item_id, SUM(ri.subtotal)::numeric(14,2) AS amount,
        SUM(ri.quantity)::int AS quantity
 FROM om_return_items ri JOIN om_returns r ON r.id=ri.return_id GROUP BY ri.sale_item_id
)
SELECT d.id AS "doctorId",d.name AS "doctorName",d.percent::float8 AS "currentPercent",
 s.id::text AS "saleId",s.created_at AS "soldAt",b.name AS "branchName",
 s.payment_method AS "paymentMethod",s.doctor_percent::float8 AS "appliedPercent",
 si.id::text AS "saleItemId",si.sku,si.product_name AS "productName",si.size,si.side,
 si.quantity,si.unit_price::float8 AS "unitPrice",si.subtotal::float8 AS "gross",
 COALESCE(ret.amount,0)::float8 AS "returned",
 (si.subtotal-COALESCE(ret.amount,0))::float8 AS "net",
 ROUND((si.subtotal-COALESCE(ret.amount,0))*s.doctor_percent/100,2)::float8 AS "estimatedSalary",
 COALESCE(ret.quantity,0)::int AS "returnedQuantity"
FROM om_sales s JOIN om_medical_consultants d ON d.id=s.doctor_id
 JOIN om_branches b ON b.id=s.branch_id
 JOIN om_sale_items si ON si.sale_id=s.id
 LEFT JOIN returned ret ON ret.sale_item_id=si.id
WHERE s.doctor_id IS NOT NULL AND s.doctor_percent IS NOT NULL AND ${scoped}`;
const sumSql=`WITH detail AS (${salesLines}) SELECT "doctorId", "doctorName", COUNT(DISTINCT "saleId")::int AS "salesCount",
 SUM(quantity)::int AS "quantity", SUM("gross")::float8 AS "gross", SUM("returned")::float8 AS "returned",
 SUM("net")::float8 AS "net", SUM("estimatedSalary")::float8 AS "estimatedSalary",
 MIN("appliedPercent")::float8 AS "minPercent",MAX("appliedPercent")::float8 AS "maxPercent"
 FROM detail GROUP BY "doctorId","doctorName"`;
const safeCell=value=>{
 let v=String(value??'');
 if(/^[\s]*[=+@\-\t\r]/.test(v)&&!/^[-]?\d+(?:\.\d+)?$/.test(v))v="'"+v;
 return '"'+v.replace(/"/g,'""')+'"';
};
const formatDate=v=>new Intl.DateTimeFormat('ro-RO',{timeZone:'Europe/Chisinau',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v));
const fmt=v=>moneyNumber(v).toFixed(2).replace('.',',');
export function registerMedicalReportRoutes(app,authenticate){
 const params=async(req,res)=>{
  if(req.user?.role!=='admin'){res.status(403).json({error:'FORBIDDEN'});return null}
  const {from,to,doctorId='',branchId='all'}=req.query;
  if(!validDay(from)||!validDay(to)||from>to||(+new Date(to)- +new Date(from))/86400000>3660){res.status(400).json({error:'INVALID_PERIOD'});return null}
  if(typeof doctorId!=='string'||(doctorId&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(doctorId))){res.status(400).json({error:'INVALID_MEDIC'});return null}
  if(typeof branchId!=='string'||branchId.length>80){res.status(400).json({error:'INVALID_BRANCH'});return null}
  if(branchId!=='all'){
   const b=await pool.query('SELECT id FROM om_branches WHERE id=$1',[branchId]);
   if(!b.rowCount){res.status(400).json({error:'INVALID_BRANCH'});return null}
  }
  return {from,to,doctorId:doctorId||null,branchId};
 };
 const getSummary=async opts=>{
  const data=await pool.query(sumSql,[opts.from,opts.to,opts.doctorId,opts.branchId]);
  const doctors=await pool.query(`SELECT id,name,percent::float8 AS percent FROM om_medical_consultants WHERE ($1::uuid IS NULL OR id=$1) ORDER BY name`,[opts.doctorId]);
  const byId=new Map(data.rows.map(r=>[r.doctorId,r]));
  return doctors.rows.map(d=>byId.get(d.id)||{doctorId:d.id,doctorName:d.name,currentPercent:d.percent,salesCount:0,quantity:0,gross:0,returned:0,net:0,estimatedSalary:0,minPercent:null,maxPercent:null});
 };
 app.get('/api/medical/admin-reports',authenticate,async(req,res,next)=>{
  try{
   const opts=await params(req,res);if(!opts)return;
   const type=req.query.type==='detail'?'detail':req.query.type==='summary'?'summary':null;
   if(!type)return res.status(400).json({error:'INVALID_REPORT_TYPE'});
   res.set('Cache-Control','no-store');
   if(type==='summary'){
    const rows=await getSummary(opts);
    const totals=rows.reduce((t,r)=>({gross:t.gross+moneyNumber(r.gross),returned:t.returned+moneyNumber(r.returned),net:t.net+moneyNumber(r.net),estimatedSalary:t.estimatedSalary+moneyNumber(r.estimatedSalary),salesCount:t.salesCount+Number(r.salesCount)}),{gross:0,returned:0,net:0,estimatedSalary:0,salesCount:0});
    return res.json({type,...opts,rows,totals,provisional:true,returnsPolicy:'all-registered-returns-for-selected-sales'});
   }
   const page=Number(req.query.page||1),pageSize=100;
   if(!Number.isSafeInteger(page)||page<1||page>100000)return res.status(400).json({error:'INVALID_PAGE'});
   const values=[opts.from,opts.to,opts.doctorId,opts.branchId];
   const [counter,rows]=await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS count FROM (${salesLines}) detail`,values),
    pool.query(`${salesLines} ORDER BY s.created_at DESC,s.id DESC,si.id DESC LIMIT $5 OFFSET $6`,[...values,pageSize,(page-1)*pageSize])
   ]);
   const overall=await pool.query(`WITH detail AS (${salesLines}) SELECT COALESCE(SUM("gross"),0)::float8 AS gross,COALESCE(SUM("returned"),0)::float8 AS returned,COALESCE(SUM("net"),0)::float8 AS net,COALESCE(SUM("estimatedSalary"),0)::float8 AS "estimatedSalary" FROM detail`,values);
   res.json({type,...opts,page,pageSize,totalRows:counter.rows[0].count,rows:rows.rows,totals:overall.rows[0],provisional:true,returnsPolicy:'all-registered-returns-for-selected-sales'});
  }catch(e){next(e)}
 });
 app.get('/api/medical/admin-reports.csv',authenticate,async(req,res,next)=>{
  try{
   const opts=await params(req,res);if(!opts)return;
   const type=req.query.type==='detail'?'detail':req.query.type==='summary'?'summary':null;
   if(!type)return res.status(400).json({error:'INVALID_REPORT_TYPE'});
   let header,lines;
   if(type==='summary'){
    const rows=await getSummary(opts);
    header=['Medic','Vânzări','Bucăți','Vânzări brut MDL','Retururi MDL','Vânzări net MDL','Procent aplicat','Estimare salariu variabil MDL'];
    lines=rows.map(r=>[r.doctorName,r.salesCount,r.quantity,fmt(r.gross),fmt(r.returned),fmt(r.net),r.minPercent===null?'—':r.minPercent===r.maxPercent?fmt(r.minPercent)+'%':'Variabil ('+fmt(r.minPercent)+'–'+fmt(r.maxPercent)+'%)',fmt(r.estimatedSalary)]);
   }else{
    const values=[opts.from,opts.to,opts.doctorId,opts.branchId];
    const count=await pool.query(`SELECT COUNT(*)::int AS count FROM (${salesLines}) detail`,values);
    if(count.rows[0].count>20000)return res.status(413).json({error:'REPORT_TOO_LARGE'});
    const {rows}=await pool.query(`${salesLines} ORDER BY s.created_at DESC,s.id DESC,si.id DESC`,values);
    header=['Data / ora','Medic','ID vânzare','SKU','Denumire produs','Mărime','Parte','Cantitate','Cantitate returnată','Preț unitar MDL','Vânzări brut MDL','Retururi MDL','Net MDL','Procent aplicat','Estimat salariu variabil MDL','Plată','Filială'];
    lines=rows.map(r=>[formatDate(r.soldAt),r.doctorName,r.saleId,r.sku,r.productName,r.size,r.side,r.quantity,r.returnedQuantity,fmt(r.unitPrice),fmt(r.gross),fmt(r.returned),fmt(r.net),fmt(r.appliedPercent)+'%',fmt(r.estimatedSalary),r.paymentMethod,r.branchName]);
   }
   const content='\ufeff'+[header,...lines].map(line=>line.map(safeCell).join(';')).join('\r\n');
   res.set({'Cache-Control':'no-store','Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="ORTOMED_medici_${type}_${opts.from}_${opts.to}.csv"`});
   res.send(content);
  }catch(e){next(e)}
 });
}
