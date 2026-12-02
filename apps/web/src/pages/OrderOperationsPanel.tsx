import {useEffect,useMemo,useState} from 'react';
import {usesSide,splitStockVariant,stockVariantKey,SIDES} from '../store/centralAvailability';
import {AlertTriangle,CheckCircle2,Clock3,ClipboardCheck,PackageSearch,PhoneCall,UserRound,Trash2,Archive} from 'lucide-react';

export type OrderWorkflowNote={assigneeId?:string;contactStatus?:'pending'|'attempted'|'contacted'|'unreachable';contactUpdatedAt?:string;stockCheckedAt?:string;internalNote?:string};
type OrderLine={id:string;qty:number;unit:number};
type OrderRow={id:string;created:string;status:'new'|'processing'|'shipped'|'completed'|'cancelled';lines:OrderLine[];requestedSizes?:{id:string;size:string;qty:number}[]};
type StockItem={id:string;stockBySize?:Record<string,number>;stockByVariant?:Record<string,number>;stock:number};
type Props={orders:OrderRow[];workflow:Record<string,OrderWorkflowNote>;operators:{id:string;name:string}[];items:StockItem[];onOpen:(id:string)=>void;onUpdate:(id:string,patch:Partial<OrderWorkflowNote>)=>void;onProcess:(id:string)=>void;onDelete?:(id:string)=>void;onArchive?:(id:string)=>void;onCancel?:(id:string)=>void;reserved:(sku:string,size:string,excludeOrderId?:string)=>number};

function elapsed(created:string,now:number){
 const time=new Date(created).getTime();
 if(!Number.isFinite(time))return null;
 return Math.max(0,Math.floor((now-time)/60000));
}
function ageLabel(minutes:number|null){if(minutes===null)return 'Dată necunoscută';if(minutes<60)return `${minutes} min`;if(minutes<1440)return `${Math.floor(minutes/60)} h ${minutes%60} min`;return `${Math.floor(minutes/1440)} zile`;}
export default function OrderOperationsPanel({orders,workflow,operators,items,onOpen,onUpdate,onProcess,onDelete,onArchive,onCancel,reserved}:Props){
 const [now,setNow]=useState(()=>Date.now());
 const [threshold,setThreshold]=useState(15);
 const [checks,setChecks]=useState<Record<string,{at:string;status:'ok'|'low'|'unknown';label:string}>>({});
 const [filter,setFilter]=useState<'open'|'all'|'attention'>('open');
 useEffect(()=>{const interval=window.setInterval(()=>setNow(Date.now()),30000);return ()=>window.clearInterval(interval)},[]);
 const stock=useMemo(()=>new Map(items.map(i=>[i.id,i])),[items]);
 const openOrders=orders.filter(o=>o.status==='new'||o.status==='processing');
 const overdue=openOrders.filter(o=>(elapsed(o.created,now)??0)>=threshold).length;
 const unassigned=openOrders.filter(o=>!workflow[o.id]?.assigneeId).length;
 const notContacted=openOrders.filter(o=>workflow[o.id]?.contactStatus!=='contacted').length;
 const availability=(o:OrderRow)=>{
  const requested=o.requestedSizes;
  if(!requested?.length)return {status:'unknown' as const,label:'Mărimile nu sunt înregistrate în comandă'};
  const ordered=new Map<string,number>();
  for(const line of o.lines)ordered.set(line.id,(ordered.get(line.id)??0)+line.qty);
  const detailed=new Map<string,number>();
  for(const line of requested){if(!line.size||!Number.isSafeInteger(line.qty)||line.qty<=0)return {status:'unknown' as const,label:`${line.id}: cantitate sau mărime invalidă`};detailed.set(line.id,(detailed.get(line.id)??0)+line.qty)}
  if(ordered.size!==detailed.size||[...ordered].some(([sku,qty])=>detailed.get(sku)!==qty))return {status:'unknown' as const,label:'Mărimile și cantitățile nu corespund produselor comandate'};
  const merged=new Map<string,number>();
  for(const l of requested){const variant=splitStockVariant(l.size);const key=l.id+'|'+(usesSide(l.id)?variant.size+' / '+variant.side:variant.size);merged.set(key,(merged.get(key)??0)+l.qty)}
  const problems:string[]=[];let missingConfig=false;
  for(const [key,qty] of merged){const [id,variant]=key.split('|');const parsed=splitStockVariant(variant),item=stock.get(id);
   const base=item?.stockBySize?.[parsed.size];
   const allocations=SIDES.reduce((n,side)=>n+(item?.stockByVariant?.[stockVariantKey(parsed.size,side)]??0),0);
   const configured=base!==undefined&&(!usesSide(id)||(item?.stockByVariant&&allocations===base));
   const physical=configured?(usesSide(id)?item?.stockByVariant?.[stockVariantKey(parsed.size,parsed.side)]:base):undefined;
   if(physical===undefined){missingConfig=true;problems.push(`${id} / ${variant}: repartizare pe mărimi / părți neconfigurată (necesar ${qty} buc.)`);continue}
   const reservedQty=reserved(id,variant,o.status==='processing'?o.id:undefined);
   const free=Math.max(0,physical-reservedQty);
   if(free<qty)problems.push(`${id} / ${variant}: disponibil ${free} / necesar ${qty} buc. (rezervat ${reservedQty})`)
  }
  return problems.length?{status:missingConfig?'unknown' as const:'low' as const,label:problems.join(' • ')}:{status:'ok' as const,label:'Toate produsele și mărimile sunt disponibile'};
 };
 const problemOrders=openOrders.filter(o=>availability(o).status!=='ok');
 const attention=(o:OrderRow)=>{
  const note=workflow[o.id]??{};
  return (elapsed(o.created,now)??0)>=threshold||!note.assigneeId||note.contactStatus!=='contacted'||availability(o).status!=='ok';
 };
 const queue=orders.filter(o=>filter==='all'||(o.status==='new'||o.status==='processing')&&(filter==='open'||attention(o))).sort((a,b)=>{
  const rank=(o:OrderRow)=>availability(o).status==='low'?0:availability(o).status==='unknown'?1:(elapsed(o.created,now)??0)>=threshold?2:!workflow[o.id]?.assigneeId?3:4;
  return rank(a)-rank(b)||new Date(a.created).getTime()-new Date(b.created).getTime();
 });
 const attentionCount=openOrders.filter(attention).length;
 return <section className="oop-panel" aria-label="Prelucrare rapidă comenzi online">
   <div className="oop-heading"><div><h2><ClipboardCheck size={21}/> Centru de procesare rapidă a comenzilor</h2><p>Preluare, responsabil, contact și verificare orientativă a stocului — numai DEMO în acest browser.</p></div><label className="oop-sla">Alertă după <select aria-label="Prag de întârziere" value={threshold} onChange={e=>setThreshold(Number(e.target.value))}><option value={5}>5 min</option><option value={10}>10 min</option><option value={15}>15 min</option><option value={30}>30 min</option><option value={60}>60 min</option></select></label></div>
   <div className="oop-attention-head" role="status" aria-live="polite"><div><AlertTriangle size={22}/><div><strong>Comenzi care necesită atenție: {attentionCount}</strong><span>Întârzieri, stoc insuficient / neconfigurat, responsabil sau contact lipsă</span></div></div><button type="button" onClick={()=>setFilter('attention')}>Vezi comenzile prioritare</button></div>
   <div className="oop-stats"><div><strong>{orders.filter(o=>o.status==='new').length}</strong><span>Comenzi noi</span></div><div className={overdue?'oop-critical':''}><strong>{overdue}</strong><span>Depășesc {threshold} min</span></div><div><strong>{unassigned}</strong><span>Fără responsabil</span></div><div><strong>{notContacted}</strong><span>Contact neconfirmat</span></div><div className={problemOrders.length?'oop-critical':''}><strong>{problemOrders.length}</strong><span>Stoc cu probleme</span></div></div>
   <div className="oop-toolbar"><label>Arată <select value={filter} onChange={e=>setFilter(e.target.value as 'open'|'all')}><option value="open">Noi și în procesare</option><option value="attention">Necesită atenție</option><option value="all">Toate comenzile</option></select></label><span>Ordine: probleme stoc → întârziere → altele</span></div>
   <div className="oop-list">
    {queue.map(o=>{const w=workflow[o.id]??{};const mins=elapsed(o.created,now);const late=o.status==='new'&&mins!==null&&mins>=threshold;const inv=availability(o);return <article className={'oop-card oop-card-'+o.status+(late?' oop-card-late':'')} key={o.id}>
      <div className="oop-card-top"><div><button className="oop-order-link" onClick={()=>onOpen(o.id)}>{o.id}</button><span className={'oop-state oop-state-'+o.status}>{o.status==='new'?'Nouă':o.status==='processing'?'În procesare':o.status==='shipped'?'Expediată':o.status==='cancelled'?'Anulată':'Finalizată'}</span></div><strong className={late?'oop-late-label':''}><Clock3 size={16}/> {ageLabel(mins)} {late&&<span>· depășit</span>}</strong></div>
      {(o.status==='new'||o.status==='processing')&&<div className="oop-flags">
      {inv.status==='low'&&<span className="oop-flag oop-flag-danger">Stoc insuficient</span>}
      {inv.status==='unknown'&&<span className="oop-flag oop-flag-warn">Stoc neverificat</span>}
      {late&&<span className="oop-flag oop-flag-warn">Timp depășit</span>}
      {!w.assigneeId&&<span className="oop-flag">Fără responsabil</span>}
      {w.contactStatus!=='contacted'&&<span className="oop-flag">Contact neconfirmat</span>}
      </div>}
      <p className="oop-products">{o.lines.map((x,i)=>`${x.id} / ${o.requestedSizes?.[i]?.size?.replace(' / ', ' · ')??'mărime neînregistrată'} × ${x.qty}`).join(' · ')} · {new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(o.lines.reduce((s,l)=>s+l.qty*l.unit,0))} MDL</p>
      <div className="oop-fields"><label><UserRound size={15}/> Responsabil<select value={w.assigneeId??''} onChange={e=>onUpdate(o.id,{assigneeId:e.target.value})}><option value="">— Neatribuit —</option>{operators.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label><PhoneCall size={15}/> Contact client<select value={w.contactStatus??'pending'} onChange={e=>onUpdate(o.id,{contactStatus:e.target.value as OrderWorkflowNote['contactStatus'],contactUpdatedAt:new Date().toISOString()})}><option value="pending">De contactat</option><option value="attempted">Apel încercat</option><option value="contacted">Contact confirmat</option><option value="unreachable">Nu răspunde</option></select></label></div>
      <div className={'oop-stock '+(inv.status==='ok'?'oop-stock-ok':inv.status==='low'?'oop-stock-low':'')}><PackageSearch size={17}/><div><strong>Verificare stoc: </strong>{inv.label}<small>Rezervările comenzilor centrale sunt scăzute. Nu există sincronizare între dispozitive.</small></div></div>
      <div className="oop-card-actions"><button type="button" className="oop-secondary" onClick={()=>{const latest=availability(o);setChecks(old=>({...old,[o.id]:{at:new Date().toISOString(),...latest}}));onUpdate(o.id,{stockCheckedAt:new Date().toISOString()})}}><CheckCircle2 size={16}/> Verifică disponibilitatea</button><button type="button" className="oop-secondary" onClick={()=>onOpen(o.id)}>Detalii</button>{o.status==='new'&&<button type="button" className="oop-primary" disabled={inv.status!=='ok'} title={inv.status!=='ok'?'Rezolvați mai întâi problemele de stoc / mărimi':undefined} onClick={()=>onProcess(o.id)}>Preia în procesare</button>}{onCancel&&(o.status==='new'||o.status==='processing')&&<button type="button" className="oop-cancel" onClick={()=>onCancel(o.id)}>Anulează</button>}{onDelete&&(o.status==='new'||o.status==='processing')&&<button type="button" className="oop-delete" onClick={()=>onDelete(o.id)}><Trash2 size={15}/> Șterge</button>}{onArchive&&(o.status==='shipped'||o.status==='completed'||o.status==='cancelled')&&<button type="button" className="oop-archive" onClick={()=>onArchive(o.id)}><Archive size={15}/> Arhivează</button>}</div>
      {o.status==='new'&&inv.status!=='ok'&&<small className="oop-stock-warning">Rezolvați datele de stoc înainte de rezervare. Apăsați «Verifică disponibilitatea» pentru lista exactă a produselor lipsă.</small>}
      {checks[o.id]&&<div role="status" className={'oop-stock '+(checks[o.id].status==='ok'?'oop-stock-ok':'oop-stock-low')}><strong>{checks[o.id].status==='ok'?'Toate pozițiile sunt disponibile: ':'Probleme identificate: '}</strong>{checks[o.id].label} <small>Verificat: {new Date(checks[o.id].at).toLocaleString('ro-MD')}</small></div>}
     </article>})}
     {!queue.length&&<p className="oop-empty"><CheckCircle2 size={19}/> Nu există comenzi de procesat în filtrul ales.</p>}
   </div>
   <p className="oop-caution"><AlertTriangle size={17}/> Preluarea comenzilor online cu SKU și mărimi valide rezervă stocul central în această versiune DEMO. Marcajul de contact este manual, nu reprezintă un apel efectuat. Nu folosiți datele DEMO ca evidență reală. Pentru clienți de pe alte dispozitive și stoc sincronizat este necesar backend.</p>
 </section>
}
