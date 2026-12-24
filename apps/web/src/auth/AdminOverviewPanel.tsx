import {useCallback,useEffect,useMemo,useState} from 'react';
import {Activity,ArrowRight,BarChart3,CalendarDays,ClipboardList,Package,RefreshCw,RotateCcw,ShoppingCart,TrendingUp,Truck,Wallet} from 'lucide-react';
import {api,errorMessage} from './api';
import './AdminOverviewPanel.css';
import AdminSalesReport from './AdminSalesReport';

type OrderStatus='pending'|'stock_checked'|'assigned'|'shipped'|'completed'|'cancelled';
type Overview={asOf:string;localDate:string;branchId:string;branches:{id:string;name:string}[];
 sales:{gross:number;refunded:number;net:number;count:number;returnCount:number;average:number};
 history:{day:string;net:number}[];orders:Partial<Record<OrderStatus,number>>;
 stock:{total:number;available:number;low:number;unavailable:number};transfers:{inTransit:number};
 transactions:{at:string;kind:'sale'|'return';id:string;amount:number;payment_method:string;operator_name:string;description:string}[]};
const lei=(value:number)=>new Intl.NumberFormat('ro-MD',{style:'currency',currency:'MDL',minimumFractionDigits:2}).format(value);
const num=(value:number)=>new Intl.NumberFormat('ro-MD').format(value);
const day=(value:string)=>new Intl.DateTimeFormat('ro-MD',{day:'2-digit',month:'short',timeZone:'Europe/Chisinau'}).format(new Date(`${value}T12:00:00Z`));
const time=(value:string)=>new Intl.DateTimeFormat('ro-MD',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',timeZone:'Europe/Chisinau'}).format(new Date(value));
const orderStages:{status:OrderStatus;title:string}[]=[
 {status:'pending',title:'Noi'},{status:'stock_checked',title:'Verificate'},
 {status:'assigned',title:'Atribuite'},{status:'shipped',title:'Expediate'},
 {status:'completed',title:'Finalizate'},{status:'cancelled',title:'Anulate'}
];
export default function AdminOverviewPanel({onSales,onOrders,onInventory}:{onSales:()=>void;onOrders:()=>void;onInventory:()=>void}){
 const [branchId,setBranchId]=useState('all');
 const [data,setData]=useState<Overview|null>(null);
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState('');
 const refresh=useCallback(async()=>{
  try{const r=await api<Overview>(`/api/admin/overview?branchId=${encodeURIComponent(branchId)}`);setData(r);setError('')}
  catch(err){setError(errorMessage(err))}finally{setBusy(false)}
 },[branchId]);
 useEffect(()=>{setBusy(true);void refresh();const i=window.setInterval(()=>void refresh(),60000);return()=>window.clearInterval(i)},[refresh]);
 const series=data?.history??[];
 const chart=useMemo(()=>{
  if(!series.length)return {points:'',fill:'',max:1};
  const max=Math.max(1,...series.map(x=>Number(x.net)))*1.12;
  const points=series.map((x,i)=>`${40+i*(640/Math.max(1,series.length-1))},${194-(Number(x.net)/max)*160}`).join(' ');
  return {points,fill:`40,194 ${points} 680,194`,max}
 },[series]);
 const orders=data?.orders??{};
 const orderTotal=Object.values(orders).reduce((a,b)=>a+(b||0),0);
 const activeStock=(data?.stock.available??0)+(data?.stock.low??0);
 return <section className="om-overview-dashboard" aria-label="Panou general ORTOMED">
  <div className="om-ov-heading">
   <div><div className="om-ov-eyebrow">ORTOMED · ADMINISTRATION</div><h2>Panou general</h2><p>Vânzări, comenzi online, stocuri și activitate — date reale din PostgreSQL.</p></div>
   <div className="om-ov-toolbar"><label>Filială<select value={branchId} onChange={e=>setBranchId(e.target.value)}><option value="all">Toate filialele</option>{(data?.branches??[]).map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select></label>
    <span className="om-ov-date"><CalendarDays size={16}/> {data?.localDate??'—'}</span>
    <button type="button" className="om-ov-refresh" disabled={busy} onClick={()=>{setBusy(true);void refresh()}} title="Actualizează datele"><RefreshCw size={18}/></button></div>
  </div>
  {error&&<div role="alert" className="om-ov-error">Nu am putut încărca datele: {error}. {data?'Se afișează ultima actualizare.':'Verificați conexiunea API și drepturile de administrator.'}</div>}
  {!data?<div className="om-ov-loading" role="status">{busy?'Se încarcă datele magazinului…':'Nu există date disponibile.'}</div>:<>
  <div className="om-ov-kpis">
   <div className="om-ov-kpi om-ov-kpi-feature"><div className="om-ov-kpi-name"><ShoppingCart size={19}/> Vânzări astăzi</div><strong>{lei(data.sales.net)}</strong><small>Încasări brute {lei(data.sales.gross)} · Retururi −{lei(data.sales.refunded)}</small></div>
   <div className="om-ov-kpi"><div className="om-ov-kpi-name"><ClipboardList size={19}/> Tranzacții</div><strong>{num(data.sales.count)}</strong><small>Vânzări înregistrate azi</small></div>
   <div className="om-ov-kpi"><div className="om-ov-kpi-name"><Wallet size={19}/> Bon mediu</div><strong>{lei(data.sales.average)}</strong><small>Media vânzărilor la tejghea</small></div>
   <div className="om-ov-kpi"><div className="om-ov-kpi-name"><ShoppingCart size={19}/> Comenzi online</div><strong>{num(orders.pending??0)}</strong><small>Noi, în așteptare · Total {num(orderTotal)}</small></div>
   <div className="om-ov-kpi"><div className="om-ov-kpi-name"><RotateCcw size={19}/> Retururi azi</div><strong>{num(data.sales.returnCount)}</strong><small>−{lei(data.sales.refunded)}</small></div>
   <div className="om-ov-kpi"><div className="om-ov-kpi-name"><Package size={19}/> Variante în stoc</div><strong>{num(activeStock)}</strong><small>{num(data.stock.unavailable)} indisponibile</small></div>
  </div>
  <div className="om-ov-middle">
   <div className="om-ov-card om-ov-chart-card"><div className="om-ov-card-heading"><h3><BarChart3 size={20}/> Vânzări pe ultimele 7 zile</h3><strong>Total {lei(series.reduce((a,b)=>a+Number(b.net),0))}</strong></div>
    <div className="om-ov-chart"><svg viewBox="0 0 720 225" role="img" aria-label="Graficul vânzărilor nete pe ultimele șapte zile" preserveAspectRatio="none">
      {[34,74,114,154,194].map(y=><line key={y} x1="40" x2="680" y1={y} y2={y} stroke="#deebf3" strokeWidth="1"/>)}
      <polygon points={chart.fill} fill="#43a9e3" fillOpacity="0.14"/>
      <polyline points={chart.points} fill="none" stroke="#1177c3" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>
      {series.map((p,i)=>{const x=40+i*(640/Math.max(1,series.length-1)),y=194-(Number(p.net)/chart.max)*160;return <g key={p.day}><circle cx={x} cy={y} r="5" fill="#1177c3" stroke="white" strokeWidth="2"/><title>{p.day}: {lei(p.net)}</title></g>})}
    </svg><div className="om-ov-chart-labels">{series.map(p=><span key={p.day}>{day(p.day)}</span>)}</div></div>
   </div>
   <div className="om-ov-card om-ov-stock-card"><div className="om-ov-card-heading"><h3><Package size={20}/> Stocuri — stare generală</h3></div><div className="om-ov-stock-body"><div className="om-ov-donut" style={{background:`conic-gradient(#1ba45c 0 ${data.stock.total?data.stock.available/data.stock.total*100:0}%, #f6b737 0 ${data.stock.total?(activeStock+data.stock.low)/data.stock.total*100:0}%, #df536a 0)`}}><div><strong>{data.stock.total?Math.round(activeStock/data.stock.total*100):0}%</strong><small>în stoc</small></div></div><div className="om-ov-stock-legend"><span><i className="good"/> În stoc <b>{num(data.stock.available)}</b></span><span><i className="low"/> Stoc redus (1–5) <b>{num(data.stock.low)}</b></span><span><i className="bad"/> Indisponibil <b>{num(data.stock.unavailable)}</b></span><button type="button" onClick={onInventory}>Vezi stocurile <ArrowRight size={16}/></button></div></div></div>
   <div className="om-ov-card om-ov-orders-card"><div className="om-ov-card-heading"><h3><ShoppingCart size={20}/> Comenzi online</h3></div><div className="om-ov-stages">{orderStages.map(s=><div className={`om-ov-stage om-ov-stage-${s.status}`} key={s.status}><span>{s.title}</span><strong>{num(orders[s.status]??0)}</strong></div>)}</div><button className="om-ov-card-footer" type="button" onClick={onOrders}>Vezi comenzi online <ArrowRight size={16}/></button></div>
  </div>
  <div className="om-ov-bottom">
   <div className="om-ov-card om-ov-activity"><div className="om-ov-card-heading"><h3><Activity size={20}/> Ultimele tranzacții</h3><button type="button" onClick={onSales}>Vezi vânzările <ArrowRight size={16}/></button></div>
    <div className="om-ov-table-wrap"><table><thead><tr><th>Data / Ora</th><th>Tip</th><th>Produse / Detalii</th><th>Total</th><th>Plată</th><th>Operator</th></tr></thead><tbody>{data.transactions.length?data.transactions.map(t=><tr key={`${t.kind}-${t.id}`}><td>{time(t.at)}</td><td><span className={`om-ov-kind ${t.kind}`}>{t.kind==='sale'?'Vânzare':'Retur'}</span></td><td title={t.description}>{t.description}</td><td className={t.amount<0?'om-ov-negative':''}>{lei(t.amount)}</td><td>{({cash:'Numerar',card:'Card',bank:'Bancă'} as Record<string,string>)[t.payment_method]??t.payment_method}</td><td>{t.operator_name}</td></tr>):<tr><td colSpan={6} className="om-ov-empty">Nu există tranzacții înregistrate.</td></tr>}</tbody></table></div>
   </div>
   <div className="om-ov-card om-ov-actions"><div className="om-ov-card-heading"><h3><TrendingUp size={20}/> Acțiuni rapide</h3></div><button className="om-ov-action-primary" type="button" onClick={onSales}><ShoppingCart size={21}/> Vânzare nouă <ArrowRight size={19}/></button><button type="button" onClick={onInventory}><Package size={21}/> Catalog și stocuri <ArrowRight size={19}/></button><button type="button" onClick={onOrders}><ClipboardList size={21}/> Vezi comenzi <ArrowRight size={19}/></button><div className="om-ov-transfer-note"><Truck size={16}/> {data.transfers.inTransit} transferuri în tranzit</div></div>
  </div>
  <AdminSalesReport branchId={branchId}/>
  <div className="om-ov-footnote">Actualizare: {time(data.asOf)} · Valorile sunt extrase din registrele PostgreSQL. „Vânzări astăzi” reprezintă vânzări minus retururi, nu numerarul fizic din casă. Pragul pentru stoc redus este 1–5 bucăți per variantă.</div>
  </>}
 </section>
}
