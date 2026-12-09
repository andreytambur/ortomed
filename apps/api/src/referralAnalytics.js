// ORTOMED 08.61.8 — first-party, aggregate-only referral traffic statistics.
// Public endpoint does not create cookies or store IP / browser identifiers.
import {pool} from './db.js';
const slugPattern=/^[a-z0-9][a-z0-9-]{2,63}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f-]{27,28}$/i;
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
const reject=(res,error,status=400)=>res.status(status).json({error});
const validDate=v=>typeof v==='string'&&datePattern.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function dateRange(req,res){
 const now=new Date();const to=req.query.to||now.toISOString().slice(0,10);
 const from=req.query.from||new Date(now.getTime()-29*86400000).toISOString().slice(0,10);
 if(!validDate(from)||!validDate(to)||from>to||(Date.parse(to)-Date.parse(from))>365*86400000){reject(res,'INVALID_DATE_RANGE');return null}
 return {from,to};
}
export function registerPublicReferralTrafficRoutes(app){
 app.post('/api/public/referral-visit',async(req,res,next)=>{
  const slug=typeof req.body?.slug==='string'?req.body.slug.trim().toLowerCase():'';
  if(!slugPattern.test(slug)||Object.keys(req.body||{}).some(k=>k!=='slug'))return reject(res,'INVALID_REFERRAL_SLUG');
  // Simple known crawler exclusion. Counts can still include bot or repeat visits.
  if(/bot|crawler|spider|slurp|preview|facebookexternalhit|whatsapp/i.test(req.get('user-agent')||''))return res.sendStatus(204);
  try{
   await pool.query(`INSERT INTO om_partner_referral_daily(partner_id,day,visits)
    SELECT id,(now() AT TIME ZONE 'UTC')::date,1 FROM om_marketing_partners
    WHERE referral_slug=$1 AND is_active=true
    ON CONFLICT (partner_id,day) DO UPDATE SET visits=om_partner_referral_daily.visits+1`,[slug]);
   res.sendStatus(204);
  }catch(e){next(e)}
 });
}
export async function partnerReferralReport(req,res,next,partnerId){
 const range=dateRange(req,res);if(!range)return;
 if(partnerId!==null&&!uuid.test(partnerId))return reject(res,'INVALID_PARTNER_ID');
 try{
  const [traffic,orders]=await Promise.all([
   pool.query(`SELECT day::text AS day,SUM(visits)::int AS visits FROM om_partner_referral_daily
     WHERE ($1::uuid IS NULL OR partner_id=$1::uuid) AND day BETWEEN $2::date AND $3::date
     GROUP BY day ORDER BY day`,[partnerId,range.from,range.to]),
   pool.query(`SELECT (a.created_at AT TIME ZONE 'UTC')::date::text AS day,
     COUNT(*) FILTER (WHERE a.attribution_source='link')::int AS link_orders,
     COUNT(*) FILTER (WHERE a.attribution_source='promo')::int AS promo_orders,
     COALESCE(SUM(o.total) FILTER (WHERE a.attribution_source='link' AND o.status NOT IN ('cancelled','canceled','anulat')),0)::float8 AS link_turnover
     FROM om_partner_online_attributions a JOIN om_online_orders o ON o.id=a.order_id
     WHERE ($1::uuid IS NULL OR a.partner_id=$1::uuid) AND (a.created_at AT TIME ZONE 'UTC')::date BETWEEN $2::date AND $3::date
     GROUP BY day ORDER BY day`,[partnerId,range.from,range.to])
  ]);
  const byDate=new Map();
  for(const x of traffic.rows)byDate.set(x.day,{day:x.day,visits:Number(x.visits),linkOrders:0,promoOrders:0,linkTurnover:0});
  for(const x of orders.rows){const v=byDate.get(x.day)||{day:x.day,visits:0,linkOrders:0,promoOrders:0,linkTurnover:0};v.linkOrders=Number(x.link_orders);v.promoOrders=Number(x.promo_orders);v.linkTurnover=Number(x.link_turnover);byDate.set(x.day,v)}
  const rows=[...byDate.values()].sort((a,b)=>a.day.localeCompare(b.day));
  const totals=rows.reduce((a,v)=>({visits:a.visits+v.visits,linkOrders:a.linkOrders+v.linkOrders,promoOrders:a.promoOrders+v.promoOrders,linkTurnover:a.linkTurnover+v.linkTurnover}),{visits:0,linkOrders:0,promoOrders:0,linkTurnover:0});
  res.json({rows,totals,from:range.from,to:range.to,notice:'Vizite ale linkului, nu vizitatori unici. Comenzile prin cod promo sunt afișate separat. Rata comenzi/vizite este orientativă; reîncărcările și comenzile ulterioare pot influența rezultatul.'});
 }catch(e){next(e)}
}
