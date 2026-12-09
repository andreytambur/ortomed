// ORTOMED 08.61.4: independent partner credentials and permissions.
import {createHash,randomBytes} from 'node:crypto';
import {pool,audit} from './db.js';
import {hashPassword,verifyPassword,validPassword} from './security.js';
import {rateLimit} from 'express-rate-limit';
import {partnerReferralReport} from './referralAnalytics.js';
const hash=t=>createHash('sha256').update(t).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const code=()=>randomBytes(18).toString('hex');
const uuid=/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const prod=process.env.NODE_ENV==='production';
const cookieName=prod?'__Host-ortomed_partner':'ortomed_partner_dev';
const cookieOptions={httpOnly:true,secure:prod,sameSite:'strict',path:'/'};
const reject=(res,error,status=400)=>res.status(status).json({error});
const loginLimit=rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'TOO_MANY_ATTEMPTS'}});
const format=p=>({id:p.id,name:p.name,slug:p.referral_slug,promoCode:p.promo_code,percent:Number(p.commission_percent),active:p.is_active});
function sendSession(res,raw){res.cookie(cookieName,raw,{...cookieOptions,maxAge:7*24*3600*1000});}
export function registerPartnerCabinetRoutes(app,authenticate){
 const admin=(req,res,next)=>req.user?.role==='admin'?next():reject(res,'FORBIDDEN',403);
 async function partnerAuth(req,res,next){
  try{const t=req.cookies[cookieName];if(typeof t!=='string'||t.length!==64)return reject(res,'UNAUTHENTICATED',401);
   const r=await pool.query(`SELECT p.id,p.name,p.referral_slug,p.promo_code,p.commission_percent,p.is_active
    FROM om_partner_sessions s JOIN om_marketing_partners p ON p.id=s.partner_id
    JOIN om_partner_accounts a ON a.partner_id=p.id AND a.password_hash IS NOT NULL
    WHERE s.token_hash=$1 AND s.expires_at>now() AND p.is_active=true`,[hash(t)]);
   if(!r.rowCount)return reject(res,'UNAUTHENTICATED',401);req.partner=r.rows[0];req.partnerToken=hash(t);next();
  }catch(e){next(e)}
 }
 // Administrator generates a ONE-TIME invitation; it expires after 24h. No plaintext password stored.
 app.post('/api/partners/:id/cabinet-invite',authenticate,admin,async(req,res,next)=>{
  if(!uuid.test(req.params.id))return reject(res,'INVALID_ID');
  const c=await pool.connect();try{
   await c.query('BEGIN');const p=await c.query('SELECT id,is_active FROM om_marketing_partners WHERE id=$1 FOR UPDATE',[req.params.id]);
   if(!p.rowCount||!p.rows[0].is_active){await c.query('ROLLBACK');return reject(res,'PARTNER_INACTIVE',404)}
   const raw=token();await c.query(`INSERT INTO om_partner_accounts(partner_id,invite_hash,invite_expires_at)
    VALUES($1,$2,now()+interval '24 hours') ON CONFLICT(partner_id) DO UPDATE SET
    invite_hash=excluded.invite_hash,invite_expires_at=excluded.invite_expires_at,updated_at=now()`,[req.params.id,hash(raw)]);
   await audit(c,req.user.id,'PARTNER_CABINET_INVITE',req.params.id);await c.query('COMMIT');
   res.json({inviteToken:raw,validHours:24});
  }catch(e){await c.query('ROLLBACK').catch(()=>{});next(e)}finally{c.release()}
 });
 app.post('/api/partner-portal/activate',loginLimit,async(req,res,next)=>{
  const invite=typeof req.body?.token==='string'?req.body.token:'';const password=req.body?.password;
  if(!/^[a-f0-9]{64}$/.test(invite)||!validPassword(password))return reject(res,'INVALID_INVITE');
  const c=await pool.connect();try{
   await c.query('BEGIN');const r=await c.query(`SELECT a.partner_id FROM om_partner_accounts a JOIN om_marketing_partners p ON p.id=a.partner_id
    WHERE a.invite_hash=$1 AND a.invite_expires_at>now() AND p.is_active=true FOR UPDATE OF a`,[hash(invite)]);
   if(!r.rowCount){await c.query('ROLLBACK');return reject(res,'INVALID_OR_EXPIRED_INVITE',401)}
   const pid=r.rows[0].partner_id;const pass=await hashPassword(password);const raw=token();
   await c.query(`UPDATE om_partner_accounts SET password_hash=$2,invite_hash=NULL,invite_expires_at=NULL,updated_at=now() WHERE partner_id=$1`,[pid,pass]);
   await c.query('DELETE FROM om_partner_sessions WHERE partner_id=$1',[pid]);
   await c.query(`INSERT INTO om_partner_sessions(token_hash,partner_id,expires_at) VALUES($1,$2,now()+interval '7 days')`,[hash(raw),pid]);
   await c.query('COMMIT');sendSession(res,raw);res.json({ok:true});
  }catch(e){await c.query('ROLLBACK').catch(()=>{});next(e)}finally{c.release()}
 });
 app.post('/api/partner-portal/login',loginLimit,async(req,res,next)=>{
  const email=typeof req.body?.email==='string'?req.body.email.trim().toLowerCase():'';
  const password=req.body?.password;
  if(email.length>254||!email||typeof password!=='string'||password.length>256)return reject(res,'INVALID_CREDENTIALS',401);
  try{const r=await pool.query(`SELECT a.partner_id,a.password_hash FROM om_partner_accounts a
   JOIN om_marketing_partners p ON p.id=a.partner_id WHERE lower(p.email)=$1 AND p.is_active=true`,[email]);
   if(r.rows.length!==1||!r.rows[0].password_hash||!await verifyPassword(r.rows[0].password_hash,password))return reject(res,'INVALID_CREDENTIALS',401);
   const raw=token();await pool.query(`INSERT INTO om_partner_sessions(token_hash,partner_id,expires_at) VALUES($1,$2,now()+interval '7 days')`,[hash(raw),r.rows[0].partner_id]);
   sendSession(res,raw);res.json({ok:true});
  }catch(e){next(e)}
 });
 app.post('/api/partner-portal/logout',partnerAuth,async(req,res,next)=>{
  try{await pool.query('DELETE FROM om_partner_sessions WHERE token_hash=$1',[req.partnerToken]);res.clearCookie(cookieName,cookieOptions);res.json({ok:true})}catch(e){next(e)}
 });
 app.get('/api/partner-portal/me',partnerAuth,async(req,res,next)=>{
  try{
   const pid=req.partner.id;
   const [c,a,t,b,offline]=await Promise.all([
    pool.query(`SELECT c.order_id,c.amount::float8 AS amount,c.basis_total::float8 AS total,c.percent_snapshot::float8 AS percent,
      c.state,c.created_at,o.order_number AS number,o.status AS order_status
      FROM om_partner_commissions c JOIN om_online_orders o ON o.id=c.order_id WHERE c.partner_id=$1 ORDER BY c.created_at DESC LIMIT 100`,[pid]),
    pool.query(`SELECT o.order_number AS number,o.status,o.total::float8 AS total,a.attribution_source AS source,a.created_at FROM om_partner_online_attributions a
      JOIN om_online_orders o ON o.id=a.order_id WHERE a.partner_id=$1 ORDER BY a.created_at DESC LIMIT 100`,[pid]),
    pool.query('SELECT linked_at FROM om_partner_telegram_links WHERE partner_id=$1',[pid]),
    pool.query(`SELECT b.id,b.title,b.message,b.created_at,r.read_at FROM om_partner_bulletin_recipients r JOIN om_partner_bulletins b ON b.id=r.bulletin_id WHERE r.partner_id=$1 ORDER BY b.created_at DESC LIMIT 30`,[pid]),
    pool.query(`SELECT sale_id AS order_id,LEFT(sale_id::text,8) AS number,net_total::float8 AS total,percent_snapshot::float8 AS percent,
    CASE WHEN state='paid' THEN paid_amount WHEN state='approved' THEN approved_amount ELSE commission END::float8 AS amount,
    commission::float8 AS calculated_amount,overpaid_amount::float8 AS overpaid_amount,created_at,'offline' AS channel,state,'completed' AS order_status
    FROM om_partner_offline_finance_view WHERE partner_id=$1 ORDER BY created_at DESC LIMIT 100`,[pid])
   ]);
   const totals={estimated:0,approved:0,paid:0,void:0};for(const x of c.rows)totals[x.state]+=x.amount;for(const x of offline.rows)if(x.state in totals)totals[x.state]+=x.amount;
   res.json({partner:format(req.partner),commissions:[...c.rows.map(x=>({...x,channel:'online'})),...offline.rows].sort((x,y)=>new Date(y.created_at)-new Date(x.created_at)),attributions:a.rows,totals,telegram:{linked:!!t.rowCount,linkedAt:t.rows[0]?.linked_at||null},messages:b.rows});
  }catch(e){next(e)}
 });
 app.post('/api/partner-portal/telegram-code',partnerAuth,async(req,res,next)=>{
  try{const raw=code();await pool.query(`INSERT INTO om_partner_telegram_codes(partner_id,code_hash,expires_at) VALUES($1,$2,now()+interval '10 minutes')
    ON CONFLICT(partner_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at`,[req.partner.id,hash(raw)]);
   res.json({code:'bp_'+raw,validMinutes:10});
  }catch(e){next(e)}
 });
 app.post('/api/partner-portal/telegram-unlink',partnerAuth,async(req,res,next)=>{
  try{await pool.query('DELETE FROM om_partner_telegram_links WHERE partner_id=$1',[req.partner.id]);res.json({ok:true})}catch(e){next(e)}
 });
 app.post('/api/partner-portal/messages/:id/read',partnerAuth,async(req,res,next)=>{
  if(!uuid.test(req.params.id))return reject(res,'INVALID_ID');
  try{await pool.query('UPDATE om_partner_bulletin_recipients SET read_at=COALESCE(read_at,now()) WHERE partner_id=$1 AND bulletin_id=$2',[req.partner.id,req.params.id]);res.json({ok:true})}catch(e){next(e)}
 });
 // 08.61.7 — one read-only financial report for the private partner and the administrator.
 // Dates apply to the sale/order date; payment dates remain visible in separate columns.
 const analyticsQuery=`SELECT * FROM (
   SELECT 'online'::text AS channel,c.order_id AS id,c.partner_id,p.name AS partner_name,
     o.order_number::text AS reference,c.created_at, c.percent_snapshot::float8 AS percent,
     c.basis_total::float8 AS gross,0::float8 AS refunded,c.basis_total::float8 AS net,
     c.amount::float8 AS calculated, c.state,
     CASE WHEN c.state='approved' THEN c.amount ELSE 0 END::float8 AS approved,
     CASE WHEN c.state='paid' THEN c.amount ELSE 0 END::float8 AS paid,
     c.approved_at,c.paid_at,c.note,0::float8 AS adjustment
   FROM om_partner_commissions c
   JOIN om_online_orders o ON o.id=c.order_id
   JOIN om_marketing_partners p ON p.id=c.partner_id
   UNION ALL
   SELECT 'offline'::text,v.sale_id AS id,v.partner_id,p.name AS partner_name,
     LEFT(v.sale_id::text,8) AS reference,v.created_at,v.percent_snapshot::float8 AS percent,
     v.basis_total::float8 AS gross,v.refunded_total::float8 AS refunded,
     v.net_total::float8 AS net,v.commission::float8 AS calculated,v.state,
     CASE WHEN v.state='approved' THEN v.approved_amount ELSE 0 END::float8 AS approved,
     CASE WHEN v.state='paid' THEN v.paid_amount ELSE 0 END::float8 AS paid,
     v.approved_at,v.paid_at,v.note,v.overpaid_amount::float8 AS adjustment
   FROM om_partner_offline_finance_view v
   JOIN om_marketing_partners p ON p.id=v.partner_id
 ) x WHERE ($1::uuid IS NULL OR x.partner_id=$1::uuid)
 AND ($2::timestamptz IS NULL OR x.created_at >= $2::timestamptz)
 AND ($3::timestamptz IS NULL OR x.created_at < $3::timestamptz)
 ORDER BY x.created_at DESC,x.id DESC LIMIT 5001`;
 const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
 async function analytics(req,res,next,partnerId){
  try{
   const from=req.query.from||null,to=req.query.to||null;
   if((from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&from>to))return reject(res,'INVALID_DATE_RANGE');
   const start=from?from+'T00:00:00Z':null;
   const end=to?new Date(Date.parse(to+'T00:00:00Z')+86400000).toISOString():null;
   const r=await pool.query(analyticsQuery,[partnerId,start,end]);
   const truncated=r.rows.length>5000;
   const rows=r.rows.slice(0,5000);
   const totals={sales:rows.length,gross:0,refunded:0,net:0,estimated:0,approved:0,paid:0,adjustment:0,online:0,offline:0};
   for(const v of rows){totals.gross+=v.gross;totals.refunded+=v.refunded;totals.net+=v.net;
    if(v.state==='estimated')totals.estimated+=v.calculated;
    totals.approved+=v.approved;totals.paid+=v.paid;totals.adjustment+=v.adjustment;
    totals[v.channel]++;}
   res.json({rows,totals,truncated,period:{from,to},notice:'Filtrul datei se aplică la data vânzării. Plățile sunt afișate cu data lor efectivă. Retururile online nu sunt deduse automat; verificați separat. Dacă raportul este limitat, totalurile acoperă doar rândurile afișate.'});
  }catch(e){next(e)}
 }
 app.get('/api/partner-portal/analytics',partnerAuth,(req,res,next)=>analytics(req,res,next,req.partner.id));
 app.get('/api/partners/analytics',authenticate,admin,(req,res,next)=>{
  const partnerId=req.query.partnerId||null;
  if(partnerId&&!uuid.test(partnerId))return reject(res,'INVALID_PARTNER_ID');
  return analytics(req,res,next,partnerId);
 });
 app.get('/api/partner-portal/referral-stats',partnerAuth,(req,res,next)=>partnerReferralReport(req,res,next,req.partner.id));
 app.get('/api/partners/referral-stats',authenticate,admin,(req,res,next)=>partnerReferralReport(req,res,next,req.query.partnerId||null));
 // A partner bulletin is scoped to ONE registered partner or all active partners.
 app.post('/api/partners/bulletins',authenticate,admin,async(req,res,next)=>{
  const title=typeof req.body?.title==='string'?req.body.title.trim():'';
  const message=typeof req.body?.message==='string'?req.body.message.trim():'';
  const recipient=req.body?.partnerId||'all';
  if(!title||title.length>180||!message||message.length>3000||(recipient!=='all'&&!uuid.test(recipient)))return reject(res,'INVALID_BULLETIN');
  const c=await pool.connect();try{await c.query('BEGIN');
   const r=await c.query('INSERT INTO om_partner_bulletins(title,message,created_by) VALUES($1,$2,$3) RETURNING id',[title,message,req.user.id]);
   const added=await c.query(`INSERT INTO om_partner_bulletin_recipients(bulletin_id,partner_id)
    SELECT $1,id FROM om_marketing_partners WHERE is_active=true AND ($2='all' OR id::text=$2) RETURNING partner_id`,[r.rows[0].id,recipient]);
   if(!added.rowCount){await c.query('ROLLBACK');return reject(res,'NO_ACTIVE_RECIPIENTS',422)}
   await audit(c,req.user.id,'PARTNER_BULLETIN_CREATED',r.rows[0].id,{recipient,count:added.rowCount});await c.query('COMMIT');res.status(201).json({ok:true,count:added.rowCount});
  }catch(e){await c.query('ROLLBACK').catch(()=>{});next(e)}finally{c.release()}
 });
}
