import {useCallback,useEffect,useMemo,useState} from 'react';
import './PartnerAnalytics.css';

export type AnalyticsPartner={id:string;name:string};
type State='estimated'|'approved'|'paid'|'void';
type Entry={id:string;partner_id:string;partner_name:string;channel:'online'|'offline';reference:string;created_at:string;percent:number;gross:number;refunded:number;net:number;calculated:number;state:State;approved:number;paid:number;approved_at:string|null;paid_at:string|null;note:string|null;adjustment:number};
type Totals={sales:number;gross:number;refunded:number;net:number;estimated:number;approved:number;paid:number;adjustment:number;online:number;offline:number};
type Report={rows:Entry[];totals:Totals;truncated:boolean;notice:string};
const base=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');
const money=(v:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(v||0)+' MDL';
const day=(value:string|null)=>value?new Date(value).toLocaleDateString('ro-MD'):'—';
const iso=(v:Date)=>`${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`;
const stateName:Record<State,string>={estimated:'Calculat',approved:'Aprobat',paid:'Plătit',void:'Anulat'};
const csvSafe=(v:unknown)=>{const value=String(v??'');const safe=/^[\s]*[=+@\-\t\r]/.test(value)?"'"+value:value;return '"'+safe.replace(/"/g,'""')+'"'};
export default function PartnerAnalytics({admin=false,partners=[]}:{admin?:boolean;partners?:AnalyticsPartner[]}){
 const [period,setPeriod]=useState('all');const [from,setFrom]=useState('');const [to,setTo]=useState('');
 const [partnerId,setPartnerId]=useState('');const [channel,setChannel]=useState('all');const [state,setState]=useState('all');
 const [report,setReport]=useState<Report|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const refresh=useCallback(async()=>{
  setBusy(true);setError('');try{
   const q=new URLSearchParams();if(from)q.set('from',from);if(to)q.set('to',to);if(admin&&partnerId)q.set('partnerId',partnerId);
   const url=base+(admin?'/api/partners/analytics':'/api/partner-portal/analytics')+'?'+q;
   const response=await fetch(url,{credentials:'include'});
   const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Nu se poate încărca raportul.');
   setReport(data as Report);
  }catch(e){setReport(null);setError((e as Error).message)}finally{setBusy(false)}
 },[admin,from,to,partnerId]);
 useEffect(()=>{void refresh()},[refresh]);
 const setWindow=(value:string)=>{
  setPeriod(value);const now=new Date();if(value==='all'){setFrom('');setTo('');return}
  if(value==='month'){setFrom(iso(new Date(now.getFullYear(),now.getMonth(),1)));setTo(iso(now));return}
  if(value==='7'||value==='30'){const first=new Date(now.getFullYear(),now.getMonth(),now.getDate()-Number(value)+1);setFrom(iso(first));setTo(iso(now))}
 };
 const filtered=useMemo(()=>report?.rows.filter(x=>(channel==='all'||x.channel===channel)&&(state==='all'||x.state===state))||[],[report,channel,state]);
 const totals=useMemo(()=>filtered.reduce((acc,x)=>{acc.gross+=x.gross;acc.refunded+=x.refunded;acc.net+=x.net;acc.estimated+=x.state==='estimated'?x.calculated:0;acc.approved+=x.approved;acc.paid+=x.paid;acc.adjustment+=x.adjustment;return acc},{gross:0,refunded:0,net:0,estimated:0,approved:0,paid:0,adjustment:0}),[filtered]);
 const exportCsv=()=>{
  const columns=['Partener','Sursă','Comandă / POS','Data vânzării','Vânzare MDL','Retur MDL','Net MDL','Procent','Comision calculat MDL','Aprobat MDL','Plătit MDL','Data aprobării','Data plății','Stare','Diferență retur MDL','Notă'];
  const values=filtered.map(x=>[x.partner_name,x.channel==='online'?'Online':'Magazin',x.reference,day(x.created_at),x.gross.toFixed(2),x.refunded.toFixed(2),x.net.toFixed(2),x.percent.toFixed(2),x.calculated.toFixed(2),x.approved.toFixed(2),x.paid.toFixed(2),day(x.approved_at),day(x.paid_at),stateName[x.state],x.adjustment.toFixed(2),x.note||'']);
  const csv='\uFEFF'+[columns,...values].map(row=>row.map(csvSafe).join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`ortomed-parteneri-${from||'toate'}-${to||'datele'}.csv`;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
 };
 return <section className="pa-wrap" aria-label="Raport financiar parteneri">
  <div className="pa-head"><div><h2>Raport financiar și istoric plăți</h2><p>Comenzi online și vânzări POS, cu datele aprobării și ale plății efective.</p></div><button type="button" disabled={busy} onClick={()=>void refresh()}>{busy?'Se încarcă…':'Actualizează'}</button></div>
  <div className="pa-filters">
   <label>Perioadă<select value={period} onChange={e=>setWindow(e.target.value)}><option value="all">Toată perioada</option><option value="7">Ultimele 7 zile</option><option value="30">Ultimele 30 zile</option><option value="month">Luna curentă</option><option value="custom">Personalizat</option></select></label>
   {period==='custom'&&<><label>De la<input type="date" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label><label>Până la<input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label></>}
   {admin&&<label>Partener<select value={partnerId} onChange={e=>setPartnerId(e.target.value)}><option value="">Toți bloggerii</option>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
   <label>Origine<select value={channel} onChange={e=>setChannel(e.target.value)}><option value="all">Toate canalele</option><option value="online">Online</option><option value="offline">Magazin</option></select></label>
   <label>Stare<select value={state} onChange={e=>setState(e.target.value)}><option value="all">Toate stările</option><option value="estimated">Calculat</option><option value="approved">Aprobat</option><option value="paid">Plătit</option><option value="void">Anulat</option></select></label>
  </div>
  {error&&<p className="pa-error" role="alert">{error}</p>}
  {report&&<>
    {report.truncated&&<p className="pa-error">Raportul depășește 5.000 de înregistrări. Totalurile și exportul includ numai primele 5.000. Restrângeți perioada.</p>}
    <div className="pa-kpis">{[{label:'Vânzări',value:money(totals.gross)},{label:'Retururi POS',value:money(totals.refunded)},{label:'Net',value:money(totals.net)},{label:'Calculat',value:money(totals.estimated)},{label:'De plată',value:money(totals.approved)},{label:'Plătit',value:money(totals.paid)}].map(x=><div key={x.label}><small>{x.label}</small><strong>{x.value}</strong></div>)}</div>
    {totals.adjustment>0&&<p className="pa-error">Diferențe de reconciliat după retururi POS: {money(totals.adjustment)}. Nu se scad automat din plățile efectuate.</p>}
    <div className="pa-actions"><span>{filtered.length} înregistrări în filtrul selectat</span><button type="button" onClick={exportCsv} disabled={!filtered.length}>Descarcă CSV pentru Excel</button></div>
    <div className="pa-scroll"><table><thead><tr>{admin&&<th>Partener</th>}<th>Origine</th><th>Comandă / POS</th><th>Data vânzării</th><th>Vânzare</th><th>Retur</th><th>Net</th><th>Comision</th><th>Stare</th><th>Data plății</th></tr></thead><tbody>{filtered.map(x=><tr key={x.channel+x.id}>{admin&&<td>{x.partner_name}</td>}<td>{x.channel==='online'?'Online':'Magazin'}</td><td>{x.channel==='online'?'#':'POS '}{x.reference}</td><td>{day(x.created_at)}</td><td>{money(x.gross)}</td><td>{money(x.refunded)}</td><td>{money(x.net)}</td><td>{money(x.state==='paid'?x.paid:x.state==='approved'?x.approved:x.calculated)}</td><td>{stateName[x.state]}{x.adjustment>0&&<small className="pa-warn">Ajustare: {money(x.adjustment)}</small>}</td><td>{day(x.paid_at)}</td></tr>)}{!filtered.length&&<tr><td colSpan={admin?10:9}>Nu există înregistrări pentru acest filtru.</td></tr>}</tbody></table></div>
    <p className="pa-disclaimer">{report.notice} CSV este generat din datele afișate, fără a înregistra sau modifica plăți.</p>
  </>}
 </section>;
}
