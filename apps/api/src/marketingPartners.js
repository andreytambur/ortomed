// ORTOMED 08.61.0.1 — admin-only blogger registry, public URL slug + separate promo code.
// Attribution, discounts, commissions and Telegram linkage are NOT enabled in this stage.
import {randomBytes} from 'node:crypto';
import {pool,audit} from './db.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(res,error,status=400)=>res.status(status).json({error});
const trim=(x,max)=>typeof x==='string'&&x.trim().length<=max?x.trim():null;
const optional=(x,max)=>x==null||x===''?'':trim(x,max);
const validPercent=v=> (typeof v==='string'||typeof v==='number') && /^(100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)$/.test(String(v));
const validPromo=s=>/^[A-Z0-9]{4,24}$/.test(s);
const record=r=>({id:r.id,name:r.name,code:r.referral_code,slug:r.referral_slug,promoCode:r.promo_code,percent:Number(r.commission_percent),phone:r.phone||'',email:r.email||'',socialUrl:r.social_url||'',notes:r.notes||'',active:r.is_active,createdAt:r.created_at,updatedAt:r.updated_at});
const select='id,name,referral_code,referral_slug,promo_code,commission_percent,phone,email,social_url,notes,is_active,created_at,updated_at';
const newCode=()=>`OM${randomBytes(6).toString('hex').toUpperCase()}`;
const cyrillic={а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ы:'y',э:'e',ю:'yu',я:'ya',ь:'',ъ:'',і:'i',ї:'yi',є:'ye',ґ:'g'};
const normalizeName=s=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[а-яёіїєґьъ]/g,c=>cyrillic[c]||'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,42).replace(/-$/,'');
const generatedSlug=s=>`${normalizeName(s)||'blogger'}-${randomBytes(3).toString('hex')}`;
const generatedPromo=s=>`${(normalizeName(s).replace(/-/g,'').toUpperCase().slice(0,10)||'ORTOMED')}${randomBytes(2).toString('hex').toUpperCase()}`;
function validate(body,old){
 const name=body.name===undefined?old?.name:trim(body.name,160);
 const percent=body.percent===undefined?old?.commission_percent:body.percent;
 const phone=body.phone===undefined?(old?.phone||''):optional(body.phone,50);
 const email=body.email===undefined?(old?.email||''):optional(body.email,254);
 const socialUrl=body.socialUrl===undefined?(old?.social_url||''):optional(body.socialUrl,500);
 const notes=body.notes===undefined?(old?.notes||''):optional(body.notes,1000);
 const active=body.active===undefined?(old?.is_active??true):body.active;
 const promoCode=body.promoCode===undefined?(old?.promo_code||null):String(body.promoCode||'').trim().toUpperCase();
 if(!name||name.length<2||!validPercent(percent)||phone===null||email===null||socialUrl===null||notes===null||typeof active!=='boolean'||(promoCode!==null&&!validPromo(promoCode)))return null;
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return null;
 if(socialUrl){try{const u=new URL(socialUrl);if(!['https:','http:'].includes(u.protocol))return null}catch{return null}}
 return {name,percent,phone:phone||null,email:email||null,socialUrl:socialUrl||null,notes:notes||null,active,promoCode};
}
export function registerMarketingPartnerRoutes(app,authenticate){
 const admin=(req,res,next)=>req.user?.role==='admin'?next():fail(res,'FORBIDDEN',403);
 app.get('/api/partners',authenticate,admin,async(_req,res,next)=>{
  try{const {rows}=await pool.query(`SELECT ${select} FROM om_marketing_partners ORDER BY created_at DESC LIMIT 1000`);res.json({partners:rows.map(record)})}catch(e){next(e)}
 });
 app.post('/api/partners',authenticate,admin,async(req,res,next)=>{
  if(!req.body||Object.keys(req.body).some(k=>!['name','percent','phone','email','socialUrl','notes','active','promoCode'].includes(k)))return fail(res,'INVALID_PARTNER');
  const value=validate(req.body);if(!value)return fail(res,'INVALID_PARTNER');
  let client;
  try{
   client=await pool.connect();await client.query('BEGIN');
   let partner;
   for(let attempt=0;attempt<6;attempt++){
    const code=newCode(),slug=generatedSlug(value.name),promo=value.promoCode||generatedPromo(value.name);
    try{
     // Savepoint keeps transaction valid when unique values collide.
     await client.query('SAVEPOINT partner_create');
     const result=await client.query(`INSERT INTO om_marketing_partners (name,referral_code,referral_slug,promo_code,commission_percent,phone,email,social_url,notes,is_active)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${select}`,
      [value.name,code,slug,promo,value.percent,value.phone,value.email,value.socialUrl,value.notes,value.active]);
     partner=result.rows[0];await client.query('RELEASE SAVEPOINT partner_create');break;
    }catch(e){await client.query('ROLLBACK TO SAVEPOINT partner_create');if(e.code!=='23505')throw e;if(value.promoCode)return await failWithRollback(client,res,'PROMO_CODE_ALREADY_USED');}
   }
   if(!partner)throw new Error('PARTNER_CODE_COLLISION');
   await audit(client,req.user.id,'MARKETING_PARTNER_CREATED',partner.id,{code:partner.referral_code,slug:partner.referral_slug,promoCode:partner.promo_code,percent:Number(partner.commission_percent)});
   await client.query('COMMIT');res.status(201).json({partner:record(partner)});
  }catch(e){if(client)await client.query('ROLLBACK').catch(()=>{});next(e)}finally{client?.release()}
 });
 app.patch('/api/partners/:id',authenticate,admin,async(req,res,next)=>{
  if(!uuid.test(req.params.id))return fail(res,'INVALID_ID');
  if(!req.body||!Object.keys(req.body).length||Object.keys(req.body).some(k=>!['name','percent','phone','email','socialUrl','notes','active','promoCode'].includes(k)))return fail(res,'INVALID_PARTNER');
  let client;
  try{
   client=await pool.connect();await client.query('BEGIN');
   const previous=await client.query(`SELECT ${select} FROM om_marketing_partners WHERE id=$1 FOR UPDATE`,[req.params.id]);
   if(!previous.rows[0]){await client.query('ROLLBACK');return fail(res,'NOT_FOUND',404)}
   const old=previous.rows[0],value=validate(req.body,old);if(!value){await client.query('ROLLBACK');return fail(res,'INVALID_PARTNER')}
   const {rows}=await client.query(`UPDATE om_marketing_partners SET name=$2,commission_percent=$3,phone=$4,email=$5,social_url=$6,notes=$7,is_active=$8,promo_code=$9,updated_at=now() WHERE id=$1 RETURNING ${select}`,
   [req.params.id,value.name,value.percent,value.phone,value.email,value.socialUrl,value.notes,value.active,value.promoCode]);
   await audit(client,req.user.id,'MARKETING_PARTNER_UPDATED',req.params.id,{oldPercent:Number(old.commission_percent),newPercent:Number(rows[0].commission_percent),oldActive:old.is_active,newActive:rows[0].is_active,oldPromoCode:old.promo_code,newPromoCode:rows[0].promo_code});
   await client.query('COMMIT');res.json({partner:record(rows[0])});
  }catch(e){if(client)await client.query('ROLLBACK').catch(()=>{});if(e.code==='23505')return fail(res,'PROMO_CODE_ALREADY_USED',409);next(e)}finally{client?.release()}
 });
}
async function failWithRollback(client,res,error){await client.query('ROLLBACK');return fail(res,error,409)}
