// ORTOMED 08.59.1. Run ONE instance with `npm run telegram` (long polling).
import 'dotenv/config';
import {pool,audit} from './db.js';
import {hashTelegramCode} from './telegramLink.js';
const token=process.env.TELEGRAM_BOT_TOKEN;
if(!token||!/^[0-9]+:[A-Za-z0-9_-]+$/.test(token))throw Error('Set TELEGRAM_BOT_TOKEN in apps/api/.env');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const money=x=>Number(x||0).toFixed(2)+' MDL';
const menu={inline_keyboard:[[{text:'📊 Raport săptămânal',callback_data:'report:week'},{text:'📊 Raport lunar',callback_data:'report:month'}],[{text:'🔔 Informări ORTOMED',callback_data:'bulletins:list'}]]};
async function call(method,data={},signal){
 const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal});
 const j=await r.json();if(!r.ok||!j.ok)throw Error('Telegram '+method+': '+String(j.description||r.status).slice(0,180));return j.result;
}
const send=(id,text,extra={})=>call('sendMessage',{chat_id:id,text,disable_web_page_preview:true,...extra});
async function linked(userId,chatId){
 const {rows}=await pool.query(`SELECT l.doctor_id,l.chat_id,d.name
 FROM om_telegram_doctor_links l JOIN om_medical_consultants d ON d.id=l.doctor_id
 JOIN auth_users u ON u.id=l.auth_user_id
 WHERE l.telegram_user_id=$1 AND l.chat_id=$2 AND u.is_active=true AND u.role='doctor' AND u.doctor_id=l.doctor_id::text AND d.is_active=true`,[userId,chatId]);
 return rows[0]||null;
}
async function activate(code,userId,chatId){
 const client=await pool.connect();try{await client.query('BEGIN');
  const r=await client.query(`SELECT c.auth_user_id,u.doctor_id,u.name FROM om_telegram_link_codes c
   JOIN auth_users u ON u.id=c.auth_user_id JOIN om_medical_consultants d ON d.id::text=u.doctor_id
   WHERE c.code_hash=$1 AND c.expires_at>now() AND u.is_active=true AND u.role='doctor' AND d.is_active=true FOR UPDATE OF c`,[hashTelegramCode(code)]);
  if(!r.rowCount){await client.query('ROLLBACK');return false}
  const u=r.rows[0];
  // A Telegram account can be bound only to one doctor, and vice versa.
  const taken=await client.query('SELECT doctor_id FROM om_telegram_doctor_links WHERE telegram_user_id=$1 AND doctor_id<>$2',[userId,u.doctor_id]);
  if(taken.rowCount){await client.query('ROLLBACK');return false}
  await client.query(`INSERT INTO om_telegram_doctor_links(doctor_id,auth_user_id,chat_id,telegram_user_id)
    VALUES($1,$2,$3,$4) ON CONFLICT(doctor_id) DO UPDATE
    SET auth_user_id=excluded.auth_user_id,chat_id=excluded.chat_id,telegram_user_id=excluded.telegram_user_id,linked_at=now()`,[u.doctor_id,u.auth_user_id,chatId,userId]);
  await client.query('DELETE FROM om_telegram_link_codes WHERE auth_user_id=$1',[u.auth_user_id]);
  // Messages before binding remain in the site; bot only delivers future events.
  await audit(client,u.auth_user_id,'TELEGRAM_LINKED',null,{doctorId:u.doctor_id});
  await client.query('COMMIT');return true;
 }catch(e){await client.query('ROLLBACK');if(e.code==='23505')return false;throw e}finally{client.release()}
}
async function report(link,chatId,period){
 // Europe/Chisinau calendar boundaries are computed by PostgreSQL; intervals are half-open.
 const bounds=period==='week'?`(date_trunc('week',now() AT TIME ZONE 'Europe/Chisinau') AT TIME ZONE 'Europe/Chisinau')`:`(date_trunc('month',now() AT TIME ZONE 'Europe/Chisinau') AT TIME ZONE 'Europe/Chisinau')`;
 const {rows}=await pool.query(`SELECT count(*)::int AS count,COALESCE(sum(s.total),0) AS gross,
 COALESCE(sum((SELECT COALESCE(sum(ri.subtotal),0) FROM om_returns r JOIN om_return_items ri ON ri.return_id=r.id WHERE r.sale_id=s.id)),0) AS returns,
 COALESCE(sum(round((s.total-(SELECT COALESCE(sum(ri.subtotal),0) FROM om_returns r JOIN om_return_items ri ON ri.return_id=r.id WHERE r.sale_id=s.id))*s.doctor_percent/100,2)),0) AS salary
 FROM om_sales s WHERE s.doctor_id=$1 AND s.created_at >= ${bounds} AND s.created_at<now()+interval '1 second'`,[link.doctor_id]);
 const r=rows[0],net=Number(r.gross)-Number(r.returns);
 await send(chatId,`📊 Raport ORTOMED — ${period==='week'?'săptămâna curentă':'luna curentă'}\nVânzări: ${r.count}\nValoare vânzări: ${money(r.gross)}\nRetururi: ${money(r.returns)}\nNet: ${money(net)}\nEstimare salariu variabil: ${money(r.salary)}\n\nEstimare informativă, nu stat de plată.`,{reply_markup:menu});
}
async function bulletins(link,chatId){
 const {rows}=await pool.query(`SELECT b.id,b.title,b.message,b.priority,p.sku,p.name AS product_name,r.read_at
 FROM om_medical_bulletin_recipients r JOIN om_medical_bulletins b ON b.id=r.bulletin_id
 JOIN om_products p ON p.id=b.product_id WHERE r.doctor_id=$1 AND b.archived_at IS NULL AND
 (b.expires_at IS NULL OR b.expires_at>=CURRENT_DATE) ORDER BY b.created_at DESC LIMIT 10`,[link.doctor_id]);
 if(!rows.length)return send(chatId,'Nu aveți informări active.',{reply_markup:menu});
 for(const b of rows){const body=`${b.priority==='urgent'?'🚨 INFORMARE URGENTĂ':'🔔 INFORMARE ORTOMED'}\n\n${b.title}\n📦 ${b.sku} — ${b.product_name}\n\n${b.message.slice(0,1000)}\n\n${b.read_at?'✅ Citit':'⏳ Necitit'}`;
  await send(chatId,body,b.read_at?{}:{reply_markup:{inline_keyboard:[[{text:'✅ Am citit',callback_data:'read:'+b.id}]]}});
 }
}
async function handle(update){
 const cb=update.callback_query,msg=update.message;
 if(!cb&&!msg)return;
 const chat=cb?.message?.chat||msg?.chat,user=cb?.from||msg?.from;
 if(chat?.type!=='private'||!user?.id)return;
 const chatId=chat.id, userId=user.id;
 if(msg?.text?.startsWith('/start ')){
  const code=msg.text.split(/\s+/)[1]||'';
  if(!/^[a-f0-9]{36}$/.test(code)||!await activate(code,userId,chatId))return send(chatId,'Cod invalid sau expirat. Generați unul nou în cabinetul ORTOMED.');
  return send(chatId,'✅ Contul Telegram a fost asociat cu ORTOMED. Acum primiți notificări despre vânzări și informări.',{reply_markup:menu});
 }
 const link=await linked(userId,chatId);
 if(!link)return send(chatId,'Acces restricționat. Autentificați-vă în cabinetul medicului ORTOMED și generați codul de asociere.');
 if(cb){
  const action=cb.data||'';
  // Callback acknowledgements are Telegram popups, not new chat messages.
  // Read callbacks are handled below so repeated presses are idempotent.
  if(!action.startsWith('read:'))await call('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
  if(action==='report:week')return report(link,chatId,'week');
  if(action==='report:month')return report(link,chatId,'month');
  if(action==='bulletins:list')return bulletins(link,chatId);
  if(/^read:[0-9a-f-]{36}$/.test(action)){
   const id=action.slice(5);
   const r=await pool.query(`UPDATE om_medical_bulletin_recipients r SET read_at=now()
    FROM om_medical_bulletins b WHERE r.bulletin_id=b.id AND r.bulletin_id=$1 AND r.doctor_id=$2
    AND r.read_at IS NULL AND b.archived_at IS NULL
    AND (b.expires_at IS NULL OR b.expires_at>=CURRENT_DATE) RETURNING r.read_at`,[id,link.doctor_id]);
   // Change the original Telegram message so its button cannot be pressed again.
   // Old copies still containing a button are safe: the UPDATE above changes zero rows.
   if(cb.message?.message_id){
    await call('editMessageReplyMarkup',{chat_id:chatId,message_id:cb.message.message_id,reply_markup:{inline_keyboard:[]}}).catch(e=>console.error('Telegram remove read button:',e.message));
   }
   await call('answerCallbackQuery',{callback_query_id:cb.id,
    text:r.rowCount?'✅ Marcat ca citit.':'Deja citit sau informarea nu mai este activă.',
    show_alert:false}).catch(()=>{});
   return;
  }
 }
 return send(chatId,`Bună ziua, ${link.name}! Alegeți o funcție:`,{reply_markup:menu});
}
// Pull only committed business events after the doctor linked this bot.
async function queueEvents(){
 await pool.query(`INSERT INTO om_telegram_notifications(doctor_id,kind,source_id)
 SELECT l.doctor_id,'sale',s.id FROM om_telegram_doctor_links l JOIN om_sales s ON s.doctor_id=l.doctor_id
 JOIN auth_users u ON u.id=l.auth_user_id JOIN om_medical_consultants d ON d.id=l.doctor_id
 WHERE s.created_at>=l.linked_at AND u.is_active AND u.role='doctor' AND u.doctor_id=l.doctor_id::text AND d.is_active
 ON CONFLICT DO NOTHING`);
 await pool.query(`INSERT INTO om_telegram_notifications(doctor_id,kind,source_id)
 SELECT l.doctor_id,'bulletin',b.id FROM om_telegram_doctor_links l
 JOIN om_medical_bulletin_recipients r ON r.doctor_id=l.doctor_id JOIN om_medical_bulletins b ON b.id=r.bulletin_id
 JOIN auth_users u ON u.id=l.auth_user_id JOIN om_medical_consultants d ON d.id=l.doctor_id
 WHERE b.created_at>=l.linked_at AND b.archived_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>=CURRENT_DATE)
 AND u.is_active AND u.role='doctor' AND u.doctor_id=l.doctor_id::text AND d.is_active ON CONFLICT DO NOTHING`);
}
async function deliver(){
 const {rows}=await pool.query(`SELECT n.id,n.kind,n.source_id,l.chat_id FROM om_telegram_notifications n
 JOIN om_telegram_doctor_links l ON l.doctor_id=n.doctor_id
 JOIN auth_users u ON u.id=l.auth_user_id JOIN om_medical_consultants d ON d.id=l.doctor_id
 WHERE n.state='pending' AND n.next_attempt_at<=now() AND u.is_active AND u.role='doctor'
 AND u.doctor_id=l.doctor_id::text AND d.is_active ORDER BY n.id LIMIT 20`);
 for(const item of rows){
  try{
   if(item.kind==='sale'){
    const r=await pool.query(`SELECT s.total,b.name AS branch_name,
      string_agg(si.product_name||' ('||si.size||'/'||si.side||') × '||si.quantity,', ') AS products
      FROM om_sales s JOIN om_branches b ON b.id=s.branch_id JOIN om_sale_items si ON si.sale_id=s.id
      WHERE s.id=$1 GROUP BY s.total,b.name`,[item.source_id]);
    if(r.rows[0])await send(item.chat_id,`✅ Vânzare conform recomandării dvs.\n${r.rows[0].products}\nValoare: ${money(r.rows[0].total)}\nFiliala: ${r.rows[0].branch_name}`,{reply_markup:menu});
   }else{
    const r=await pool.query(`SELECT b.id,b.title,b.message,b.priority,p.sku,p.name AS product_name
     FROM om_medical_bulletins b JOIN om_products p ON p.id=b.product_id
     WHERE b.id=$1 AND b.archived_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>=CURRENT_DATE)`,[item.source_id]);
    if(r.rows[0]){const b=r.rows[0];await send(item.chat_id,`${b.priority==='urgent'?'🚨 INFORMARE URGENTĂ':'🔔 INFORMARE ORTOMED'}\n\n${b.title}\n📦 ${b.sku} — ${b.product_name}\n\n${b.message.slice(0,1500)}\n\n⏳ Așteaptă confirmarea de citire`,{reply_markup:{inline_keyboard:[[{text:'✅ Am citit',callback_data:'read:'+b.id}]]}})}
   }
   await pool.query(`UPDATE om_telegram_notifications SET state='sent',sent_at=now() WHERE id=$1`,[item.id]);
  }catch(e){console.error('Telegram delivery failed:',String(e.message).slice(0,160));await pool.query(`UPDATE om_telegram_notifications SET attempts=attempts+1,
    next_attempt_at=now()+make_interval(secs=>LEAST(3600,30*power(2,LEAST(attempts,6)))::int) WHERE id=$1`,[item.id]);}
 }
}
let running=true;process.on('SIGINT',()=>{running=false});process.on('SIGTERM',()=>{running=false});
async function main(){
 // Use PostgreSQL advisory lock to prevent a second bot worker for the same DB.
 const lock=await pool.connect();const r=await lock.query('SELECT pg_try_advisory_lock(859101) AS locked');
 if(!r.rows[0].locked){lock.release();throw Error('Another ORTOMED Telegram worker is already running');}
 try{
  const bot=await call('getMe');console.log('ORTOMED Telegram bot started: @'+bot.username);
  let last=Number((await lock.query("SELECT last_update_id FROM om_telegram_runtime WHERE name='poller'")).rows[0].last_update_id);
  let nextDelivery=0;
  while(running){
   try{
    const controller=new AbortController();const t=setTimeout(()=>controller.abort(),30000);
    let updates;try{updates=await call('getUpdates',{offset:last+1,timeout:3,limit:50,allowed_updates:['message','callback_query']},controller.signal)}finally{clearTimeout(t)}
    for(const update of updates){
     try{await handle(update)}catch(e){console.error('Telegram update error:',String(e.message).slice(0,180))}
     last=update.update_id;
     await lock.query("UPDATE om_telegram_runtime SET last_update_id=$1 WHERE name='poller'",[last]);
    }
    if(Date.now()>=nextDelivery){await queueEvents();await deliver();nextDelivery=Date.now()+2500}
   }catch(e){console.error('Telegram polling error:',String(e.message).slice(0,180));await delay(5000)}
  }
 }finally{await lock.query('SELECT pg_advisory_unlock(859101)').catch(()=>{});lock.release();await pool.end()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
