// ORTOMED 08.58.0: referrals and confidential, provisional salary calculations.
import {pool,audit} from './db.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(res,code,status=400)=>res.status(status).json({error:code});
const clean=(v,max)=>typeof v==='string'?v.trim().slice(0,max+1):'';
const percentValid=x=>typeof x==='string'||typeof x==='number' ? /^(100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)$/.test(String(x)) : false;
export async function assertDoctorAssignment(client,doctorId){
 if(!doctorId)return false;
 if(!uuid.test(doctorId))return false;
 const result=await client.query('SELECT id FROM om_medical_consultants WHERE id=$1 AND is_active=true FOR SHARE',[doctorId]);
 return result.rowCount>0;
}
export function registerMedicalRoutes(app,authenticate){
 const admin=(req,res,next)=>req.user.role==='admin'?next():fail(res,'FORBIDDEN',403);
 const sales=(req,res,next)=>['admin','sales','branch'].includes(req.user.role)?next():fail(res,'FORBIDDEN',403);
 // Public to authenticated sales staff: strictly NO rates or earnings.
 app.get('/api/medical/choices',authenticate,sales,async(_req,res,next)=>{
  try{const {rows}=await pool.query('SELECT id,name,specialization FROM om_medical_consultants WHERE is_active=true ORDER BY name');res.json({doctors:rows})}catch(e){next(e)}
 });
 app.get('/api/medical/consultants',authenticate,admin,async(_req,res,next)=>{
  try{const {rows}=await pool.query('SELECT id,name,specialization,percent,is_active AS active FROM om_medical_consultants ORDER BY name');res.json({doctors:rows})}catch(e){next(e)}
 });
 app.post('/api/medical/consultants',authenticate,admin,async(req,res,next)=>{
  const name=clean(req.body?.name,160),specialization=clean(req.body?.specialization||'',160),percent=req.body?.percent;
  if(name.length<2||name.length>160||specialization.length>160||!percentValid(percent))return fail(res,'INVALID_MEDIC');
  try{const client=await pool.connect();try{await client.query('BEGIN');const {rows}=await client.query('INSERT INTO om_medical_consultants(name,specialization,percent) VALUES($1,$2,$3) RETURNING id,name,specialization,percent,is_active AS active',[name,specialization,percent]);await audit(client,req.user.id,'MEDIC_CREATED',null,{doctorId:rows[0].id});await client.query('COMMIT');res.status(201).json({doctor:rows[0]})}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}}catch(e){next(e)}
 });
 app.patch('/api/medical/consultants/:id',authenticate,admin,async(req,res,next)=>{
  const id=req.params.id;if(!uuid.test(id))return fail(res,'INVALID_ID');
  const keys=Object.keys(req.body||{});if(!keys.length||keys.some(k=>!['name','specialization','percent','active'].includes(k)))return fail(res,'INVALID_MEDIC');
  try{const client=await pool.connect();try{await client.query('BEGIN');const r=await client.query('SELECT * FROM om_medical_consultants WHERE id=$1 FOR UPDATE',[id]);if(!r.rowCount){await client.query('ROLLBACK');return fail(res,'NOT_FOUND',404)}
   const old=r.rows[0],name=req.body.name===undefined?old.name:clean(req.body.name,160),spec=req.body.specialization===undefined?old.specialization:clean(req.body.specialization,160),pct=req.body.percent===undefined?old.percent:req.body.percent,active=req.body.active===undefined?old.is_active:req.body.active;
   if(name.length<2||name.length>160||spec.length>160||!percentValid(pct)||typeof active!=='boolean'){await client.query('ROLLBACK');return fail(res,'INVALID_MEDIC')}
   // Do not deactivate a consultant assigned to an active doctor account.
   if(!active){const a=await client.query("SELECT id FROM auth_users WHERE role='doctor' AND is_active=true AND doctor_id=$1 LIMIT 1",[id]);if(a.rowCount){await client.query('ROLLBACK');return fail(res,'MEDIC_HAS_ACCOUNT',409)}}
   const {rows}=await client.query('UPDATE om_medical_consultants SET name=$2,specialization=$3,percent=$4,is_active=$5,updated_at=now() WHERE id=$1 RETURNING id,name,specialization,percent,is_active AS active',[id,name,spec,pct,active]);await audit(client,req.user.id,'MEDIC_UPDATED',null,{doctorId:id,active});await client.query('COMMIT');res.json({doctor:rows[0]});
  }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}}catch(e){next(e)}
 });
 // No client-selected doctorId for doctors; derive own ID from authenticated DB account.
 app.get('/api/medical/report',authenticate,async(req,res,next)=>{
  if(!['admin','doctor'].includes(req.user.role))return fail(res,'FORBIDDEN',403);
  const from=typeof req.query.from==='string'?req.query.from:'',to=typeof req.query.to==='string'?req.query.to:'';
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to)))return fail(res,'INVALID_PERIOD');
  let doctorId=req.user.role==='doctor'?req.user.doctor_id:req.query.doctorId||null;
  if(req.user.role==='doctor'&&!doctorId)return fail(res,'DOCTOR_NOT_ASSIGNED',403);
  if(doctorId&&!uuid.test(doctorId))return fail(res,'INVALID_MEDIC');
  try{const {rows}=await pool.query(`SELECT s.id AS "saleId",s.created_at AS "createdAt",s.total AS "saleTotal",s.doctor_percent AS "percent",
   d.id AS "doctorId",d.name AS "doctorName",b.name AS "branchName",
   COALESCE((SELECT SUM(ri.subtotal) FROM om_returns r JOIN om_return_items ri ON ri.return_id=r.id WHERE r.sale_id=s.id),0)::numeric(14,2) AS "returnedTotal",
   (s.total-COALESCE((SELECT SUM(ri.subtotal) FROM om_returns r JOIN om_return_items ri ON ri.return_id=r.id WHERE r.sale_id=s.id),0))::numeric(14,2) AS "netTotal",
   ROUND((s.total-COALESCE((SELECT SUM(ri.subtotal) FROM om_returns r JOIN om_return_items ri ON ri.return_id=r.id WHERE r.sale_id=s.id),0))*s.doctor_percent/100,2)::numeric(14,2) AS "estimatedVariableSalary"
   FROM om_sales s JOIN om_medical_consultants d ON d.id=s.doctor_id JOIN om_branches b ON b.id=s.branch_id
   WHERE ($1::uuid IS NULL OR s.doctor_id=$1) AND ($2::date IS NULL OR s.created_at >= $2::date)
   AND ($3::date IS NULL OR s.created_at < ($3::date + INTERVAL '1 day')) ORDER BY s.created_at DESC LIMIT 500`,[doctorId,from||null,to||null]);
   res.json({rows,provisional:true,currency:'MDL',limited:rows.length===500});
  }catch(e){next(e)}
 });
}
