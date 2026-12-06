// ORTOMED 08.59.6. Run ONE instance with `npm run telegram` (long polling).
import 'dotenv/config';
import {pool,audit} from './db.js';
import {hashTelegramCode} from './telegramLink.js';
const token=process.env.TELEGRAM_BOT_TOKEN;
if(!token||!/^[0-9]+:[A-Za-z0-9_-]+$/.test(token))throw Error('Set TELEGRAM_BOT_TOKEN in apps/api/.env');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const money=x=>Number(x||0).toFixed(2)+' MDL';
// Persistent, large reply keyboard (unlike inline buttons, it remains below the chat).
const BUTTONS={week:'📊 Raport săptămânal',month:'📈 Raport lunar',unread:'🔔 Mesaje noi',history:'📂 Istoric mesaje',catalog:'📦 Catalog ORTOMED',home:'🏠 Meniu principal'};
const menu={keyboard:[[BUTTONS.week,BUTTONS.month],[BUTTONS.unread,BUTTONS.history],[BUTTONS.catalog],[BUTTONS.home]],resize_keyboard:true,one_time_keyboard:false,is_persistent:true};
const readButton=id=>({inline_keyboard:[[{text:'✅ Am citit',callback_data:'read:'+id}]]});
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
async function bulletins(link,chatId,history=false){
 // Active, unread messages are shown by default; read messages belong in history.
 const {rows}=await pool.query(`SELECT b.id,b.title,b.message,b.priority,p.sku,p.name AS product_name,r.read_at
 FROM om_medical_bulletin_recipients r JOIN om_medical_bulletins b ON b.id=r.bulletin_id
 JOIN om_products p ON p.id=b.product_id WHERE r.doctor_id=$1
 AND ${history?'r.read_at IS NOT NULL':'r.read_at IS NULL AND b.archived_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>=CURRENT_DATE)'}
 ORDER BY ${history?'r.read_at':'b.created_at'} DESC LIMIT 10`,[link.doctor_id]);
 if(!rows.length)return send(chatId,history?'📂 Nu aveți mesaje citite în istoric.':'✅ Nu aveți informări necitite.',{reply_markup:menu});
 await send(chatId,history?'📂 Ultimele mesaje citite:':'🔔 Mesaje noi:',{reply_markup:menu});
 for(const b of rows){
  const body=`${b.priority==='urgent'?'🚨 INFORMARE URGENTĂ':'🔔 INFORMARE ORTOMED'}\n\n${b.title}\n📦 ${b.sku} — ${b.product_name}\n\n${b.message.slice(0,1000)}\n\n${history?'✅ Citit':'⏳ Necitit'}`;
  await send(chatId,body,history?{}:{reply_markup:readButton(b.id)});
 }
}
// Catalog uses the live PostgreSQL registry. Only active products are exposed to linked doctors.
// Categories are taken from the catalog itself; no manually maintained category list.
const CATALOG_PAGE_SIZE=3;
const CATEGORY_PAGE_SIZE=8;
const catalogCategoryName=c=>c||'Alte produse';
const categoryKeyboard=(rows,page)=>{
 const totalPages=Math.max(1,Math.ceil(rows.length/CATEGORY_PAGE_SIZE));
 const current=Math.max(0,Math.min(page,totalPages-1));
 const slice=rows.slice(current*CATEGORY_PAGE_SIZE,(current+1)*CATEGORY_PAGE_SIZE);
 const keys=slice.map(c=>[{text:`📂 ${catalogCategoryName(c.category)} (${c.total})`,callback_data:`cat:${c.key}:0`}]);
 const nav=[];
 if(current>0)nav.push({text:'◀ Înapoi',callback_data:`cats:${current-1}`});
 if(current<totalPages-1)nav.push({text:'Înainte ▶',callback_data:`cats:${current+1}`});
 if(nav.length)keys.push(nav);
 keys.push([{text:'🏠 Meniu principal',callback_data:'cat:home'}]);
 return {inline_keyboard:keys};
};
async function showCatalogCategories(chatId,page=0){
 const {rows}=await pool.query(`SELECT md5(btrim(category)) AS key,btrim(category) AS category,count(*)::int AS total
  FROM om_products WHERE is_active=true GROUP BY btrim(category) ORDER BY btrim(category) COLLATE "C"`);
 if(!rows.length)return send(chatId,'📦 Catalogul nu conține încă produse active.',{reply_markup:menu});
 const pages=Math.max(1,Math.ceil(rows.length/CATEGORY_PAGE_SIZE));
 const current=Math.max(0,Math.min(page,pages-1));
 return send(chatId,`📦 Catalog ORTOMED\nSelectați categoria dorită.\nPagina ${current+1} din ${pages}.`,{
  reply_markup:categoryKeyboard(rows,current)
 });
}
async function sendCatalogPhoto(chatId,row,caption){
 // Fetch only linked product photos from the same PostgreSQL database.
 const r=await pool.query('SELECT mime_type,image_data FROM om_product_photos WHERE product_id=$1',[row.id]);
 if(!r.rowCount)return send(chatId,caption);
 const {mime_type,image_data}=r.rows[0];
 if(!['image/jpeg','image/png','image/webp'].includes(mime_type)||!image_data?.length)return send(chatId,caption);
 try{
  const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[mime_type];
  const form=new FormData();form.set('chat_id',String(chatId));
  form.set('photo',new Blob([image_data],{type:mime_type}),`ortomed-${row.sku.replace(/[^a-zA-Z0-9_-]/g,'_')}.${ext}`);
  form.set('caption',caption);
  const response=await fetch('https://api.telegram.org/bot'+token+'/sendPhoto',{method:'POST',body:form});
  const j=await response.json();if(!response.ok||!j.ok)throw Error(String(j.description||response.status));
 }catch(e){
  console.error('Telegram product photo failed:',String(e.message).slice(0,120));
  await send(chatId,caption+'\n📷 Fotografia nu este disponibilă momentan.');
 }
}
async function showCatalogProducts(chatId,key,page=0){
 if(!/^[a-f0-9]{32}$/.test(key))return showCatalogCategories(chatId);
 const found=await pool.query(`SELECT btrim(category) AS category FROM om_products
  WHERE is_active=true AND md5(btrim(category))=$1 LIMIT 1`,[key]);
 if(!found.rows.length)return send(chatId,'Categoria nu mai este disponibilă. Deschideți catalogul din nou.',{
  reply_markup:{inline_keyboard:[[{text:'📂 Categorii',callback_data:'cats:0'}]]}
 });
 const category=found.rows[0].category;
 const count=await pool.query(`SELECT count(*)::int AS n FROM om_products
  WHERE is_active=true AND md5(btrim(category))=$1`,[key]);
 const total=count.rows[0].n;
 const pages=Math.max(1,Math.ceil(total/CATALOG_PAGE_SIZE));
 const current=Math.max(0,Math.min(page,pages-1));
 const {rows}=await pool.query(`SELECT p.id,p.sku,p.name,p.retail_price AS price,
  COALESCE((SELECT string_agg(DISTINCT v.size,', ' ORDER BY v.size) FROM om_product_variants v
            WHERE v.product_id=p.id AND v.is_active=true),'') AS sizes
  FROM om_products p WHERE p.is_active=true AND md5(btrim(p.category))=$1
  ORDER BY p.name,p.sku LIMIT $2 OFFSET $3`,[key,CATALOG_PAGE_SIZE,current*CATALOG_PAGE_SIZE]);
 await send(chatId,`📦 ${catalogCategoryName(category)} — pagina ${current+1} din ${pages}`);
 for(const [i,p] of rows.entries()){
  const caption=`${current*CATALOG_PAGE_SIZE+i+1}. ${p.name}\nSKU: ${p.sku}\nPreț retail: ${money(p.price)}${p.sizes?'\nMărimi: '+p.sizes:''}`;
  await sendCatalogPhoto(chatId,p,caption);
 }
 const buttons=[];
 const navigation=[];
 if(current>0)navigation.push({text:'◀ Înapoi',callback_data:`cat:${key}:${current-1}`});
 if(current<pages-1)navigation.push({text:'Înainte ▶',callback_data:`cat:${key}:${current+1}`});
 if(navigation.length)buttons.push(navigation);
 buttons.push([{text:'📂 Toate categoriile',callback_data:'cats:0'}]);
 return send(chatId,`Pagina ${current+1} din ${pages} · ${total} produse`,{
  reply_markup:{inline_keyboard:buttons}
 });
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
  return send(chatId,'✅ Contul Telegram a fost asociat cu ORTOMED. Alegeți o opțiune din meniul de mai jos.',{reply_markup:menu});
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
  if(action==='bulletins:history')return bulletins(link,chatId,true);
  if(action==='cat:home')return send(chatId,`Bună ziua, ${link.name}! Alegeți o opțiune:`,{reply_markup:menu});
  if(/^cats:\d{1,5}$/.test(action))return showCatalogCategories(chatId,Number(action.slice(5)));
  if(/^cat:[0-9a-f]{32}:\d{1,5}$/.test(action)){const [,key,page]=action.split(':');return showCatalogProducts(chatId,key,Number(page));}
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
 // Replies from persistent keyboard arrive as ordinary text messages.
 const text=msg?.text?.trim()||'';
 if(text===BUTTONS.week||text==='/week')return report(link,chatId,'week');
 if(text===BUTTONS.month||text==='/month')return report(link,chatId,'month');
 if(text===BUTTONS.unread||text==='/messages')return bulletins(link,chatId);
 if(text===BUTTONS.history||text==='/history')return bulletins(link,chatId,true);
 if(text===BUTTONS.catalog||text==='/catalog')return showCatalogCategories(chatId);
 return send(chatId,`Bună ziua, ${link.name}! Alegeți o opțiune folosind butoanele de mai jos.`,{reply_markup:menu});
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
 AND r.read_at IS NULL AND u.is_active AND u.role='doctor' AND u.doctor_id=l.doctor_id::text AND d.is_active ON CONFLICT DO NOTHING`);
}
async function deliver(){
 const {rows}=await pool.query(`SELECT n.id,n.kind,n.source_id,n.doctor_id,l.chat_id FROM om_telegram_notifications n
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
     JOIN om_medical_bulletin_recipients br ON br.bulletin_id=b.id
     WHERE b.id=$1 AND br.doctor_id=$2 AND br.read_at IS NULL AND b.archived_at IS NULL
     AND (b.expires_at IS NULL OR b.expires_at>=CURRENT_DATE)`,[item.source_id,item.doctor_id]);
    if(r.rows[0]){const b=r.rows[0];await send(item.chat_id,`${b.priority==='urgent'?'🚨 INFORMARE URGENTĂ':'🔔 INFORMARE ORTOMED'}\n\n${b.title}\n📦 ${b.sku} — ${b.product_name}\n\n${b.message.slice(0,1500)}\n\n⏳ Așteaptă confirmarea de citire`,{reply_markup:readButton(b.id)})}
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
