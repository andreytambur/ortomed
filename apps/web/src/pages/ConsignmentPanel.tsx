import {useEffect,useMemo,useRef,useState} from 'react';
import {PackageCheck,ArrowDownToLine,CheckCircle2,ClipboardList,FileText,HandCoins,Plus,Printer,Eye,RotateCcw,ShoppingBag,Trash2,Wallet} from 'lucide-react';
import {products} from '../data/products';
import {variantOptions,variantPhysical,usesSide} from '../store/stockVariantOptions';
import './ConsignmentPanel.css';
import type {OrtomedAlert} from './NotificationCenter';
import NotificationCenter from './NotificationCenter';

type Partner={id:string;name:string;discount:number;status?:string};
type Item={id:string;cost:number;stock:number;stockBySize?:Record<string,number>;stockByVariant?:Record<string,number>};
type EventType='dispatch'|'shipment'|'receipt'|'sale'|'return'|'payment';
export type ConsignmentEntry={id:string;doc:string;at:string;partnerId:string;type:EventType;sku?:string;size?:string;qty?:number;unit?:number;amount?:number;note:string;actor:string};
type Entry=ConsignmentEntry;
type Draft={sku:string;size:string;qty:string;unit:string};
type Props={partners:Partner[];items:Item[];entries:Entry[];actor:string;onPost:(entries:Entry[])=>string|null;onEditCentralStock:(sku:string)=>void;availableCentral?:(sku:string,variant:string)=>number;openDocumentId?:string|null;onDocumentOpened?:()=>void;partnerAlerts?:OrtomedAlert[];onReadPartnerAlert?:(ids:string[])=>void};
const money=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
const date=(s:string)=>new Date(s).toLocaleString('ro-MD',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const newId=()=>typeof crypto!=='undefined'&&'randomUUID' in crypto?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
function csv(name:string,rows:(string|number)[][]){const content='\ufeff'+rows.map(r=>r.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const quantities=(list:Entry[],pid:string,sku:string,size:string)=>list.filter(x=>x.partnerId===pid&&x.sku===sku&&x.size===size).reduce((n,x)=>n+((x.type==='dispatch'||x.type==='receipt')?(x.qty??0):x.type==='return'||x.type==='sale'?-(x.qty??0):0),0);
const stockLabel=(sku:string)=>products.find(x=>x.id===sku)?.nameRo??sku;
export default function ConsignmentPanel({partners,items,entries,actor,onPost,onEditCentralStock,availableCentral,openDocumentId,onDocumentOpened,partnerAlerts=[],onReadPartnerAlert}:Props){
 const processing=useRef(false);
 const [activePartner,setActivePartner]=useState(partners[0]?.id??'');
 const [screen,setScreen]=useState<'summary'|'dispatch'|'receipt'|'sale'|'return'|'payment'|'history'>('summary');
 const [draft,setDraft]=useState<Draft[]>([]);
 const [actDoc,setActDoc]=useState<string|null>(null);
 useEffect(()=>{if(!openDocumentId)return;const found=entries.find(e=>e.doc===openDocumentId&&(e.type==='shipment'||e.type==='dispatch'));if(found){setActivePartner(found.partnerId);setActDoc(openDocumentId);setScreen('history')}onDocumentOpened?.()},[openDocumentId,entries,onDocumentOpened]);
 const [lastDoc,setLastDoc]=useState('');
 const [sku,setSku]=useState(products[0]?.id??'');
 const [size,setSize]=useState('S');
 const [qty,setQty]=useState('1');
 const [batchQty,setBatchQty]=useState<Record<string,string>>({});
 const [unit,setUnit]=useState('');
 const [amount,setAmount]=useState('');
 const [notes,setNotes]=useState('');
 const [error,setError]=useState('');
 const [from,setFrom]=useState('');const [to,setTo]=useState('');
 const selected=partners.find(x=>x.id===activePartner);
 const centralItem=items.find(x=>x.id===sku);
 const product=products.find(x=>x.id===sku);
 const suggested=(product?.price??0)*(1-(selected?.discount??0)/100);
 const choices=variantOptions(sku,product?.sizes?.length?product.sizes:['Universal']);
 const currentSize=choices.includes(size)?size:(choices[0]??'Universal');
 const currentUnit=unit===''?suggested:Number(unit);
 const sizes=variantOptions(sku,product?.sizes?.length?product.sizes:['Universal']);
 const hasAssignedStock=!!centralItem?.stockBySize&&(usesSide(sku)?(!!centralItem?.stockByVariant&&sizes.every(s=>variantPhysical(centralItem,sku,s)>=0&&centralItem.stockByVariant?.[`${s.split(' / ')[0]}|${s.split(' / ')[1]}`]!==undefined&&centralItem.stockBySize?.[s.split(' / ')[0]]===['Universal','Stâng','Drept'].reduce((n,side)=>n+(centralItem.stockByVariant?.[`${s.split(' / ')[0]}|${side}`]??0),0))):sizes.every(s=>centralItem.stockBySize?.[s]!==undefined));
 const draftForSize=(s:string)=>draft.filter(x=>x.sku===sku&&x.size===s).reduce((n,x)=>n+Number(x.qty),0);
 const availableForSize=(s:string)=>Math.max(0,(availableCentral?availableCentral(sku,s):variantPhysical(centralItem,sku,s))-draftForSize(s));
 const availableTotal=sizes.reduce((n,s)=>n+availableForSize(s),0);
 const partnerEntries=useMemo(()=>entries.filter(e=>e.partnerId===activePartner),[entries,activePartner]);
 const grouped=useMemo(()=>{
  const map=new Map<string,{sku:string;size:string;quantity:number;cost:number}>();
  for(const e of partnerEntries){if(!e.sku||!e.size||e.type==='payment')continue;const key=e.sku+'|'+e.size;const v=map.get(key)??{sku:e.sku,size:e.size,quantity:0,cost:0};v.quantity+=(e.type==='dispatch'||e.type==='receipt')?(e.qty??0):(e.type==='shipment'?0:-(e.qty??0));if(e.type==='dispatch'||e.type==='receipt')v.cost=e.unit??0;map.set(key,v)}
  return [...map.values()].filter(v=>v.quantity!==0).sort((a,b)=>a.sku.localeCompare(b.sku)||a.size.localeCompare(b.size));
 },[partnerEntries]);
 const delivered=partnerEntries.filter(x=>x.type==='dispatch'||x.type==='shipment').reduce((n,x)=>n+(x.qty??0)*(x.unit??0),0);
 const sold=partnerEntries.filter(x=>x.type==='sale').reduce((n,x)=>n+(x.qty??0)*(x.unit??0),0);
 const paid=partnerEntries.filter(x=>x.type==='payment').reduce((n,x)=>n+(x.amount??0),0);
 const returns=partnerEntries.filter(x=>x.type==='return').reduce((n,x)=>n+(x.qty??0)*(x.unit??0),0);
 const debt=sold-paid;
 const remaining=grouped.reduce((n,x)=>n+x.quantity*x.cost,0);
 useEffect(()=>{if(!partners.some(p=>p.id===activePartner))setActivePartner(partners[0]?.id??'')},[partners,activePartner]);
 const reset=()=>{setQty('1');setUnit('');setAmount('');setNotes('');setError('')};
 const push=(rows:Entry[])=>{
  if(processing.current)return false;
  processing.current=true;
  try{const reason=onPost(rows);if(reason){setError(reason);return false}reset();return true}
  finally{window.setTimeout(()=>{processing.current=false},100)}
 };
 const validateQty=()=>Number.isSafeInteger(Number(qty))&&Number(qty)>0&&Number(qty)<=999999;
 const addBatch=()=>{
  if(!hasAssignedStock){setError('Distribuiți întâi stocul central pe mărimi, folosind butonul de mai jos.');return}
  const chosen=sizes.map(s=>({size:s,raw:(batchQty[s]??'').trim()})).filter(v=>v.raw!==''&&v.raw!=='0');
  if(!chosen.length){setError('Introduceți cantitățile pentru cel puțin o mărime.');return}
  if(!Number.isFinite(currentUnit)||currentUnit<0){setError('Prețul de predare nu este valid.');return}
  for(const c of chosen){const n=Number(c.raw);
   if(!Number.isSafeInteger(n)||n<1){setError('Cantitate invalidă pentru mărimea '+c.size+'.');return}
   if(draftForSize(c.size)+n>(availableCentral?availableCentral(sku,c.size):variantPhysical(centralItem,sku,c.size))){setError('Stoc insuficient pentru '+sku+' / '+c.size+'. Disponibil după pozițiile deja adăugate: '+availableForSize(c.size)+'.');return}
  }
  setDraft(old=>[...old,...chosen.map(c=>({sku,size:c.size,qty:c.raw,unit:String(currentUnit)}))]);
  setBatchQty({});setError('');setUnit('');
 };
 const dispatch=()=>{
  if(!activePartner||!draft.length){setError('Selectați un partener și adăugați cel puțin un produs.');return}
  const doc='CON-'+Date.now().toString(36).toUpperCase();const at=new Date().toISOString();
  if(push(draft.map(x=>({id:newId(),doc,at,partnerId:activePartner,type:'shipment',sku:x.sku,size:x.size,qty:Number(x.qty),unit:Number(x.unit),note:notes,actor})))){setLastDoc(doc);setActDoc(doc);setDraft([]);setScreen('receipt')}
 };
 const applyMovement=(type:'sale'|'return')=>{
  if(!validateQty()){setError('Cantitate invalidă.');return}
  const available=quantities(entries,activePartner,sku,currentSize);
  if(Number(qty)>available){setError('La partener există '+available+' buc. pentru '+sku+' / '+currentSize+'.');return}
  if(type==='sale'&&(!Number.isFinite(currentUnit)||currentUnit<0)){setError('Preț invalid.');return}
  const lastDelivery=partnerEntries.filter(e=>(e.type==='dispatch'||e.type==='receipt')&&e.sku===sku&&e.size===currentSize).at(-1);
  const entry:Entry={id:newId(),doc:(type==='sale'?'VZ-':'RET-')+Date.now().toString(36).toUpperCase(),at:new Date().toISOString(),partnerId:activePartner,type,sku,size:currentSize,qty:Number(qty),unit:type==='return'?(lastDelivery?.unit??suggested):currentUnit,note:notes,actor};
  if(push([entry]))setScreen('summary');
 };
 const makePayment=()=>{
  const n=Number(amount);if(!Number.isFinite(n)||n<=0||n>debt+0.001){setError('Suma trebuie să fie mai mare de zero și să nu depășească datoria curentă.');return}
  const entry:Entry={id:newId(),doc:'PL-'+Date.now().toString(36).toUpperCase(),at:new Date().toISOString(),partnerId:activePartner,type:'payment',amount:Math.round(n*100)/100,note:notes,actor};
  if(push([entry]))setScreen('summary');
 };
 const dispatchDocuments=useMemo(()=>[...new Set(partnerEntries.filter(e=>e.type==='dispatch'||e.type==='shipment').map(e=>e.doc))].reverse(),[partnerEntries]);
 const pendingDocuments=useMemo(()=>{
  const shipments=partnerEntries.filter(e=>e.type==='shipment');
  const docs=[...new Set(shipments.map(e=>e.doc))];
  return docs.map(doc=>{const sent=shipments.filter(e=>e.doc===doc);const received=partnerEntries.filter(e=>e.doc===doc&&e.type==='receipt');return {doc,sent,received,pending:received.length===0};}).filter(d=>d.pending).reverse();
 },[partnerEntries]);
 const confirmReceipt=(doc:string)=>{
  const shipment=pendingDocuments.find(d=>d.doc===doc);
  if(!shipment){setError('Documentul este deja recepționat sau nu există.');return}
  const at=new Date().toISOString();
  const rows=shipment.sent.map(e=>({id:newId(),doc,at,partnerId:activePartner,type:'receipt' as const,sku:e.sku,size:e.size,qty:e.qty,unit:e.unit,note:'Recepție confirmată pentru '+doc,actor}));
  if(push(rows))setScreen('summary');
 };
 const actEntries=actDoc==='DRAFT'?draft.map((x,i):Entry=>({id:String(i),doc:'PROIECT',at:new Date().toISOString(),partnerId:activePartner,type:'dispatch',sku:x.sku,size:x.size,qty:Number(x.qty),unit:Number(x.unit),note:notes,actor})):partnerEntries.filter(e=>e.doc===actDoc&&(e.type==='dispatch'||e.type==='shipment'));
 const actTotal=actEntries.reduce((sum,e)=>sum+(e.qty??0)*(e.unit??0),0);
 const actQty=actEntries.reduce((sum,e)=>sum+(e.qty??0),0);
 const filtered=partnerEntries.filter(x=>(!from||x.at.slice(0,10)>=from)&&(!to||x.at.slice(0,10)<=to)).slice().reverse();
 const exportRows=()=>csv('ORTOMED_consignment_'+(activePartner||'all')+'.csv', [['Document','Data','Partener','Operațiune','SKU','Produs','Mărime','Cantitate','Preț unitar MDL','Plată MDL','Observații','Operator'],...filtered.map(x=>[x.doc,x.at,selected?.name??x.partnerId,x.type,x.sku??'',x.sku?stockLabel(x.sku):'',x.size??'',x.qty??'',x.unit??'',x.amount??'',x.note,x.actor])]);
 return <section className="oc-wrap">
  <div className="oc-head"><div><h2>Consignație și decontări</h2><p>Evidența mărfurilor cedate spre realizare, a vânzărilor, retururilor și încasărilor.</p></div><button type="button" className="oc-secondary" onClick={exportRows}><ArrowDownToLine size={17}/> Export CSV</button></div>
  <div className="oc-warning"><FileText size={19}/><span><strong>DEMO · Expediere în două etape.</strong> Expedierea scade stocul central și rămâne în tranzit; doar recepția confirmată mărește stocul partenerului. Retururile completează stocul central; vânzările partenerului nu îl scad a doua oară. Datele sunt stocate local, fără sincronizare sau garanții tranzacționale. Plățile nu sunt verificate bancar; nu se emit documente fiscale.</span></div>
  <div className="oc-partner-notifications"><span><strong>Notificări partener (simulare)</strong><small>Previzualizare din contul administratorului; partenerul nu primește încă notificări de pe alt dispozitiv.</small></span><NotificationCenter preview alerts={partnerAlerts.filter(a=>a.audience===`partner:${activePartner}`)} onRead={ids=>onReadPartnerAlert?.(ids)} onOpen={a=>{if(a.documentId){setActDoc(a.documentId);setScreen('history')}}}/></div>
  <div className="oc-toolbar"><label>Partener B2B<select value={activePartner} onChange={e=>{setActivePartner(e.target.value);setDraft([]);setScreen('summary');reset()}}>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><div className="oc-actions">{(['summary','dispatch','receipt','sale','return','payment','history'] as const).map(x=><button type="button" key={x} className={screen===x?'oc-active':''} onClick={()=>{setScreen(x);setError('')}}>{({summary:'Situație',dispatch:'Expediere',receipt:'Recepții',sale:'Vânzare',return:'Retur',payment:'Încasare',history:'Jurnal'} as const)[x]}</button>)}</div></div>
  {!selected?<div className="oc-empty">Adăugați mai întâi un partener în secțiunea Parteneri B2B.</div>:<>
   <div className="oc-transit-note"><strong>În tranzit: {pendingDocuments.reduce((n,d)=>n+d.sent.reduce((a,e)=>a+(e.qty??0),0),0)} buc. / {pendingDocuments.length} documente.</strong> Bunurile expediate nu sunt încă disponibile pentru vânzare la partener.</div><div className="oc-metrics"><div><span>Marfă expediată · cumul</span><strong>{money(delivered)}</strong></div><div><span>Vândut de partener</span><strong>{money(sold)}</strong></div><div><span>Încasat</span><strong>{money(paid)}</strong></div><div><span>Datorie pentru vânzări</span><strong className={debt>0?'oc-red':''}>{money(debt)}</strong></div><div><span>Valoare stoc la partener*</span><strong>{money(remaining)}</strong></div></div>
   <p className="oc-hint">*Valoare orientativă, calculată la prețul ultimei predări pentru fiecare SKU / mărime. Prețurile și reducerile istorice din documentele anterioare nu se recalculează. Retururi înregistrate: {money(returns)}.</p>
   {screen==='summary'&&<div className="oc-card"><h3><ClipboardList size={20}/> Stocul fizic la partener — pe SKU, mărime și parte</h3><div className="oc-scroll"><table><thead><tr><th>SKU</th><th>Denumire</th><th>Mărime</th><th>Rămas la partener</th><th>Valoare estimată</th></tr></thead><tbody>{grouped.length?grouped.map(x=><tr key={x.sku+x.size}><td><b>{x.sku}</b></td><td>{stockLabel(x.sku)}</td><td>{x.size}</td><td>{x.quantity} buc.</td><td>{money(x.quantity*x.cost)}</td></tr>):<tr><td colSpan={5}>Nu există mărfuri înregistrate la partener.</td></tr>}</tbody></table></div><p className="oc-hint">O expediere nu înseamnă recepție și nici datorie. Datoria este calculată numai din vânzările declarate minus plățile înregistrate.</p></div>}
   {screen==='receipt'&&<div className="oc-card"><h3><PackageCheck size={20}/> Recepții în așteptare</h3><p className="oc-hint">Înregistrați recepția numai după confirmarea fizică a bunurilor, pe baza actului semnat de partener. Confirmarea este efectuată de administrator în această versiune DEMO; partenerul nu este autentificat.</p>{pendingDocuments.length===0?<div className="oc-empty">Nu există expediții în așteptarea recepției pentru acest partener.</div>:pendingDocuments.map(d=><div key={d.doc} className="oc-pending"><div><strong>{d.doc} · În tranzit</strong><small>{date(d.sent[0].at)} · {d.sent.reduce((n,e)=>n+(e.qty??0),0)} buc. · {money(d.sent.reduce((n,e)=>n+(e.qty??0)*(e.unit??0),0))}</small><ul>{d.sent.map(e=><li key={e.id}>{e.sku} / {e.size} — {e.qty} buc.</li>)}</ul></div><div className="oc-pending-actions"><button type="button" className="oc-secondary" onClick={()=>setActDoc(d.doc)}><FileText size={16}/> Deschide actul</button><button type="button" className="oc-primary" onClick={()=>{if(window.confirm('Confirmați că partenerul a primit toate produsele din documentul '+d.doc+'?'))confirmReceipt(d.doc)}}><CheckCircle2 size={16}/> Confirmă recepția integrală</button></div></div>)}</div>}
   {screen==='dispatch'&&<div className="oc-card">
    <h3><Plus size={20}/> Document nou de predare în consignație</h3>
    <p className="oc-hint">Puteți adăuga în aceeași predare mai multe SKU. După fiecare produs, selectați alt SKU din listă și introduceți cantitățile acestuia. Selectați produsul și vedeți exact ce mărimi sunt în depozitul central. Puteți introduce mai multe cantități într-o singură operațiune. Prețul sugerat = retail − reducerea partenerului ({selected.discount}%).</p>
    <div className="oc-form-grid">
     <label>Produs / SKU<select value={sku} onChange={e=>{setSku(e.target.value);setSize(variantOptions(e.target.value,products.find(p=>p.id===e.target.value)?.sizes??['Universal'])[0]??'Universal');setUnit('');setBatchQty({});setError('')}}>{products.map(p=><option key={p.id} value={p.id}>{p.id} · {p.nameRo}</option>)}</select></label>
     <label>Preț predare / buc. (MDL)<input type="number" min="0" step="0.01" placeholder={suggested.toFixed(2)} value={unit} onChange={e=>setUnit(e.target.value)}/></label>
    </div>
    <div className="oc-stock-panel">
     <div className="oc-stock-heading"><div><strong>Stoc în depozitul central — {sku}</strong><small>Disponibilul este scăzut cu produsele introduse deja în documentul de predare.</small></div><span className="oc-stock-total">{hasAssignedStock?availableTotal+' buc. disponibile':'Stoc pe mărimi neconfigurat'}</span></div>
     {!hasAssignedStock?<div className="oc-stock-unallocated"><strong>Stoc total fără distribuție: {centralItem?.stock??0} buc.</strong><p>Nu știm ce mărimi sunt efectiv disponibile. Pentru siguranță, predarea este blocată până când introduceți cantitățile reale pentru fiecare mărime.</p><button type="button" className="oc-secondary" onClick={()=>onEditCentralStock(sku)}>Configurează stocul pe mărimi</button></div>:<>
      <div className="oc-stock-grid">{sizes.map(s=>{const physical=availableCentral?availableCentral(sku,s):variantPhysical(centralItem,sku,s);const inDraft=draftForSize(s);const free=availableForSize(s);return <label className={'oc-stock-size '+(free===0?'oc-stock-zero':'')} key={s}><span className="oc-stock-name">Mărime {s}</span><span className="oc-stock-number">{physical} buc.</span><span className="oc-stock-meta">În document: {inDraft} · Rămas: <b>{free}</b></span><span className="oc-stock-input-label">De predat</span><input type="number" inputMode="numeric" step="1" min="0" max={free} placeholder="0" disabled={free===0} value={batchQty[s]??''} onChange={e=>setBatchQty(prev=>({...prev,[s]:e.target.value}))}/></label>})}</div>
      <p className="oc-hint">Cantitățile afișate sunt cele înregistrate pe mărimi în gestiunea locală. Rezervele care nu sunt deja scăzute din stoc trebuie verificate înainte de confirmarea predării.</p>
      <button className="oc-secondary" onClick={addBatch} type="button"><Plus size={16}/> Adaugă mărimile selectate în document</button>
     </>}
    </div>
    <div className="oc-draft-hint"><strong>Specificația documentului · {draft.length} poziții / {new Set(draft.map(x=>x.sku)).size} SKU</strong><span>Ai adăugat un produs? Alege următorul SKU de mai sus; liniile existente rămân în document.</span></div>
    <div className="oc-scroll"><table><thead><tr><th>Produs</th><th>Mărime</th><th>Cant.</th><th>Preț</th><th>Total</th><th></th></tr></thead><tbody>{draft.length?draft.map((x,i)=><tr key={i}><td>{x.sku} · {stockLabel(x.sku)}</td><td>{x.size}</td><td>{x.qty}</td><td>{money(Number(x.unit))}</td><td>{money(Number(x.unit)*Number(x.qty))}</td><td><button type="button" className="oc-icon" aria-label="Elimină" onClick={()=>setDraft(p=>p.filter((_,j)=>j!==i))}><Trash2 size={16}/></button></td></tr>):<tr><td colSpan={6}>Nicio poziție adăugată.</td></tr>}</tbody></table></div>
    <p className="oc-total">Total predare: <strong>{money(draft.reduce((n,x)=>n+Number(x.qty)*Number(x.unit),0))}</strong></p><label className="oc-full">Observații / nr. act fizic<textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Ex.: Act predare-primire nr. 12; predat curierului..."/></label><div className="oc-act-buttons"><button className="oc-secondary" type="button" onClick={()=>setActDoc('DRAFT')} disabled={!draft.length}><Eye size={17}/> Previzualizează actul</button><button className="oc-primary" type="button" onClick={dispatch} disabled={!draft.length}><CheckCircle2 size={17}/> Expediază către partener și generează actul</button></div>
   </div>}
   {(screen==='sale'||screen==='return')&&<div className="oc-card"><h3>{screen==='sale'?<ShoppingBag size={20}/>:<RotateCcw size={20}/>} {screen==='sale'?'Vânzare declarată de partener':'Retur de la partener'}</h3><p className="oc-hint">Selectați doar bunuri înregistrate anterior la acest partener. Cantitatea nu poate depăși stocul rămas.</p><div className="oc-form-grid"><label>Produs / SKU<select value={sku} onChange={e=>{setSku(e.target.value);setSize(variantOptions(e.target.value,products.find(p=>p.id===e.target.value)?.sizes??['Universal'])[0]??'Universal');setUnit('')}}>{products.map(p=><option key={p.id} value={p.id}>{p.id} · {p.nameRo}</option>)}</select></label><label>Mărime<select value={currentSize} onChange={e=>setSize(e.target.value)}>{sizes.map(s=><option key={s}>{s}</option>)}</select></label><label>Cantitate (disponibil: {quantities(entries,activePartner,sku,currentSize)})<input type="number" min="1" step="1" value={qty} onChange={e=>setQty(e.target.value)}/></label>{screen==='sale'&&<label>Preț contractual / buc. (MDL)<input type="number" min="0" step="0.01" placeholder={suggested.toFixed(2)} value={unit} onChange={e=>setUnit(e.target.value)}/></label>}</div><label className="oc-full">Observații<textarea value={notes} onChange={e=>setNotes(e.target.value)}/></label><button type="button" className="oc-primary" onClick={()=>applyMovement(screen)}>{screen==='sale'?<ShoppingBag size={17}/>:<RotateCcw size={17}/>} {screen==='sale'?'Înregistrează vânzarea':'Înregistrează returul'}</button></div>}
   {screen==='payment'&&<div className="oc-card"><h3><HandCoins size={20}/> Încasare de la partener</h3><p>Sold de încasat: <strong>{money(debt)}</strong></p><label className="oc-full">Sumă primită, MDL<input type="number" step="0.01" min="0.01" max={Math.max(0,debt)} value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00"/></label><label className="oc-full">Referință bancară / data / observații<textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Introduceți referința plății confirmate în bancă"/></label><button type="button" className="oc-primary" disabled={debt<=0} onClick={makePayment}><Wallet size={17}/> Înregistrează încasarea</button><p className="oc-hint">Înregistrați doar plățile deja verificate. Această acțiune nu interoghează banca.</p></div>}
   {screen==='history'&&<div className="oc-card"><h3><FileText size={20}/> Registrul de operațiuni</h3>{lastDoc&&<p className="oc-success">Expedierea {lastDoc} este în tranzit până la confirmarea recepției. Actul poate fi imprimat sau salvat PDF.</p>}{dispatchDocuments.length>0&&<div className="oc-doc-list"><strong>Acte de predare — {selected.name}</strong><div>{dispatchDocuments.map(doc=><button key={doc} type="button" className="oc-secondary" onClick={()=>setActDoc(doc)}><FileText size={16}/> {doc} · Deschide actul</button>)}</div></div>}<div className="oc-dates"><label>De la<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Până la<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div><div className="oc-scroll"><table><thead><tr><th>Document</th><th>Data</th><th>Tip</th><th>Produs</th><th>Mărime</th><th>Cant.</th><th>Valoare</th><th>Operator</th></tr></thead><tbody>{filtered.length?filtered.map(x=><tr key={x.id}><td><b>{x.doc}</b></td><td>{date(x.at)}</td><td>{({dispatch:'Predare veche (primită)',shipment:'Expediere în tranzit',receipt:'Recepție confirmată',sale:'Vânzare',return:'Retur',payment:'Încasare'} as const)[x.type]}</td><td>{x.sku??'—'}</td><td>{x.size??'—'}</td><td>{x.qty??'—'}</td><td>{money(x.type==='payment'?(x.amount??0):(x.qty??0)*(x.unit??0))}</td><td>{x.actor}</td></tr>):<tr><td colSpan={8}>Nu sunt operațiuni în perioada aleasă.</td></tr>}</tbody></table></div></div>}
   {actDoc&&<div className="oc-act-overlay" role="dialog" aria-modal="true" aria-label="Act de predare-primire">
    <div className="oc-act-dialog"><div className="oc-act-tools"><strong>{actDoc==='DRAFT'?'Previzualizare — document neînregistrat':'Act de predare-primire '+actDoc}</strong><div><button type="button" className="oc-secondary" onClick={()=>window.print()}><Printer size={16}/> Imprimă / Salvează PDF</button><button type="button" className="oc-secondary" onClick={()=>setActDoc(null)}>Închide</button></div></div>
     <article className="oc-act-paper" id="oc-act-paper">
      <header className="oc-act-header"><div><div className="oc-act-brand">ORTO<span>MED</span></div><small>ORTOMED PLUS S.R.L.</small></div><div><h2>ACT DE PREDARE-PRIMIRE</h2><p>Document nr. <strong>{actDoc==='DRAFT'?'PROIECT':actDoc}</strong></p><p>Data: {actEntries[0]?date(actEntries[0].at):'—'}</p></div></header>
      {actDoc==='DRAFT'&&<div className="oc-act-draft">PROIECT — operațiunea nu a fost înregistrată</div>}
      <div className="oc-act-parties"><div><b>Predător</b><strong>ORTOMED PLUS S.R.L.</strong><span>IDNO: ____________________</span><span>Reprezentant: ____________________</span></div><div><b>Primitor / Partener</b><strong>{selected.name}</strong><span>IDNO: ____________________</span><span>Reprezentant: ____________________</span></div></div>
      <p>Prin prezentul act, părțile consemnează predarea următoarelor bunuri spre realizare, conform condițiilor contractuale convenite:</p>
      <table className="oc-act-table"><thead><tr><th>Nr.</th><th>Cod / produs</th><th>Mărime</th><th>Cant.</th><th>Preț unitar (MDL)</th><th>Total (MDL)</th></tr></thead><tbody>{actEntries.map((e,i)=><tr key={e.id}><td>{i+1}</td><td><strong>{e.sku}</strong><div>{e.sku?stockLabel(e.sku):''}</div></td><td>{e.size}</td><td>{e.qty}</td><td>{money(e.unit??0)}</td><td>{money((e.qty??0)*(e.unit??0))}</td></tr>)}</tbody></table>
      <div className="oc-act-totals"><b>Total: {actQty} buc.</b><b>Valoarea totală: {money(actTotal)}</b></div>
      {actEntries[0]?.note&&<p className="oc-act-note"><b>Observații:</b> {actEntries[0].note}</p>}
      <p className="oc-act-disclaimer">Document de expediere; semnătura nu este înregistrată automat în sistem. Document de evidență a predării în consignație; nu este factură fiscală, e-Factura sau dovadă de plată. Recepția fizică se confirmă prin semnătura părților.</p>
      <div className="oc-act-signatures"><div><b>Predător</b><p>Nume: ________________________</p><p>Semnătură: ____________________</p><p>Data: __________________________</p></div><div><b>Primitor</b><p>Nume: ________________________</p><p>Semnătură: ____________________</p><p>Data: __________________________</p></div></div>
     </article>
    </div>
   </div>}
   {error&&<div role="alert" className="oc-error">{error}</div>}
   <div className="oc-foot"><span><CheckCircle2 size={17}/> Operațiunile nu pot fi șterse din interfață: corectați cu o înregistrare de retur sau o operațiune de compensare documentată.</span><span>Date locale · fără sincronizare între dispozitive</span></div>
  </>}
 </section>
}
