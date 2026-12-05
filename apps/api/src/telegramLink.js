// ORTOMED 08.59.1: linking is initiated only from the logged-in doctor's cabinet.
import {randomBytes,createHash} from 'node:crypto';
import {pool,audit} from './db.js';
const hash=(code)=>createHash('sha256').update(code).digest('hex');
const fail=(res,error,status=400)=>res.status(status).json({error});
export function registerTelegramLinkRoutes(app,authenticate){
 const doctor=(req,res,next)=>req.user.role==='doctor'&&req.user.doctor_id?next():fail(res,'FORBIDDEN',403);
 app.get('/api/telegram/link',authenticate,doctor,async(req,res,next)=>{
  try{const {rows}=await pool.query('SELECT linked_at FROM om_telegram_doctor_links WHERE doctor_id=$1 AND auth_user_id=$2',[req.user.doctor_id,req.user.id]);res.json({linked:!!rows[0],linkedAt:rows[0]?.linked_at||null})}catch(e){next(e)}
 });
 app.post('/api/telegram/link-code',authenticate,doctor,async(req,res,next)=>{
  try{
   const active=await pool.query('SELECT 1 FROM om_medical_consultants WHERE id=$1 AND is_active=true',[req.user.doctor_id]);
   if(!active.rowCount)return fail(res,'DOCTOR_NOT_ACTIVE',403);
   const code=randomBytes(18).toString('hex'); // 144-bit, single use; valid 10 minutes
   await pool.query(`INSERT INTO om_telegram_link_codes(auth_user_id,code_hash,expires_at)
    VALUES($1,$2,now()+interval '10 minutes') ON CONFLICT(auth_user_id)
    DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,created_at=now()`,[req.user.id,hash(code)]);
   res.json({code,validMinutes:10});
  }catch(e){next(e)}
 });
 app.post('/api/telegram/unlink',authenticate,doctor,async(req,res,next)=>{
  try{const client=await pool.connect();try{await client.query('BEGIN');await client.query('DELETE FROM om_telegram_doctor_links WHERE auth_user_id=$1',[req.user.id]);await client.query('DELETE FROM om_telegram_link_codes WHERE auth_user_id=$1',[req.user.id]);await audit(client,req.user.id,'TELEGRAM_UNLINK',null,{doctorId:req.user.doctor_id});await client.query('COMMIT');res.json({ok:true})}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}}catch(e){next(e)}
 });
}
export {hash as hashTelegramCode};
