import {useCallback,useEffect,useState} from 'react';
import {CalendarRange,Download,FileSpreadsheet,RefreshCw} from 'lucide-react';
import {api,errorMessage} from './api';
import './AdminSalesReport.css';

type Line={saleId:string;soldAt:string;branchName:string;itemId:string;sku:string;productName:string;size:string;side:string;quantity:number;unitPrice:number;amount:number;paymentMethod:string};
type SalesReport={from:string;to:string;branchId:string;page:number;pageSize:number;totals:{saleCount:number;lineCount:number;gross:number;refunded:number;net:number;cash:number;card:number;bank:number};items:Line[]};
const mdl=(n:number)=>new Intl.NumberFormat('ro-MD',{style:'currency',currency:'MDL'}).format(n);
const localToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Chisinau',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const daysAgo=(count:number)=>{const date=new Date(`${localToday()}T12:00:00Z`);date.setUTCDate(date.getUTCDate()-count);return date.toISOString().slice(0,10)};
const displayDate=(s:string)=>new Intl.DateTimeFormat('ro-MD',{timeZone:'Europe/Chisinau',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(s));
const method=(s:string)=>({cash:'Numerar',card:'Card',bank:'Transfer bancar'} as Record<string,string>)[s]??s;
const origin=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');

export default function AdminSalesReport({branchId}:{branchId:string}){
 const [from,setFrom]=useState(()=>daysAgo(6));
 const [to,setTo]=useState(localToday);
 const [filters,setFilters]=useState(()=>({from:daysAgo(6),to:localToday(),branchId}));
 const [page,setPage]=useState(1);
 const [activePreset,setActivePreset]=useState<number|null>(7);
 const [report,setReport]=useState<SalesReport|null>(null);
 const [busy,setBusy]=useState(false);
 const [downloading,setDownloading]=useState(false);
 const [error,setError]=useState('');
 const [generation,setGeneration]=useState(0);
 const choose=(days:number)=>{
  const nextFrom=daysAgo(days-1),nextTo=localToday();
  setFrom(nextFrom);setTo(nextTo);setActivePreset(days);
  setPage(1);setFilters({from:nextFrom,to:nextTo,branchId});
  setGeneration(x=>x+1);
 };
 const load=useCallback(async()=>{
  setBusy(true);setError('');
  try{
   const query=new URLSearchParams({...filters,page:String(page)});
   setReport(await api<SalesReport>(`/api/admin/sales-report?${query.toString()}`));
  }catch(err){setReport(null);setError(errorMessage(err))}finally{setBusy(false)}
 },[filters,page,generation]);
 useEffect(()=>{void load()},[load]);
 const apply=()=>{
  if(!from||!to||from>to){setError('Alegeți un interval de date valid.');return}
  const span=(+new Date(to)- +new Date(from))/86400000;
  if(span>366){setError('Intervalul maxim este de 367 de zile calendaristice.');return}
  setPage(1);setFilters({from,to,branchId});setGeneration(x=>x+1);
 };
 const download=async()=>{
  if(!report)return;
  setDownloading(true);setError('');
  try{
   const query=new URLSearchParams({from:filters.from,to:filters.to,branchId:filters.branchId});
   const response=await fetch(`${origin}/api/admin/sales-report.csv?${query.toString()}`,{credentials:'include'});
   if(!response.ok){if(response.status===413)throw new Error('Raportul are peste 20.000 de poziții. Alegeți o perioadă mai scurtă.');throw new Error(`Exportul a eșuat (${response.status}).`)}
   const blob=await response.blob(),url=URL.createObjectURL(blob);
   const a=document.createElement('a');a.href=url;a.download=`ORTOMED_vanzari_${filters.from}_${filters.to}.csv`;document.body.appendChild(a);a.click();a.remove();
   window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(err){setError(err instanceof Error?err.message:'Exportul a eșuat.')}finally{setDownloading(false)}
 };
 return <section className="om-report" aria-label="Raport detaliat de vânzări">
  <div className="om-report-heading"><div><h3><FileSpreadsheet size={21}/> Raport vânzări pe perioadă</h3><p>Fiecare produs vândut este afișat separat, cu SKU, denumire și metodă de plată. Doar vânzări înregistrate la tejghea.</p></div></div>
  <form className="om-report-filters" onSubmit={e=>{e.preventDefault();apply()}}>
   <label>De la<input type="date" value={from} onChange={e=>{setFrom(e.target.value);setActivePreset(null)}}/></label>
   <label>Până la<input type="date" value={to} onChange={e=>{setTo(e.target.value);setActivePreset(null)}}/></label>
   <div className="om-report-presets" role="group" aria-label="Perioade rapide">{([1,7,30] as const).map(days=><button key={days} type="button" className={activePreset===days?"is-active":undefined} aria-pressed={activePreset===days} onClick={()=>choose(days)}>{days===1?"Astăzi":`${days} zile`}</button>)}</div>
   <button className="om-report-apply" type="submit"><CalendarRange size={16}/> Generează raport</button>
   <button type="button" className="om-report-download" disabled={!report||busy||downloading||report.totals.lineCount===0} onClick={()=>void download()}><Download size={16}/> {downloading?'Export...':'Export CSV / Excel'}</button>
  </form>
  {filters.branchId!==branchId&&<p className="om-report-info">Filiala a fost schimbată. Apăsați „Generează raport” pentru a actualiza selecția.</p>}
  {error&&<div role="alert" className="om-report-error">{error}</div>}
  {busy&&<p className="om-report-info"><RefreshCw size={14}/> Se încarcă raportul…</p>}
  {report&&!busy&&<>
   <div className="om-report-stats"><div><span>Vânzări</span><strong>{report.totals.saleCount}</strong></div><div><span>Poziții vândute</span><strong>{report.totals.lineCount}</strong></div><div><span>Vânzări brute</span><strong>{mdl(report.totals.gross)}</strong></div><div><span>Retururi în perioadă</span><strong>{mdl(report.totals.refunded)}</strong></div><div><span>Net (brut − retururi)</span><strong>{mdl(report.totals.net)}</strong></div></div>
   <div className="om-report-payments">Încasări din vânzări: <strong>Numerar {mdl(report.totals.cash)}</strong><strong>Card {mdl(report.totals.card)}</strong><strong>Transfer bancar {mdl(report.totals.bank)}</strong></div>
   <div className="om-report-table-wrap"><table><thead><tr><th>Data / ora</th><th>Articol (SKU)</th><th>Produs</th><th>Mărime / parte</th><th>Cant.</th><th>Preț unitar</th><th>Sumă</th><th>Plată</th><th>Filială</th></tr></thead><tbody>
    {report.items.length?report.items.map(x=><tr key={x.itemId}><td>{displayDate(x.soldAt)}</td><td className="om-report-sku">{x.sku}</td><td>{x.productName}</td><td>{[x.size,x.side].filter(Boolean).join(' / ')||'—'}</td><td>{x.quantity}</td><td>{mdl(x.unitPrice)}</td><td className="om-report-sum">{mdl(x.amount)}</td><td>{method(x.paymentMethod)}</td><td>{x.branchName}</td></tr>):<tr><td colSpan={9} className="om-report-empty">Nu există vânzări în perioada selectată.</td></tr>}
   </tbody></table></div>
   {report.totals.lineCount>report.pageSize&&<div className="om-report-pages"><span>Pagina {report.page} din {Math.ceil(report.totals.lineCount/report.pageSize)} · {report.totals.lineCount} poziții</span><button type="button" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Anterior</button><button type="button" disabled={page*report.pageSize>=report.totals.lineCount} onClick={()=>setPage(p=>p+1)}>Următor</button></div>}
   <p className="om-report-disclaimer">Raportul include vânzările POS după data vânzării. Retururile sunt scăzute din totalul perioadei după data returului, dar nu modifică rândurile de produse vândute. Comenzile online neînregistrate ca vânzări nu sunt incluse. Filială selectată: {filters.branchId==='all'?'toate filialele':report.items[0]?.branchName??filters.branchId}.</p>
  </>}
 </section>
}
