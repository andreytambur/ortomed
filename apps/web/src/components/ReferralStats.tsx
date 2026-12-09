import {useCallback,useEffect,useMemo,useState} from 'react';
import './ReferralStats.css';
type Partner={id:string;name:string};
type Row={day:string;visits:number;linkOrders:number;promoOrders:number;linkTurnover:number};
type Report={rows:Row[];totals:{visits:number;linkOrders:number;promoOrders:number;linkTurnover:number};from:string;to:string;notice:string};
const base=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');
const date=(v:Date)=>`${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`;
export default function ReferralStats({admin=false,partners=[]}:{admin?:boolean;partners?:Partner[]}){
 const [period,setPeriod]=useState('30');const [from,setFrom]=useState('');const [to,setTo]=useState('');const [partnerId,setPartnerId]=useState('');const [data,setData]=useState<Report|null>(null);const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 const dates=useMemo(()=>{const now=new Date();const last=to||date(now);const days=period==='7'?7:period==='30'?30:period==='90'?90:30;return {from:period==='custom'?from:date(new Date(now.getFullYear(),now.getMonth(),now.getDate()-days+1)),to:period==='custom'?to:last}},[period,from,to]);
 const refresh=useCallback(async()=>{if(period==='custom'&&(!dates.from||!dates.to))return;setBusy(true);setError('');try{
  const q=new URLSearchParams({from:dates.from,to:dates.to});if(admin&&partnerId)q.set('partnerId',partnerId);
  const res=await fetch(base+(admin?'/api/partners/referral-stats':'/api/partner-portal/referral-stats')+'?'+q,{credentials:'include'});
  const payload=await res.json().catch(()=>({}));if(!res.ok)throw Error(payload.error||'Nu se poate încărca statistica');setData(payload);
 }catch(e){setError((e as Error).message);setData(null)}finally{setBusy(false)}},[admin,partnerId,period,dates.from,dates.to]);
 useEffect(()=>{void refresh()},[refresh]);
 const t=data?.totals;const ratio=t&&t.visits>0?(100*t.linkOrders/t.visits).toFixed(1)+'%':'—';
 const series=data?.rows.slice(-31)||[];const high=Math.max(1,...series.map(x=>x.visits));
 return <section className="rs-card" aria-label="Statistica linkului referral">
  <div className="rs-title"><div><h2>Statistica linkului referral</h2><p>Vizite reale înregistrate după activarea contorului. Comenzi din link și cod promo, separat.</p></div><button type="button" disabled={busy} onClick={()=>void refresh()}>{busy?'Se încarcă…':'Actualizează'}</button></div>
  <div className="rs-controls"><label>Perioadă<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="7">Ultimele 7 zile</option><option value="30">Ultimele 30 zile</option><option value="90">Ultimele 90 zile</option><option value="custom">Personalizat</option></select></label>
  {period==='custom'&&<><label>De la<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Până la<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></>}
  {admin&&<label>Partener<select value={partnerId} onChange={e=>setPartnerId(e.target.value)}><option value="">Toți bloggerii</option>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}</div>
  {error&&<p className="rs-error" role="alert">{error}</p>}
  {data&&<><div className="rs-kpis">{[{label:'Vizite link',value:String(t?.visits||0)},{label:'Comenzi din link',value:String(t?.linkOrders||0)},{label:'Comenzi cu cod promo',value:String(t?.promoOrders||0)},{label:'Comenzi / vizite (estimativ)',value:ratio}].map(x=><div key={x.label}><small>{x.label}</small><strong>{x.value}</strong></div>)}</div>
  <div className="rs-bars" role="img" aria-label="Vizite zilnice în ultimele zile ale perioadei">{series.length?series.map(x=><div key={x.day} title={`${x.day}: ${x.visits} vizite, ${x.linkOrders} comenzi din link`}><i style={{height:`${Math.max(x.visits?3:0,x.visits/high*100)}%`}}/><small>{x.day.slice(5)}</small></div>):<p>Nu există încă vizite în această perioadă. Datele încep să se adune după instalare.</p>}</div>
  <p className="rs-note">{data.notice} Nu salvăm adrese IP, identificatori de dispozitiv sau vizitatori individuali pentru acest contor. Statistica veche a vizitelor nu poate fi recuperată.</p></>}
 </section>;
}
