// ORTOMED 08.59.6. Run ONE instance with `npm run telegram` (long polling).
import 'dotenv/config';
import {createHash} from 'node:crypto';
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
  const partnerTaken=await client.query('SELECT 1 FROM om_partner_telegram_links WHERE telegram_user_id=$1',[userId]);
  if(partnerTaken.rowCount){await client.query('ROLLBACK');return false}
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

// Administrator association uses a separate one-time token and the EXISTING bot.
async function activateAdmin(code,userId,chatId){
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const r=await client.query(`SELECT c.auth_user_id FROM om_telegram_admin_codes c
    JOIN auth_users u ON u.id=c.auth_user_id
    WHERE c.code_hash=$1 AND c.expires_at>now() AND u.role='admin' AND u.is_active=true
    FOR UPDATE OF c`,[hashTelegramCode(code)]);
  if(!r.rowCount){await client.query('ROLLBACK');return false}
  const adminId=r.rows[0].auth_user_id;
  // Allow one Telegram account to receive admin orders and doctor messages.
  // Partner and other administrator identities remain isolated.
  const conflicts=await client.query(`SELECT
    EXISTS(SELECT 1 FROM om_partner_telegram_links WHERE telegram_user_id=$1) AS partner,
    EXISTS(SELECT 1 FROM om_telegram_admin_links WHERE telegram_user_id=$1 AND auth_user_id<>$2) AS admin`,[userId,adminId]);
  if(Object.values(conflicts.rows[0]).some(Boolean)){await client.query('ROLLBACK');return false}
  await client.query(`INSERT INTO om_telegram_admin_links(auth_user_id,telegram_user_id,chat_id)
    VALUES($1,$2,$3) ON CONFLICT(auth_user_id) DO UPDATE
    SET telegram_user_id=excluded.telegram_user_id,chat_id=excluded.chat_id,linked_at=now()`,[adminId,userId,chatId]);
  await client.query('DELETE FROM om_telegram_admin_codes WHERE auth_user_id=$1',[adminId]);
  await audit(client,adminId,'ADMIN_TELEGRAM_LINKED',adminId);
  await client.query('COMMIT');return true;
 }catch(e){await client.query('ROLLBACK').catch(()=>{});if(e.code==='23505')return false;throw e}finally{client.release()}
}
async function linkedAdmin(userId,chatId){
 const r=await pool.query(`SELECT l.auth_user_id AS id,u.name FROM om_telegram_admin_links l
   JOIN auth_users u ON u.id=l.auth_user_id WHERE l.telegram_user_id=$1 AND l.chat_id=$2
   AND u.role='admin' AND u.is_active=true`,[userId,chatId]);
 return r.rows[0]||null;
}
const safeText=value=>String(value??'').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,140);
async function deliverAdminOrders(){
 const {rows}=await pool.query(`SELECT n.id,n.order_id,n.auth_user_id,l.chat_id,o.order_number,
    o.customer_name,o.customer_phone,o.delivery_method,o.delivery_city,o.delivery_street,o.delivery_building,
    o.total FROM om_telegram_admin_order_notifications n
    JOIN om_telegram_admin_links l ON l.auth_user_id=n.auth_user_id
    JOIN auth_users u ON u.id=n.auth_user_id
    JOIN om_online_orders o ON o.id=n.order_id
    WHERE n.state='pending' AND n.next_attempt_at<=now() AND u.role='admin' AND u.is_active=true
    ORDER BY n.id LIMIT 20`);
 for(const row of rows){
  try{
   const items=await pool.query(`SELECT i.sku,i.product_name,i.size,i.side,i.quantity,
    COALESCE((SELECT quantity FROM om_inventory WHERE branch_id='central' AND variant_id=i.variant_id),0)::int AS central,
    COALESCE((SELECT SUM(inv.quantity) FROM om_inventory inv JOIN om_branches b ON b.id=inv.branch_id
      WHERE inv.variant_id=i.variant_id AND b.is_active=true),0)::int AS total_available
    FROM om_online_order_items i WHERE i.order_id=$1 ORDER BY i.sku,i.size,i.side`,[row.order_id]);
   const lines=items.rows.map(i=>{
    const needed=Number(i.quantity),central=Number(i.central),overall=Number(i.total_available);
    const icon=central>=needed?'✅':overall>=needed?'🚚':'⚠️';
    return `${icon} ${safeText(i.sku)} · ${safeText(i.size)}/${safeText(i.side)} ×${needed}\n${safeText(i.product_name)}\nCentral: ${central}; total filiale: ${overall}`;
   });
   const address=[row.delivery_city,row.delivery_street,row.delivery_building].filter(Boolean).map(safeText).join(', ');
   const message=[`🛒 ORTOMED · Comandă nouă #${row.order_number}`,
    `Client: ${safeText(row.customer_name)}`,
    `Telefon: ${safeText(row.customer_phone)}`,
    `Livrare: ${safeText(row.delivery_method)}${address?' — '+address:''}`,
    `Total: ${money(row.total)}`,'',...lines,'',
    'ℹ️ Stoc informativ la momentul notificării. Nu este rezervat.',
    'Verificați din nou înainte de confirmare.'].join('\n').slice(0,3900);
   await send(row.chat_id,message,{reply_markup:{inline_keyboard:[[{text:'📋 Deschide Comenzi online',url:'https://ortomed.md/workspace?section=online-orders&order='+row.order_id}]]}});
   await pool.query("UPDATE om_telegram_admin_order_notifications SET state='sent',sent_at=now() WHERE id=$1",[row.id]);
  }catch(e){console.error('Admin order Telegram delivery:',String(e.message).slice(0,180));
   await pool.query(`UPDATE om_telegram_admin_order_notifications SET attempts=attempts+1,
     next_attempt_at=now()+make_interval(secs=>LEAST(3600,30*power(2,LEAST(attempts,6)))::int) WHERE id=$1`,[row.id]);
  }
 }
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
 const {rows}=await pool.query(`SELECT md5(btrim(p.category)) AS key,
  btrim(p.category) AS category,count(*)::int AS total
  FROM om_products p
  WHERE p.is_active=true AND p.retail_price>0
  AND EXISTS (
   SELECT 1 FROM om_product_variants v
   JOIN om_inventory i ON i.variant_id=v.id
   WHERE v.product_id=p.id AND v.is_active=true
   AND i.branch_id='central' AND i.quantity>0
  )
  GROUP BY btrim(p.category)
  ORDER BY btrim(p.category) COLLATE "C"`);
 if(!rows.length)return send(chatId,'�� Momentan nu sunt produse disponibile în stoc.',{reply_markup:menu});
 const pages=Math.max(1,Math.ceil(rows.length/CATEGORY_PAGE_SIZE));
 const current=Math.max(0,Math.min(page,pages-1));
 return send(chatId,`�� Catalog ORTOMED\nSelectați categoria dorită.\nPagina ${current+1} din ${pages}.`,{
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
 const available=`p.is_active=true AND p.retail_price>0
  AND EXISTS (
   SELECT 1 FROM om_product_variants av
   JOIN om_inventory ai ON ai.variant_id=av.id
   WHERE av.product_id=p.id AND av.is_active=true
   AND ai.branch_id='central' AND ai.quantity>0
  )`;
 const found=await pool.query(`SELECT btrim(p.category) AS category
  FROM om_products p
  WHERE ${available} AND md5(btrim(p.category))=$1 LIMIT 1`,[key]);
 if(!found.rows.length)return send(chatId,'Categoria nu mai are produse disponibile în stoc. Deschideți catalogul din nou.',{
  reply_markup:{inline_keyboard:[[{text:'�� Categorii',callback_data:'cats:0'}]]}
 });
 const category=found.rows[0].category;
 const count=await pool.query(`SELECT count(*)::int AS n
  FROM om_products p
  WHERE ${available} AND md5(btrim(p.category))=$1`,[key]);
 const total=count.rows[0].n;
 const pages=Math.max(1,Math.ceil(total/CATALOG_PAGE_SIZE));
 const current=Math.max(0,Math.min(page,pages-1));
 const {rows}=await pool.query(`SELECT p.id,p.sku,p.name,p.retail_price AS price,
  COALESCE((
   SELECT string_agg(s.label,', ' ORDER BY s.label)
   FROM (
    SELECT DISTINCT v.size ||
     CASE WHEN v.side='Universal' THEN '' ELSE ' / ' || v.side END AS label
    FROM om_product_variants v
    JOIN om_inventory i ON i.variant_id=v.id
    WHERE v.product_id=p.id AND v.is_active=true
     AND i.branch_id='central' AND i.quantity>0
   ) s
  ),'') AS sizes
  FROM om_products p
  WHERE ${available} AND md5(btrim(p.category))=$1
  ORDER BY p.name,p.sku LIMIT $2 OFFSET $3`,
  [key,CATALOG_PAGE_SIZE,current*CATALOG_PAGE_SIZE]);
 await send(chatId,`�� ${catalogCategoryName(category)} — pagina ${current+1} din ${pages}`);
 for(const [i,p] of rows.entries()){
  const caption=`${current*CATALOG_PAGE_SIZE+i+1}. ${p.name}\nSKU: ${p.sku}\nPreț retail: ${money(p.price)}${p.sizes?'\nMărimi disponibile: '+p.sizes:''}`;
  await sendCatalogPhoto(chatId,p,caption);
 }
 const buttons=[];
 const navigation=[];
 if(current>0)navigation.push({text:'◀ Înapoi',callback_data:`cat:${key}:${current-1}`});
 if(current<pages-1)navigation.push({text:'Înainte ▶',callback_data:`cat:${key}:${current+1}`});
 if(navigation.length)buttons.push(navigation);
 buttons.push([{text:'�� Toate categoriile',callback_data:'cats:0'}]);
 return send(chatId,`Pagina ${current+1} din ${pages} · ${total} produse`,{
  reply_markup:{inline_keyboard:buttons}
 });
}

// Independent partner Telegram association: never reuse doctor credentials.
const partnerHash=t=>createHash('sha256').update(t).digest('hex');
async function activatePartner(code,userId,chatId){
 const client=await pool.connect();try{
  await client.query('BEGIN');
  const r=await client.query(`SELECT c.partner_id FROM om_partner_telegram_codes c
   JOIN om_marketing_partners p ON p.id=c.partner_id WHERE c.code_hash=$1 AND c.expires_at>now()
   AND p.is_active=true FOR UPDATE OF c`,[partnerHash(code)]);
  if(!r.rowCount){await client.query('ROLLBACK');return false}
  const pid=r.rows[0].partner_id;
  const doctor=await client.query('SELECT 1 FROM om_telegram_doctor_links WHERE telegram_user_id=$1',[userId]);
  if(doctor.rowCount){await client.query('ROLLBACK');return false}
  const adminTaken=await client.query('SELECT 1 FROM om_telegram_admin_links WHERE telegram_user_id=$1',[userId]);
  if(adminTaken.rowCount){await client.query('ROLLBACK');return false}
  const existing=await client.query('SELECT partner_id FROM om_partner_telegram_links WHERE telegram_user_id=$1 AND partner_id<>$2',[userId,pid]);
  if(existing.rowCount){await client.query('ROLLBACK');return false}
  await client.query(`INSERT INTO om_partner_telegram_links(partner_id,telegram_user_id,chat_id)
   VALUES($1,$2,$3) ON CONFLICT(partner_id) DO UPDATE SET telegram_user_id=excluded.telegram_user_id,
   chat_id=excluded.chat_id,linked_at=now()`,[pid,userId,chatId]);
  await client.query('DELETE FROM om_partner_telegram_codes WHERE partner_id=$1',[pid]);
  await client.query('COMMIT');return true;
 }catch(e){await client.query('ROLLBACK');if(e.code==='23505')return false;throw e}finally{client.release()}
}
async function linkedPartner(userId,chatId){
 const r=await pool.query(`SELECT l.partner_id,p.name FROM om_partner_telegram_links l
 JOIN om_marketing_partners p ON p.id=l.partner_id WHERE l.telegram_user_id=$1 AND l.chat_id=$2 AND p.is_active=true`,[userId,chatId]);
 return r.rows[0]||null;
}
const PARTNER_BUTTONS={week:'📊 Raport săptămânal',month:'📈 Raport lunar',messages:'🔔 Mesaje noi',history:'📂 Istoric mesaje',catalog:'📦 Catalog ORTOMED',link:'🔗 Link referral',home:'🏠 Meniu principal'};
const partnerMenu={keyboard:[[PARTNER_BUTTONS.week,PARTNER_BUTTONS.month],[PARTNER_BUTTONS.messages,PARTNER_BUTTONS.history],[PARTNER_BUTTONS.catalog,PARTNER_BUTTONS.link],[PARTNER_BUTTONS.home]],resize_keyboard:true,is_persistent:true};
// 08.61.9: report intervals use Europe/Chisinau calendar week/month.
// Referral visits are counted by UTC day in 08.61.8; figures near midnight can differ.
async function partnerReferralStats(partnerId,period){
 const range=period==='week'?'week':'month';
 const {rows:[r]}=await pool.query(`WITH dates AS (
  SELECT date_trunc($2, now() AT TIME ZONE 'Europe/Chisinau')::date AS start_day,
  (date_trunc($2, now() AT TIME ZONE 'Europe/Chisinau') AT TIME ZONE 'Europe/Chisinau') AS start_ts
 ), traffic AS (
  SELECT COALESCE(SUM(v.visits),0)::bigint AS visits
  FROM om_partner_referral_daily v CROSS JOIN dates d
  WHERE v.partner_id=$1 AND v.day >= d.start_day
    AND v.day <= (now() AT TIME ZONE 'Europe/Chisinau')::date
 ), online_orders AS (
  SELECT COUNT(*) FILTER(WHERE a.attribution_source='link')::int AS link_orders,
    COUNT(*) FILTER(WHERE a.attribution_source='promo')::int AS promo_orders,
    COUNT(*) FILTER(WHERE o.status='completed')::int AS completed_orders,
    COALESCE(SUM(o.total) FILTER(WHERE o.status='completed'),0)::float8 AS completed_turnover
  FROM om_partner_online_attributions a
  JOIN om_online_orders o ON o.id=a.order_id CROSS JOIN dates d
  WHERE a.partner_id=$1 AND a.created_at>=d.start_ts AND a.created_at<=now()
 ), offline_sales AS (
  SELECT COUNT(*)::int AS sales,
    COALESCE(SUM(v.net_total),0)::float8 AS net_turnover,
    COALESCE(SUM(v.refunded_total),0)::float8 AS returns_total
  FROM om_partner_offline_finance_view v CROSS JOIN dates d
  WHERE v.partner_id=$1 AND v.created_at>=d.start_ts AND v.created_at<=now()
 )
 SELECT traffic.visits::text AS visits,online_orders.*,offline_sales.*
 FROM traffic CROSS JOIN online_orders CROSS JOIN offline_sales`,[partnerId,range]);
 return r;
}
async function partnerReport(link,chatId,period){
 const start=period==='week'?'week':'month';
 const q=await pool.query(`SELECT state,count(*)::int AS n,COALESCE(sum(amount),0)::float8 AS total FROM om_partner_commissions
 WHERE partner_id=$1 AND created_at >= (date_trunc($2,now() AT TIME ZONE 'Europe/Chisinau') AT TIME ZONE 'Europe/Chisinau')
 GROUP BY state`,[link.partner_id,start]);
 const off=await pool.query(`SELECT state,count(*)::int AS n,
 COALESCE(sum(CASE WHEN state='approved' THEN approved_amount WHEN state='paid' THEN paid_amount ELSE commission END),0)::float8 AS total,
 COALESCE(sum(overpaid_amount),0)::float8 AS overpaid
 FROM om_partner_offline_finance_view WHERE partner_id=$1
 AND created_at >= (date_trunc($2,now() AT TIME ZONE 'Europe/Chisinau') AT TIME ZONE 'Europe/Chisinau')
 GROUP BY state`,[link.partner_id,start]);
 const totals={estimated:0,approved:0,paid:0,void:0};let count=0;
 for(const r of q.rows){if(r.state in totals)totals[r.state]+=Number(r.total);count+=r.n}
 let offlineCount=0,offlineEstimated=0,offlineApproved=0,offlinePaid=0,overpaid=0;
 for(const r of off.rows){offlineCount+=r.n;count+=r.n;if(r.state in totals)totals[r.state]+=Number(r.total);
  if(r.state==='estimated')offlineEstimated+=Number(r.total);
  if(r.state==='approved')offlineApproved+=Number(r.total);
  if(r.state==='paid')offlinePaid+=Number(r.total);
  overpaid+=Number(r.overpaid)}
 let traffic='';
 try{
  const r=await partnerReferralStats(link.partner_id,period);
  const visits=Number(r.visits),linkOrders=Number(r.link_orders),promoOrders=Number(r.promo_orders);
  const ratio=visits?((linkOrders/visits)*100).toFixed(1)+'%':'—';
  traffic=`\n\n🔗 Performanță referral\nVizite link: ${visits}\nComenzi prin link: ${linkOrders}\nComenzi prin cod promo: ${promoOrders}\nComenzi online finalizate: ${r.completed_orders}\nVânzări online finalizate: ${money(r.completed_turnover)}\nConversie orientativă (comenzi link / vizite): ${ratio}\n\n🏪 Magazin fizic\nVânzări POS: ${r.sales}\nVânzări POS nete: ${money(r.net_turnover)}\nRetururi POS: ${money(r.returns_total)}`;
 }catch(e){console.error('Partner traffic report unavailable:',String(e.message).slice(0,160));traffic='\n\n⚠️ Statistica referral nu este disponibilă momentan.'}
 return send(chatId,`📊 ORTOMED Partners — ${period==='week'?'săptămâna':'luna'} curentă\nComenzi și vânzări cu comision: ${count}\nCalculat: ${money(totals.estimated)}\nAprobat: ${money(totals.approved)}\nPlătit: ${money(totals.paid)}\nAnulat: ${money(totals.void)}\n\nDin magazine: ${offlineCount} vânzări\nCalculat POS: ${money(offlineEstimated)}\nAprobat POS: ${money(offlineApproved)}\nPlătit POS: ${money(offlinePaid)}\nAjustare după retur: ${money(overpaid)}${traffic}\n\nPerioada se referă la data vânzării/comenzii, nu data transferului. Vizitele sunt numărate pe zile UTC, nu vizitatori unici. Rata este orientativă. Nu toate comenzile finalizate sunt automat achitate.`,{reply_markup:partnerMenu});
}
async function partnerMessages(link,chatId,history=false){
 const q=await pool.query(`SELECT b.id,b.title,b.message,r.read_at FROM om_partner_bulletin_recipients r
 JOIN om_partner_bulletins b ON b.id=r.bulletin_id WHERE r.partner_id=$1 AND ${history?'r.read_at IS NOT NULL':'r.read_at IS NULL'}
 ORDER BY b.created_at DESC LIMIT 10`,[link.partner_id]);
 if(!q.rows.length)return send(chatId,history?'Nu există mesaje citite.':'✅ Nu aveți mesaje noi.',{reply_markup:partnerMenu});
 for(const b of q.rows){await send(chatId,`🔔 ${b.title}\n\n${b.message.slice(0,1500)}`,b.read_at?{reply_markup:partnerMenu}:{reply_markup:{inline_keyboard:[[{text:'✅ Am citit',callback_data:'pread:'+b.id}]]}})}
}
async function handlePartner(link,chatId,cb,msg){
 const action=cb?.data||'',t=msg?.text?.trim()||'';
 if(cb){await call('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
  if(/^pread:[0-9a-f-]{36}$/.test(action)){
   await pool.query('UPDATE om_partner_bulletin_recipients SET read_at=COALESCE(read_at,now()) WHERE partner_id=$1 AND bulletin_id=$2',[link.partner_id,action.slice(6)]);
   if(cb.message?.message_id)await call('editMessageReplyMarkup',{chat_id:chatId,message_id:cb.message.message_id,reply_markup:{inline_keyboard:[]}}).catch(()=>{});
   return;
  }
  if(action==='report:week')return partnerReport(link,chatId,'week');
  if(action==='report:month')return partnerReport(link,chatId,'month');
  if(action==='bulletins:list')return partnerMessages(link,chatId);
  if(action==='bulletins:history')return partnerMessages(link,chatId,true);
  if(action==='cat:home')return send(chatId,`Bună ziua, ${link.name}!`,{reply_markup:partnerMenu});
  if(/^cats:\d{1,5}$/.test(action))return showCatalogCategories(chatId,Number(action.slice(5)));
  if(/^cat:[0-9a-f]{32}:\d{1,5}$/.test(action)){const [,k,page]=action.split(':');return showCatalogProducts(chatId,k,Number(page))}
 }
 if(t===PARTNER_BUTTONS.week||t==='/week')return partnerReport(link,chatId,'week');
 if(t===PARTNER_BUTTONS.month||t==='/month')return partnerReport(link,chatId,'month');
 if(t===PARTNER_BUTTONS.messages||t==='/messages')return partnerMessages(link,chatId);
 if(t===PARTNER_BUTTONS.history||t==='/history')return partnerMessages(link,chatId,true);
 if(t===PARTNER_BUTTONS.catalog||t==='/catalog')return showCatalogCategories(chatId);
 if(t===PARTNER_BUTTONS.link||t==='/link'){
  const r=await pool.query('SELECT referral_slug,promo_code FROM om_marketing_partners WHERE id=$1',[link.partner_id]);
  if(!r.rowCount)return;
  return send(chatId,`🔗 https://ortomed.md/?ref=${r.rows[0].referral_slug}\nCod promo: ${r.rows[0].promo_code}`,{reply_markup:partnerMenu});
 }
 return send(chatId,`Bună ziua, ${link.name}! Alegeți o opțiune:`,{reply_markup:partnerMenu});
}
async function deliverPartnerMessages(){
 const r=await pool.query(`SELECT b.id,b.title,b.message,l.chat_id,r.partner_id FROM om_partner_bulletin_recipients r
 JOIN om_partner_bulletins b ON b.id=r.bulletin_id
 JOIN om_partner_telegram_links l ON l.partner_id=r.partner_id
 JOIN om_marketing_partners p ON p.id=r.partner_id
 WHERE r.sent_at IS NULL AND p.is_active=true ORDER BY b.created_at LIMIT 20`);
 for(const b of r.rows){try{
  await send(b.chat_id,`🔔 ${b.title}\n\n${b.message.slice(0,1500)}`,{reply_markup:{inline_keyboard:[[{text:'✅ Am citit',callback_data:'pread:'+b.id}]]}});
  await pool.query('UPDATE om_partner_bulletin_recipients SET sent_at=now() WHERE bulletin_id=$1 AND partner_id=$2',[b.id,b.partner_id]);
 }catch(e){console.error('Partner Telegram delivery:',String(e.message).slice(0,120))}}
}
async function handle(update){
 const cb=update.callback_query,msg=update.message;
 if(!cb&&!msg)return;
 const chat=cb?.message?.chat||msg?.chat,user=cb?.from||msg?.from;
 if(chat?.type!=='private'||!user?.id)return;
 const chatId=chat.id, userId=user.id;
 if(msg?.text?.startsWith('/start adm_')){
  const code=msg.text.split(/\s+/)[1]?.slice(4)||'';
  if(!/^[a-f0-9]{36}$/.test(code)||!await activateAdmin(code,userId,chatId))return send(chatId,'Codul administratorului este invalid sau expirat. Generați altul în ORTOMED.');
  return send(chatId,'✅ Notificările administrative ORTOMED au fost activate. Noile comenzi online vor sosi aici.');
 }
 const adminLink=await linkedAdmin(userId,chatId);
 // Explicit admin command works without taking over the doctor's menu.
 if(msg?.text?.trim()==='/admin' && adminLink){
  return send(chatId,`Bună ziua, ${safeText(adminLink.name)}! Notificările de comenzi online sunt active. Gestionați comenzile în https://ortomed.md/workspace`);
 }
 if(msg?.text?.startsWith('/start bp_')){
  const value=msg.text.split(/\s+/)[1]?.slice(3)||'';
  if(!/^[a-f0-9]{36}$/.test(value)||!await activatePartner(value,userId,chatId))return send(chatId,'Codul partenerului este invalid sau expirat. Generați altul din cabinet.');
  return send(chatId,'✅ Cabinetul bloggerului a fost conectat.',{reply_markup:partnerMenu});
 }
 const blogger=await linkedPartner(userId,chatId);
 if(blogger)return handlePartner(blogger,chatId,cb,msg);

 if(msg?.text?.startsWith('/start ')){
  const code=msg.text.split(/\s+/)[1]||'';
  if(!/^[a-f0-9]{36}$/.test(code)||!await activate(code,userId,chatId))return send(chatId,'Cod invalid sau expirat. Generați unul nou în cabinetul ORTOMED.');
  return send(chatId,'✅ Contul Telegram a fost asociat cu ORTOMED. Alegeți o opțiune din meniul de mai jos.',{reply_markup:menu});
 }
 const link=await linked(userId,chatId);
 // A doctor+admin keeps the original doctor menu; admin order notices arrive independently.
 if(!link){
  if(adminLink){
   if(cb)await call('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
   return send(chatId,`Bună ziua, ${safeText(adminLink.name)}! Notificările de comenzi online sunt active. Gestionați comenzile în https://ortomed.md/workspace`);
  }
  return send(chatId,'Acces restricționat. Autentificați-vă în cabinetul medicului ORTOMED și generați codul de asociere.');
 }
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
    if(Date.now()>=nextDelivery){await queueEvents();await deliver();await deliverPartnerMessages();await deliverAdminOrders();nextDelivery=Date.now()+2500}
   }catch(e){console.error('Telegram polling error:',String(e.message).slice(0,180));await delay(5000)}
  }
 }finally{await lock.query('SELECT pg_advisory_unlock(859101)').catch(()=>{});lock.release();await pool.end()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
