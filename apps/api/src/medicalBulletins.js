// ORTOMED 08.58.1: one-way product news from admins to doctor accounts.
import {pool,audit} from './db.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(res,code,status=400)=>res.status(status).json({error:code});
const text=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():'';
const dateValid=(s)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function registerMedicalBulletinRoutes(app,authenticate){
 const onlyAdmin=(req,res,next)=>req.user.role==='admin'?next():fail(res,'FORBIDDEN',403);
 const onlyViewer=(req,res,next)=>['admin','doctor'].includes(req.user.role)?next():fail(res,'FORBIDDEN',403);
 app.get('/api/medical/bulletins/products',authenticate,onlyAdmin,async(_req,res,next)=>{
  try{const {rows}=await pool.query(`SELECT p.id,p.sku,p.name,
   COALESCE((SELECT json_agg(json_build_object('id',v.id,'size',v.size,'side',v.side) ORDER BY v.size,v.side)
    FROM om_product_variants v WHERE v.product_id=p.id AND v.is_active=true),'[]'::json) AS variants
   FROM om_products p WHERE p.is_active=true ORDER BY p.name,p.sku LIMIT 500`);res.json({products:rows})}catch(e){next(e)}
 });
 app.get('/api/medical/bulletins',authenticate,onlyViewer,async(req,res,next)=>{
  if(req.user.role==='doctor'&&(!req.user.doctor_id||!uuid.test(req.user.doctor_id)))return fail(res,'DOCTOR_NOT_ASSIGNED',403);
  try{const admin=req.user.role==='admin';const {rows}=await pool.query(`SELECT b.id,b.product_id AS "productId",b.variant_id AS "variantId",
    p.sku,p.name AS "productName",v.size,v.side,b.title,b.message,b.reason,b.priority,
    b.expires_at AS "expiresAt",b.created_at AS "createdAt",b.archived_at AS "archivedAt",
    (CASE WHEN $1::boolean THEN COALESCE((SELECT json_agg(json_build_object('id',d.id,'name',d.name,'readAt',r.read_at,
       'telegramLinked',EXISTS(SELECT 1 FROM om_telegram_doctor_links l WHERE l.doctor_id=d.id),
       'telegramState',(SELECT n.state FROM om_telegram_notifications n WHERE n.doctor_id=d.id AND n.kind='bulletin' AND n.source_id=b.id),
       'telegramSentAt',(SELECT n.sent_at FROM om_telegram_notifications n WHERE n.doctor_id=d.id AND n.kind='bulletin' AND n.source_id=b.id),
       'telegramAttempts',COALESCE((SELECT n.attempts FROM om_telegram_notifications n WHERE n.doctor_id=d.id AND n.kind='bulletin' AND n.source_id=b.id),0)) ORDER BY d.name)
      FROM om_medical_bulletin_recipients r JOIN om_medical_consultants d ON d.id=r.doctor_id
      WHERE r.bulletin_id=b.id),'[]'::json) ELSE '[]'::json END) AS recipients,
    (CASE WHEN $1::boolean THEN NULL ELSE (SELECT r.read_at FROM om_medical_bulletin_recipients r
      WHERE r.bulletin_id=b.id AND r.doctor_id=$2::uuid) END) AS "readAt"
    FROM om_medical_bulletins b JOIN om_products p ON p.id=b.product_id
    LEFT JOIN om_product_variants v ON v.id=b.variant_id
    WHERE ($1::boolean OR (b.archived_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>=CURRENT_DATE)
      AND EXISTS(SELECT 1 FROM om_medical_bulletin_recipients r WHERE r.bulletin_id=b.id AND r.doctor_id=$2::uuid)))
    ORDER BY b.created_at DESC LIMIT 200`,[admin,admin?null:req.user.doctor_id]);
   res.json({bulletins:rows,limited:rows.length===200})
  }catch(e){next(e)}
 });
 // Count only active, unexpired messages not acknowledged by this doctor.
 app.get('/api/medical/bulletins/unread-count',authenticate,onlyViewer,async(req,res,next)=>{
  if(req.user.role==='admin')return res.json({unread:0,urgent:0});
  if(!req.user.doctor_id||!uuid.test(req.user.doctor_id))return fail(res,'DOCTOR_NOT_ASSIGNED',403);
  try{const {rows}=await pool.query(`SELECT count(*)::integer AS unread,
    count(*) FILTER(WHERE b.priority='urgent')::integer AS urgent
    FROM om_medical_bulletin_recipients r
    JOIN om_medical_bulletins b ON b.id=r.bulletin_id
    WHERE r.doctor_id=$1 AND r.read_at IS NULL AND b.archived_at IS NULL
    AND (b.expires_at IS NULL OR b.expires_at>=CURRENT_DATE)`,[req.user.doctor_id]);
    res.json(rows[0]);
  }catch(e){next(e)}
 });
 // Opening a bulletin screen does not mark anything as read.
 app.post('/api/medical/bulletins/:id/read',authenticate,onlyViewer,async(req,res,next)=>{
  if(req.user.role!=='doctor')return fail(res,'FORBIDDEN',403);
  if(!req.user.doctor_id||!uuid.test(req.user.doctor_id))return fail(res,'DOCTOR_NOT_ASSIGNED',403);
  if(!uuid.test(req.params.id))return fail(res,'INVALID_ID');
  const client=await pool.connect();try{await client.query('BEGIN');
   const r=await client.query(`UPDATE om_medical_bulletin_recipients r SET read_at=COALESCE(r.read_at,now())
     FROM om_medical_bulletins b WHERE r.bulletin_id=b.id AND r.bulletin_id=$1
     AND r.doctor_id=$2 AND b.archived_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>=CURRENT_DATE)
     RETURNING r.read_at`,[req.params.id,req.user.doctor_id]);
   if(!r.rowCount){await client.query('ROLLBACK');return fail(res,'BULLETIN_NOT_ACTIVE',404)}
   await client.query('COMMIT');res.json({ok:true,readAt:r.rows[0].read_at});
  }catch(e){await client.query('ROLLBACK');next(e)}finally{client.release()}
 });
 app.post('/api/medical/bulletins',authenticate,onlyAdmin,async(req,res,next)=>{
  const {productId,variantId=null,reason,priority,expiresAt=null,doctorIds}=req.body||{};
  const title=text(req.body?.title,160),message=text(req.body?.message,2000);
  if(!uuid.test(productId)||(variantId!==null&&!uuid.test(variantId))||title.length<3||message.length<5||
     !['availability','new_product','low_stock','other'].includes(reason)||
     !['normal','important','urgent'].includes(priority)||
     (expiresAt!==null&&(!dateValid(expiresAt)||expiresAt<new Date().toISOString().slice(0,10)))||
     !Array.isArray(doctorIds)||doctorIds.length<1||doctorIds.length>100||
     doctorIds.some(id=>typeof id!=='string'||!uuid.test(id))||new Set(doctorIds).size!==doctorIds.length)return fail(res,'INVALID_BULLETIN');
  const client=await pool.connect();try{await client.query('BEGIN');
   const {rows:pr}=await client.query('SELECT id FROM om_products WHERE id=$1 AND is_active=true FOR SHARE',[productId]);
   if(!pr.length){await client.query('ROLLBACK');return fail(res,'INVALID_PRODUCT')}
   if(variantId){const vr=await client.query('SELECT id FROM om_product_variants WHERE id=$1 AND product_id=$2 AND is_active=true FOR SHARE',[variantId,productId]);if(!vr.rowCount){await client.query('ROLLBACK');return fail(res,'INVALID_VARIANT')}}
   const dr=await client.query('SELECT id FROM om_medical_consultants WHERE id=ANY($1::uuid[]) AND is_active=true FOR SHARE',[doctorIds]);
   if(dr.rowCount!==doctorIds.length){await client.query('ROLLBACK');return fail(res,'INVALID_RECIPIENTS')}
   const b=await client.query(`INSERT INTO om_medical_bulletins(product_id,variant_id,title,message,reason,priority,expires_at,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,[productId,variantId,title,message,reason,priority,expiresAt,req.user.id]);
   await client.query('INSERT INTO om_medical_bulletin_recipients(bulletin_id,doctor_id) SELECT $1,unnest($2::uuid[])',[b.rows[0].id,doctorIds]);
   // Queue delivery in the SAME transaction as publication. A Telegram worker
   // forwards the announcement automatically; recipients never need to press
   // «Informări ORTOMED». Only linked, active doctor accounts get a chat message.
   await client.query(`INSERT INTO om_telegram_notifications(doctor_id,kind,source_id)
     SELECT l.doctor_id,'bulletin',$1::uuid FROM om_telegram_doctor_links l
     JOIN om_medical_consultants d ON d.id=l.doctor_id
     JOIN auth_users u ON u.id=l.auth_user_id
     WHERE l.doctor_id=ANY($2::uuid[]) AND d.is_active AND u.is_active
       AND u.role='doctor' AND u.doctor_id=l.doctor_id::text
     ON CONFLICT DO NOTHING`,[b.rows[0].id,doctorIds]);
   await audit(client,req.user.id,'MEDICAL_BULLETIN_CREATED',null,{bulletinId:b.rows[0].id,recipients:doctorIds.length,productId});
   await client.query('COMMIT');res.status(201).json({id:b.rows[0].id});
  }catch(e){await client.query('ROLLBACK');next(e)}finally{client.release()}
 });
 app.post('/api/medical/bulletins/:id/archive',authenticate,onlyAdmin,async(req,res,next)=>{
  if(!uuid.test(req.params.id))return fail(res,'INVALID_ID');
  const client=await pool.connect();try{await client.query('BEGIN');
   const r=await client.query('UPDATE om_medical_bulletins SET archived_at=now(),archived_by=$2 WHERE id=$1 AND archived_at IS NULL RETURNING id',[req.params.id,req.user.id]);
   if(!r.rowCount){await client.query('ROLLBACK');return fail(res,'BULLETIN_NOT_ACTIVE',409)}
   await audit(client,req.user.id,'MEDICAL_BULLETIN_ARCHIVED',null,{bulletinId:req.params.id});await client.query('COMMIT');res.json({ok:true});
  }catch(e){await client.query('ROLLBACK');next(e)}finally{client.release()}
 });
}
