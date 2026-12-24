import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import {rateLimit} from 'express-rate-limit';
import {pool,audit} from './db.js';
import {registerCashShiftRoutes} from './cashShifts.js';
import {registerInventoryRoutes} from './inventory.js';
import {registerTransferRoutes} from './transfers.js';
import {registerSalesRoutes} from './sales.js';
import {registerAdminOverviewRoutes} from './adminOverview.js';
import {registerBusinessReportRoutes} from './businessReports.js';
import {registerReturnRoutes} from './returns.js';
import {registerMedicalRoutes,assertDoctorAssignment} from './medicalReferrals.js';
import {registerMedicalReportRoutes} from './medicalReports.js';
import {registerMedicalBulletinRoutes} from './medicalBulletins.js';
import {registerTelegramLinkRoutes} from './telegramLink.js';
import {registerAdminTelegramRoutes} from './adminTelegram.js';
import {registerOnlineOrderRoutes} from './onlineOrders.js';
import {registerMarketingPartnerRoutes} from './marketingPartners.js';
import {registerPartnerCommissionRoutes} from './partnerCommissions.js';
import {registerPartnerCabinetRoutes} from './partnerCabinet.js';
import {registerPublicReferralTrafficRoutes} from './referralAnalytics.js';
import {ROLES,PERMISSIONS,can,emailOf,validEmail,validPassword,randomToken,hashToken,hashPassword,verifyPassword,publicUser} from './security.js';

const app=express();
const prod=process.env.NODE_ENV==='production';
const origin=process.env.FRONTEND_ORIGIN;
if(!origin || !/^https?:\/\//.test(origin) || (prod && !origin.startsWith('https://')))throw new Error('Set FRONTEND_ORIGIN (HTTPS required in production)');
if(prod && process.env.TRUST_PROXY!=='1')throw new Error('Production requires reverse-proxy configuration TRUST_PROXY=1');
if(process.env.TRUST_PROXY==='1')app.set('trust proxy',1);
app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({limit:'16kb'}));
app.use(cookieParser());
app.use((req,res,next)=>{
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Vary','Origin');
 if(req.headers.origin===origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,PATCH,OPTIONS');}
 if(req.method==='OPTIONS')return res.sendStatus(req.headers.origin===origin?204:403);
 // Deny cross-origin writes, including requests with no Origin (except non-browser setup via CLI).
 if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin)return res.status(403).json({error:'ORIGIN_NOT_ALLOWED'});
 next();
});
const cookieName=prod?'__Host-ortomed_session':'ortomed_session_dev';
const cookieOptions={httpOnly:true,secure:prod,sameSite:'strict',path:'/'};
const sessionDays=Math.max(1,Math.min(30,Number(process.env.SESSION_DAYS)||7));
const sessionMs=sessionDays*86400000;
const loginLimiter=rateLimit({windowMs:15*60000,limit:8,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'TOO_MANY_ATTEMPTS'}});
const writeLimiter=rateLimit({windowMs:60000,limit:60,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'RATE_LIMITED'}});
app.use('/api/',writeLimiter);
app.get('/api/health',(_req,res)=>res.json({status:'ok'}));

async function authenticate(req,res,next){
 try{
  const token=req.cookies[cookieName];
  if(typeof token!=='string'||token.length>200)return res.status(401).json({error:'UNAUTHENTICATED'});
  const {rows}=await pool.query(`SELECT s.id AS session_id,u.id,u.email,u.name,u.role,u.branch_id,u.doctor_id,u.is_active,u.created_at
   FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
   WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true`,[hashToken(token)]);
  if(!rows[0])return res.status(401).json({error:'UNAUTHENTICATED'});
  req.user=rows[0];req.sessionId=rows[0].session_id;next();
 }catch(err){next(err)}
}
const requirePermission=(permission)=>(req,res,next)=>can(req.user,permission)?next():res.status(403).json({error:'FORBIDDEN'});
const isUuid=(v)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const clean=(v,max=160)=>typeof v==='string'?v.trim().slice(0,max):'';
const strOrNull=(v,max=100)=>v==null||v===''?null:typeof v==='string'&&v.trim().length<=max?v.trim():undefined;
function validIdentity(role,branchId,doctorId){
 if(!ROLES.includes(role))return false;
 if(role==='branch'&&!branchId)return false;
 if(role==='doctor'&&!doctorId)return false;
 if(role!=='doctor'&&doctorId)return false;
 return true;
}

app.post('/api/auth/login',loginLimiter,async(req,res,next)=>{
 try{
  const email=emailOf(req.body?.email);const password=req.body?.password;
  if(!validEmail(email)||typeof password!=='string'||password.length>256)return res.status(401).json({error:'INVALID_CREDENTIALS'});
  const result=await pool.query('SELECT * FROM auth_users WHERE email=$1 AND is_active=true',[email]);
  const user=result.rows[0];
  // Same externally visible response for unknown / inactive / wrong password.
  const valid=user?await verifyPassword(user.password_hash,password):false;
  if(!valid)return res.status(401).json({error:'INVALID_CREDENTIALS'});
  const raw=randomToken();const expires=new Date(Date.now()+sessionMs);
  await pool.query('INSERT INTO auth_sessions(user_id,token_hash,expires_at) VALUES($1,$2,$3)',[user.id,hashToken(raw),expires]);
  await audit(pool,user.id,'LOGIN',user.id);
  res.cookie(cookieName,raw,{...cookieOptions,maxAge:sessionMs});
  res.json({user:publicUser(user),permissions:PERMISSIONS[user.role]});
 }catch(err){next(err)}
});
app.get('/api/auth/me',authenticate,(req,res)=>res.json({user:publicUser(req.user),permissions:PERMISSIONS[req.user.role]}));
app.post('/api/auth/logout',authenticate,async(req,res,next)=>{
 try{await pool.query('DELETE FROM auth_sessions WHERE id=$1',[req.sessionId]);await audit(pool,req.user.id,'LOGOUT',req.user.id);res.clearCookie(cookieName,cookieOptions);res.json({ok:true})}catch(err){next(err)}
});
app.post('/api/auth/change-password',authenticate,async(req,res,next)=>{
 try{
  const {oldPassword,newPassword}=req.body||{};
  if(typeof oldPassword!=='string'||!validPassword(newPassword))return res.status(400).json({error:'INVALID_PASSWORD'});
  const {rows}=await pool.query('SELECT password_hash FROM auth_users WHERE id=$1',[req.user.id]);
  if(!rows[0]||!await verifyPassword(rows[0].password_hash,oldPassword))return res.status(401).json({error:'INVALID_CREDENTIALS'});
  const hashed=await hashPassword(newPassword);
  const client=await pool.connect();try{await client.query('BEGIN');await client.query('UPDATE auth_users SET password_hash=$1,updated_at=now() WHERE id=$2',[hashed,req.user.id]);await client.query('DELETE FROM auth_sessions WHERE user_id=$1 AND id<>$2',[req.user.id,req.sessionId]);await audit(client,req.user.id,'PASSWORD_CHANGED',req.user.id);await client.query('COMMIT')}catch(err){await client.query('ROLLBACK');throw err}finally{client.release()}
  res.json({ok:true});
 }catch(err){next(err)}
});


// Persistent location registry. The server, not the browser, validates assignments.
async function assertAssignableBranch(client,branchId){
 if(!branchId)return true;
 const {rows}=await client.query('SELECT id FROM om_branches WHERE id=$1 AND is_active=true FOR SHARE',[branchId]);
 return Boolean(rows[0]);
}
function branchPayload(body){
 const name=clean(body?.name,160),city=clean(body?.city,120),address=clean(body?.address,240);
 if(name.length<2||name.length>160||city.length>120||address.length>240)return null;
 return {name,city,address};
}
app.get('/api/branches',authenticate,async(_req,res,next)=>{
 try{const {rows}=await pool.query(`SELECT b.id,b.name,b.city,b.address,b.type,b.is_active AS active,b.created_at,
 (SELECT count(*)::int FROM auth_users u WHERE u.branch_id=b.id AND u.is_active=true) AS active_staff
 FROM om_branches b ORDER BY (b.id='central') DESC,b.name`);res.json({branches:rows.map(b=>({id:b.id,name:b.name,city:b.city,address:b.address,type:b.type,active:b.active,activeStaff:b.active_staff,createdAt:b.created_at}))})}catch(err){next(err)}
});
app.post('/api/branches',authenticate,requirePermission('users:manage'),async(req,res,next)=>{
 const input=branchPayload(req.body);if(!input)return res.status(400).json({error:'INVALID_BRANCH'});
 try{const {randomUUID}=await import('node:crypto');const id=randomUUID();
 const client=await pool.connect();try{await client.query('BEGIN');
 const {rows}=await client.query("INSERT INTO om_branches(id,name,city,address,type) VALUES($1,$2,$3,$4,'branch') RETURNING *",[id,input.name,input.city,input.address]);
 await audit(client,req.user.id,'BRANCH_CREATED',null,{branchId:id,name:input.name});await client.query('COMMIT');res.status(201).json({branch:rows[0]});
 }catch(err){await client.query('ROLLBACK');throw err}finally{client.release()}
 }catch(err){next(err)}
});
app.patch('/api/branches/:id',authenticate,requirePermission('users:manage'),async(req,res,next)=>{
 const id=req.params.id;if(id!=='central'&&!isUuid(id))return res.status(400).json({error:'INVALID_ID'});
 const allowed=['name','city','address','active'];if(!req.body||!Object.keys(req.body).length||Object.keys(req.body).some(k=>!allowed.includes(k)))return res.status(400).json({error:'INVALID_PATCH'});
 const client=await pool.connect();try{await client.query('BEGIN');
 const {rows}=await client.query('SELECT * FROM om_branches WHERE id=$1 FOR UPDATE',[id]);const old=rows[0];
 if(!old){await client.query('ROLLBACK');return res.status(404).json({error:'NOT_FOUND'})}
 const input=branchPayload({name:req.body.name??old.name,city:req.body.city??old.city,address:req.body.address??old.address});
 const active=req.body.active===undefined?old.is_active:req.body.active;
 if(!input||typeof active!=='boolean'){await client.query('ROLLBACK');return res.status(400).json({error:'INVALID_BRANCH'})}
 if(!active&&id==='central'){await client.query('ROLLBACK');return res.status(409).json({error:'CENTRAL_REQUIRED'})}
 if(!active){const assigned=await client.query('SELECT count(*)::int AS n FROM auth_users WHERE branch_id=$1 AND is_active=true',[id]);
 if(assigned.rows[0].n>0){await client.query('ROLLBACK');return res.status(409).json({error:'BRANCH_HAS_STAFF'})}}
 const updated=await client.query('UPDATE om_branches SET name=$2,city=$3,address=$4,is_active=$5,updated_at=now() WHERE id=$1 RETURNING *',[id,input.name,input.city,input.address,active]);
 await audit(client,req.user.id,'BRANCH_UPDATED',null,{branchId:id,active,previousName:old.name,name:input.name});
 await client.query('COMMIT');res.json({branch:updated.rows[0]});
 }catch(err){await client.query('ROLLBACK');throw err}finally{client.release()}
});

app.get('/api/users',authenticate,requirePermission('users:manage'),async(_req,res,next)=>{
 try{const {rows}=await pool.query('SELECT id,email,name,role,branch_id,doctor_id,is_active,created_at FROM auth_users ORDER BY created_at DESC');res.json({users:rows.map(publicUser)})}catch(err){next(err)}
});
app.post('/api/users',authenticate,requirePermission('users:manage'),async(req,res,next)=>{
 try{
  const email=emailOf(req.body?.email);const name=clean(req.body?.name);const password=req.body?.password;const role=req.body?.role;
  const branchId=strOrNull(req.body?.branchId);const doctorId=strOrNull(req.body?.doctorId);
  if(!validEmail(email)||name.length<2||!validPassword(password)||branchId===undefined||doctorId===undefined||!validIdentity(role,branchId,doctorId))return res.status(400).json({error:'INVALID_USER'});
  const hashed=await hashPassword(password);
  const client=await pool.connect();try{
   await client.query('BEGIN');
   if(!await assertAssignableBranch(client,branchId)){await client.query('ROLLBACK');return res.status(400).json({error:'INVALID_BRANCH_ASSIGNMENT'})}
   if(role==='doctor'&&!await assertDoctorAssignment(client,doctorId)){await client.query('ROLLBACK');return res.status(400).json({error:'INVALID_MEDIC_ASSIGNMENT'})}
   const {rows}=await client.query('INSERT INTO auth_users(email,name,password_hash,role,branch_id,doctor_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[email,name,hashed,role,branchId,doctorId]);
   await audit(client,req.user.id,'USER_CREATED',rows[0].id,{role,branchId,doctorId});await client.query('COMMIT');res.status(201).json({user:publicUser(rows[0])});
  }catch(err){await client.query('ROLLBACK');if(err.code==='23505')return res.status(409).json({error:'EMAIL_EXISTS'});throw err}finally{client.release()}
 }catch(err){next(err)}
});
app.patch('/api/users/:id',authenticate,requirePermission('users:manage'),async(req,res,next)=>{
 if(!isUuid(req.params.id))return res.status(400).json({error:'INVALID_ID'});
 try{
  const allowed=['name','role','branchId','doctorId','active'];
  if(!Object.keys(req.body||{}).length||Object.keys(req.body).some(k=>!allowed.includes(k)))return res.status(400).json({error:'INVALID_PATCH'});
  const client=await pool.connect();try{
   await client.query('BEGIN');
   const {rows}=await client.query('SELECT * FROM auth_users WHERE id=$1 FOR UPDATE',[req.params.id]);
   const old=rows[0];if(!old){await client.query('ROLLBACK');return res.status(404).json({error:'NOT_FOUND'})}
   const name=req.body.name===undefined?old.name:clean(req.body.name);
   const role=req.body.role===undefined?old.role:req.body.role;
   const branchId=req.body.branchId===undefined?old.branch_id:strOrNull(req.body.branchId);
   const doctorId=req.body.doctorId===undefined?old.doctor_id:strOrNull(req.body.doctorId);
   const active=req.body.active===undefined?old.is_active:req.body.active;
   if(name.length<2||branchId===undefined||doctorId===undefined||typeof active!=='boolean'||!validIdentity(role,branchId,doctorId)){
    await client.query('ROLLBACK');return res.status(400).json({error:'INVALID_USER'});
   }
   if(!await assertAssignableBranch(client,branchId)){await client.query('ROLLBACK');return res.status(400).json({error:'INVALID_BRANCH_ASSIGNMENT'})}
   if(role==='doctor'&&!await assertDoctorAssignment(client,doctorId)){await client.query('ROLLBACK');return res.status(400).json({error:'INVALID_MEDIC_ASSIGNMENT'})}
   if(old.id===req.user.id&&(role!=='admin'||!active)){await client.query('ROLLBACK');return res.status(400).json({error:'CANNOT_REMOVE_OWN_ADMIN'})}
   if(old.role==='admin'&&old.is_active&&(role!=='admin'||!active)){
    const count=await client.query("SELECT count(*)::integer AS n FROM auth_users WHERE role='admin' AND is_active=true");
    if(count.rows[0].n<=1){await client.query('ROLLBACK');return res.status(409).json({error:'LAST_ADMIN'})}
   }
   const updated=await client.query('UPDATE auth_users SET name=$1,role=$2,branch_id=$3,doctor_id=$4,is_active=$5,updated_at=now() WHERE id=$6 RETURNING *',[name,role,branchId,doctorId,active,old.id]);
   if(role!==old.role||branchId!==old.branch_id||doctorId!==old.doctor_id||active!==old.is_active)await client.query('DELETE FROM auth_sessions WHERE user_id=$1',[old.id]);
   await audit(client,req.user.id,'USER_UPDATED',old.id,{role,branchId,doctorId,active});await client.query('COMMIT');res.json({user:publicUser(updated.rows[0])});
  }catch(err){await client.query('ROLLBACK');throw err}finally{client.release()}
 }catch(err){next(err)}
});
registerCashShiftRoutes(app,authenticate);
registerInventoryRoutes(app,authenticate);
registerTransferRoutes(app,authenticate);
registerSalesRoutes(app,authenticate);
registerAdminOverviewRoutes(app,authenticate);
registerBusinessReportRoutes(app,authenticate);
registerReturnRoutes(app,authenticate);
registerMedicalRoutes(app,authenticate);
registerMedicalReportRoutes(app,authenticate);
registerMedicalBulletinRoutes(app,authenticate);
registerTelegramLinkRoutes(app,authenticate);
registerAdminTelegramRoutes(app,authenticate);
registerOnlineOrderRoutes(app,authenticate);
registerMarketingPartnerRoutes(app,authenticate);
registerPartnerCommissionRoutes(app,authenticate);
registerPartnerCabinetRoutes(app,authenticate);
registerPublicReferralTrafficRoutes(app);
app.get('/api/auth/capabilities',authenticate,(req,res)=>res.json({permissions:PERMISSIONS[req.user.role],role:req.user.role,branchId:req.user.branch_id,doctorId:req.user.doctor_id}));
app.use((err,_req,res,_next)=>{console.error('API error:',err.code||err.name);res.status(500).json({error:'INTERNAL_ERROR'})});
const host=process.env.HOST||'localhost';const port=Number(process.env.PORT)||8787;
app.listen(port,host,()=>console.log(`ORTOMED auth API listening on ${host}:${port} (${prod?'production':'development'})`));
