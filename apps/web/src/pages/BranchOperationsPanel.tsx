import {useEffect,useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {CheckCircle2,ClipboardList,PackageCheck,ShoppingCart,Store,Truck,ShieldAlert,ArrowLeftRight} from 'lucide-react';
import {products} from '../data/products';
import {variantOptions} from '../store/stockVariantOptions';
import MedicalSaleComposer from './MedicalSaleComposer';
import CashRegisterPanel from './CashRegisterPanel';
import type {CashShift,CashMovement} from './CashRegisterPanel';
import type {BranchWarehouse,WarehouseTransfer,WarehouseStockItem} from './WarehousesPanel';
import './BranchOperationsPanel.css';

export type BranchSale={id:string;warehouseId:string;sku:string;size:string;qty:number;unitPrice:number;payment:'cash'|'card'|'transfer';at:string;employeeId:string;employeeName:string;comment:string;receiptId?:string;doctorId?:string;doctorName?:string;consultantRatePercent?:number|null;consultantGrossVariable?:number|null;returnOf?:string;returnReason?:string};
type OnlineOrder={buyer?:{contactName:string;phone:string;city:string;address:string;comment:string};id:string;assignedWarehouseId?:string;status:string;fulfillmentStatus?:'assigned'|'preparing'|'delivered';fulfillmentLines?:{id:string;size:string;qty:number}[];lines:{id:string;qty:number;unit:number}[]};
type Props={cashShifts:CashShift[];cashMovements:CashMovement[];onOpenCashShift:(shift:CashShift)=>string|null;onCloseCashShift:(id:string,counted:number,note:string)=>string|null;onCashMovement:(movement:CashMovement)=>string|null;onlineOrders:OnlineOrder[];onOnlineOrderStatus:(id:string,next:'preparing'|'delivered')=>string|null;warehouses:BranchWarehouse[];transfers:WarehouseTransfer[];items:WarehouseStockItem[];sales:BranchSale[];warehouseId:string;employeeId:string;employeeName:string;canChooseWarehouse:boolean;onWarehouseChange:(id:string)=>void;onReceiveBatch:(ids:string[])=>void;onRecordSale:(sale:BranchSale)=>string|null;onRecordMedicalSale:(sales:BranchSale[])=>string|null;onCustomerReturn:(saleId:string,qty:number,reason:string)=>string|null;onReturnToCentral:(lines:WarehouseTransfer[])=>string|null;centralStock:(sku:string,size:string)=>number;centralReserved:(sku:string,size:string)=>number};
const money=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
const integer=(v:string)=>/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))&&Number(v)>0&&Number(v)<=999999;
export default function BranchOperationsPanel({cashShifts,cashMovements,onOpenCashShift,onCloseCashShift,onCashMovement,warehouses,transfers,sales,warehouseId,employeeId,employeeName,canChooseWarehouse,onWarehouseChange,onReceiveBatch,onRecordSale,onRecordMedicalSale,onCustomerReturn,onlineOrders,onOnlineOrderStatus,onReturnToCentral,centralStock,centralReserved}:Props){
 const shiftIsOpen=cashShifts.some(shift=>shift.warehouseId===warehouseId&&!shift.closedAt);
 const [medicalMode,setMedicalMode]=useState(false);
 const [returnSaleId,setReturnSaleId]=useState('');const [returnCustomerQty,setReturnCustomerQty]=useState('1');const [returnCustomerReason,setReturnCustomerReason]=useState('');
 const [tab,setTab]=useState<'receipts'|'sales'|'stock'|'history'|'online'|'returns'|'customerReturns'|'cash'>('receipts');
 const [sku,setSku]=useState(products[0]?.id??'');const [size,setSize]=useState('');const [qty,setQty]=useState('1');
 const [returnSku,setReturnSku]=useState(products[0]?.id??'');
 const [returnAmounts,setReturnAmounts]=useState<Record<string,string>>({});
 const [returnNote,setReturnNote]=useState('');
 const [payment,setPayment]=useState<BranchSale['payment']>('cash');const [comment,setComment]=useState('');const [message,setMessage]=useState('');const [error,setError]=useState('');
 const isCentral=warehouseId==='central';
 const branch=isCentral?{id:'central',name:'ORTOMED — Depozit central / magazin principal',city:'Bălți',active:true}:warehouses.find(w=>w.id===warehouseId&&w.active);
 useEffect(()=>{if(isCentral&&(tab==='receipts'||tab==='returns'||tab==='online'))setTab('sales');},[isCentral,tab]);
 const pending=useMemo(()=>transfers.filter(t=>t.to===warehouseId&&t.status==='in_transit'),[transfers,warehouseId]);
 const pendingGroups=useMemo(()=>{const groups=new Map<string,WarehouseTransfer[]>();for(const t of pending){const key=t.documentId??t.id;groups.set(key,[...(groups.get(key)??[]),t]);}return [...groups.entries()].reverse()},[pending]);
 const stock=(p:string,s:string)=>{
  if(isCentral)return centralStock(p,s);
  const received=transfers.reduce((n,t)=>n+(t.to===warehouseId&&t.sku===p&&t.size===s&&t.status==='received'?t.qty:0),0);
  const sent=transfers.reduce((n,t)=>n+(t.from===warehouseId&&t.sku===p&&t.size===s?t.qty:0),0);
  const sold=sales.reduce((n,t)=>n+(t.warehouseId===warehouseId&&t.sku===p&&t.size===s?t.qty:0),0);
  const onlineUsed=onlineOrders.filter(o=>o.fulfillmentStatus==='delivered').reduce((n,o)=>n+(o.fulfillmentLines??[]).reduce((v,l)=>v+(l.id===p&&l.size===s?l.qty:0),0),0);
  return Math.max(0,received-sent-sold-onlineUsed);
 };
 const selected=products.find(p=>p.id===sku);
 const sizeOptions=variantOptions(sku,selected?.sizes??[]);
 const chosenSize=sizeOptions.includes(size)?size:(sizeOptions[0]??'');
 const reserved=isCentral?centralReserved(sku,chosenSize):onlineOrders.filter(o=>o.fulfillmentStatus!=='delivered').reduce((n,o)=>n+(o.fulfillmentLines??[]).reduce((v,l)=>v+(l.id===sku&&l.size===chosenSize?l.qty:0),0),0);
 const available=Math.max(0,stock(sku,chosenSize)-reserved);
 const returnProduct=products.find(p=>p.id===returnSku);
 const reservedFor=(p:string,s:string)=>isCentral?centralReserved(p,s):onlineOrders.filter(o=>o.fulfillmentStatus!=='delivered').reduce((n,o)=>n+(o.fulfillmentLines??[]).reduce((v,l)=>v+(l.id===p&&l.size===s?l.qty:0),0),0);
 const freeForReturn=(p:string,s:string)=>Math.max(0,stock(p,s)-reservedFor(p,s));
 const returnSizes=variantOptions(returnSku,returnProduct?.sizes??[]);
 const selectedReturnSizes=returnSizes.filter(size=>returnAmounts[size]!==undefined&&returnAmounts[size].trim()!==''&&Number(returnAmounts[size])>0);
 const invalidReturn=returnSizes.some(size=>{const value=returnAmounts[size]??'';return value.trim()!==''&&(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)>999999||Number(value)>freeForReturn(returnSku,size));});
 const returnQty=selectedReturnSizes.reduce((n,size)=>n+Number(returnAmounts[size]),0);
 const stockLines=products.flatMap(p=>variantOptions(p.id,p.sizes).map(s=>({sku:p.id,name:p.nameRo,size:s,qty:stock(p.id,s)})));
 const localSales=sales.filter(s=>s.warehouseId===warehouseId);
 const originals=localSales.filter(s=>!s.returnOf&&s.qty>0);
 const returnable=originals.map(s=>({...s,remaining:s.qty+localSales.filter(r=>r.returnOf===s.id).reduce((n,r)=>n+r.qty,0)})).filter(s=>s.remaining>0);
 const chosenReturn=returnable.find(s=>s.id===returnSaleId);
 const submitCustomerReturn=(event:FormEvent)=>{event.preventDefault();setError('');setMessage('');
  if(!chosenReturn){setError('Selectați o vânzare cu produse nereturnate.');return;}
  if(!integer(returnCustomerQty)||Number(returnCustomerQty)>chosenReturn.remaining){setError('Cantitatea depășește numărul de articole nereturnate.');return;}
  const reason=returnCustomerReason.trim();if(reason.length<5){setError('Introduceți motivul returului (minimum 5 caractere).');return;}
  if(!window.confirm(`Confirmați returul a ${returnCustomerQty} buc. din ${chosenReturn.receiptId??chosenReturn.id}? Produsele trebuie verificate fizic și să fie apte pentru revânzare.`))return;
  const failure=onCustomerReturn(chosenReturn.id,Number(returnCustomerQty),reason);
  if(failure){setError(failure);return;}
  setReturnSaleId('');setReturnCustomerQty('1');setReturnCustomerReason('');setMessage('Retur client înregistrat. Stocul și vânzarea netă au fost corectate (DEMO).');
 };
 const totalSales=localSales.reduce((n,s)=>n+s.qty*s.unitPrice,0);
 const changeBranch=(v:string)=>{onWarehouseChange(v);if(v==='central')setTab('sales');setMessage('');setError('');};
 const confirmReceipt=(document:string,lines:WarehouseTransfer[])=>{
  const count=lines.reduce((n,t)=>n+t.qty,0);
  if(!window.confirm('Confirmați că ați primit fizic '+count+' buc. din transferul '+document+'?'))return;
  onReceiveBatch(lines.map(t=>t.id));setMessage('Recepție înregistrată: '+document+' · '+count+' buc. (DEMO).');setError('');
 };
 const submitReturn=(event:FormEvent)=>{
   event.preventDefault();setMessage('');setError('');
   if(!branch){setError('Filiala nu este disponibilă.');return;}
   if(!returnProduct||selectedReturnSizes.length===0||invalidReturn){setError('Verificați cantitățile și stocul disponibil pentru fiecare mărime.');return;}
   const documentId='TR-'+Date.now();const sentAt=new Date().toISOString();
   const lines:WarehouseTransfer[]=selectedReturnSizes.map((size,index)=>({id:documentId+'-'+String(index+1).padStart(2,'0'),documentId,from:warehouseId,to:'central',sku:returnSku,size,qty:Number(returnAmounts[size]),status:'in_transit',sentAt,note:returnNote.trim(),recipient:'ORTOMED Bălți — Depozit central'}));
   if(!window.confirm('Expediați '+returnQty+' buc. din '+branch.name+' către depozitul central Bălți? Acestea vor fi scoase din stocul disponibil și marcate În tranzit.'))return;
   const problem=onReturnToCentral(lines);
   if(problem){setError(problem);return;}
   setReturnAmounts({});setReturnNote('');setMessage('Retur expediat: '+documentId+' · '+returnQty+' buc. către ORTOMED Bălți (DEMO).');
 };
 const submitSale=(event:FormEvent)=>{event.preventDefault();setMessage('');setError('');
  if(!branch){setError('Selectați o locație activă.');return;}
  if(!integer(qty)){setError('Introduceți o cantitate întreagă pozitivă.');return;}
  if(Number(qty)>available){setError('Stoc insuficient. Sunt disponibile '+available+' buc. pentru mărimea '+chosenSize+'.');return;}
  if(!selected||!chosenSize){setError('Selectați produsul și mărimea.');return;}
  const transaction:BranchSale={id:'SALE-'+Date.now()+'-'+Math.random().toString(36).slice(2,6),warehouseId,sku,size:chosenSize,qty:Number(qty),unitPrice:selected.price,payment,at:new Date().toISOString(),employeeId,employeeName,comment:comment.trim()};
  const failure=onRecordSale(transaction);if(failure){setError(failure);return;}
  setMessage('Vânzare înregistrată (DEMO): '+transaction.qty+' × '+selected.id+'/'+chosenSize+' · '+money(transaction.qty*transaction.unitPrice));setQty('1');setComment('');
 };
 return <section className="ob-root">
  <div className="ob-title"><div><h2><Store size={24}/> Operațiuni filială</h2><p>Recepții de la curier, vânzări în magazin și stocuri pe mărimi. Aceasta este o simulare locală.</p></div><span className="ob-demo">DEMO · fără acces securizat</span></div>
  <div className="ob-location"><label>Locația de lucru<select value={branch?.id??''} onChange={e=>changeBranch(e.target.value)} disabled={!canChooseWarehouse}><option value="">Selectați locația</option>{canChooseWarehouse&&<option value="central">ORTOMED — Depozit central / magazin principal — Bălți</option>}{warehouses.filter(w=>w.active).map(w=><option key={w.id} value={w.id}>{w.name} — {w.city}</option>)}</select></label><div><strong>Operator: {employeeName}</strong><small>Operatorul și filiala sunt simulate; autentificarea va fi validată de server</small></div></div>
  {!branch?<div className="ob-empty">Selectați depozitul central ORTOMED sau o filială activă.</div>:<>
   <div className="ob-stats"><div><Truck size={20}/><strong>{pendingGroups.length}</strong><small>Transferuri de recepționat</small></div><div><PackageCheck size={20}/><strong>{stockLines.reduce((n,s)=>n+s.qty,0)}</strong><small>Produse în filială</small></div><div><ShoppingCart size={20}/><strong>{localSales.reduce((n,s)=>n+s.qty,0)}</strong><small>Bucăți vândute (DEMO)</small></div><div><ClipboardList size={20}/><strong>{money(totalSales)}</strong><small>Vânzări înregistrate</small></div></div>
   <div className="ob-tabs">{!isCentral&&<button className={tab==='online'?'active':''} onClick={()=>setTab('online')}>Comenzi online ({onlineOrders.filter(o=>o.fulfillmentStatus!=='delivered').length})</button>}{!isCentral&&<button className={tab==='receipts'?'active':''} onClick={()=>setTab('receipts')}>Recepții ({pendingGroups.length})</button>}<button className={tab==='sales'?'active':''} onClick={()=>setTab('sales')}>Vânzare în magazin</button><button className={tab==='stock'?'active':''} onClick={()=>setTab('stock')}>Stoc locație</button><button className={tab==='history'?'active':''} onClick={()=>setTab('history')}>Istoric vânzări</button><button className={tab==='customerReturns'?'active':''} onClick={()=>setTab('customerReturns')}>Retur client</button><button className={tab==='cash'?'active':''} onClick={()=>setTab('cash')}>Casă și ture</button>{!isCentral&&<button className={tab==='returns'?'active':''} onClick={()=>setTab('returns')}>Retur către depozitul central</button>}</div>
   {message&&<div role="status" className="ob-success"><CheckCircle2 size={18}/>{message}</div>}{error&&<div role="alert" className="ob-error"><ShieldAlert size={18}/>{error}</div>}
   {!shiftIsOpen&&tab!=='cash'&&<div className="ob-box" role="alert" style={{border:'1px solid #d6a14d',padding:16,marginBottom:12}}><strong>Casa este închisă pentru această locație.</strong><p>Deschideți tura înainte de vânzări și procesarea comenzilor. Stocurile, recepțiile și istoricul rămân disponibile.</p><button type="button" className="ob-primary" onClick={()=>setTab('cash')}>Deschide tura de casă</button></div>}
   {tab==='online'&&<div className="ob-box"><h3>Comenzi online alocate acestei filiale</h3><p>Doar Administrator atribuie comenzile online. Filiala verifică produsele, le pregătește și confirmă predarea. Comenzile neatribuite rămân exclusiv la sediul central.</p>{onlineOrders.length===0?<div className="ob-empty">Nu sunt comenzi online alocate acestei filiale.</div>:onlineOrders.map(o=><div className="ob-receipt" key={o.id}><header><strong>{o.id}</strong><span>{o.fulfillmentStatus==='assigned'?'Alocată':o.fulfillmentStatus==='preparing'?'În pregătire':'Predată clientului'}</span></header><div className="ob-line"><b>SKU</b><b>Mărime</b><b>Cantitate</b></div>{(o.fulfillmentLines??[]).map((l,i)=><div className="ob-line" key={i}><span>{l.id}</span><span>{l.size}</span><b>{l.qty} buc.</b></div>)}<p className="ob-order-address"><b>Destinatar:</b> {o.buyer?.contactName??'Necompletat'} · <b>Telefon:</b> {o.buyer?.phone??'Necompletat'}<br/><b>Livrare:</b> {o.buyer?.city??'—'}, {o.buyer?.address??'—'}<br/><b>Comentariu:</b> {o.buyer?.comment??'—'}</p><footer><span>Total: <b>{o.lines.reduce((n,l)=>n+l.qty,0)} buc.</b></span><div className="ob-order-buttons">{shiftIsOpen&&o.fulfillmentStatus==='assigned'&&<button type="button" className="ob-primary" onClick={()=>{const problem=onOnlineOrderStatus(o.id,'preparing');if(problem)setError(problem);else{setMessage('Pregătire înregistrată: '+o.id);setError('')}}}>Începe pregătirea</button>}{shiftIsOpen&&o.fulfillmentStatus==='preparing'&&<button type="button" className="ob-primary" onClick={()=>{if(!window.confirm('Confirmați predarea fizică către client a comenzii '+o.id+'?'))return;const problem=onOnlineOrderStatus(o.id,'delivered');if(problem)setError(problem);else{setMessage('Comandă predată: '+o.id);setError('')}}}>Confirmă predarea</button>}</div></footer></div>)}</div>}
   {tab==='receipts'&&<div className="ob-box"><h3>Expedieri în tranzit către {branch.name}</h3><p>Verificați fizic produsele și mărimile înainte de a confirma. Până la recepție, ele nu apar ca stoc disponibil.</p>{pendingGroups.length===0?<div className="ob-empty">Nu există transferuri în așteptarea recepției.</div>:pendingGroups.map(([id,lines])=><div className="ob-receipt" key={id}><header><strong>{id}</strong><span>Trimis: {new Date(lines[0].sentAt).toLocaleString('ro-MD')}</span></header><div className="ob-line"><b>SKU</b><b>Mărime</b><b>Cantitate</b></div>{lines.map(line=><div className="ob-line" key={line.id}><span>{line.sku}</span><span>{line.size}</span><b>{line.qty} buc.</b></div>)}<footer><span>Total: <b>{lines.reduce((n,l)=>n+l.qty,0)} buc.</b></span><button type="button" className="ob-primary" onClick={()=>confirmReceipt(id,lines)}><PackageCheck size={17}/> Confirmă recepția tuturor</button></footer></div>)}</div>}
   {tab==='sales'&&(shiftIsOpen?<div className="ob-box"><h3>Înregistrează vânzare la ghișeu / magazin</h3><div className="msc-toggle"><button type="button" className={!medicalMode?'active':''} onClick={()=>setMedicalMode(false)}>Vânzare obișnuită</button><button type="button" className={medicalMode?'active':''} onClick={()=>setMedicalMode(true)}>Cu recomandarea medicului</button></div>{medicalMode?<MedicalSaleComposer warehouseId={warehouseId} employeeId={employeeId} employeeName={employeeName} freeStock={(id,variant)=>Math.max(0,stock(id,variant)-reservedFor(id,variant))} onSubmitBatch={onRecordMedicalSale}/>:<><p>Înregistrarea va scădea stocul local după SKU și mărime. Nu emite bon fiscal și nu procesează plăți reale.</p><form className="ob-form" onSubmit={submitSale}><label>Produs / SKU<select value={sku} onChange={e=>{setSku(e.target.value);setSize('');setError('')}}>{products.map(p=><option key={p.id} value={p.id}>{p.id} · {p.nameRo}</option>)}</select></label><label>Mărime<select value={chosenSize} onChange={e=>{setSize(e.target.value);setError('')}}>{sizeOptions.map(s=><option key={s} value={s}>{s} — disponibil {stock(sku,s)} buc.</option>)}</select></label><label>Cantitate<input required type="number" min="1" max="999999" step="1" value={qty} onChange={e=>setQty(e.target.value)}/></label><label>Metodă de plată<select value={payment} onChange={e=>setPayment(e.target.value as BranchSale['payment'])}><option value="cash">Numerar</option><option value="card">Card</option><option value="transfer">Transfer bancar</option></select></label><div className="ob-wide ob-summary">Stoc disponibil: <b>{available} buc.</b><span>Preț retail: <b>{money(selected?.price??0)}</b></span><span>Total: <b>{integer(qty)?money(Number(qty)*(selected?.price??0)):'—'}</b></span></div><label className="ob-wide">Observații (opțional)<textarea rows={2} maxLength={300} value={comment} onChange={e=>setComment(e.target.value)} placeholder="Număr bon / notă internă..."/></label><div className="ob-wide"><button className="ob-primary" type="submit" disabled={available<=0||!integer(qty)||Number(qty)>available}><ShoppingCart size={17}/> Înregistrează vânzarea (DEMO)</button></div></form></>}</div>:<div className="ob-box"><h3>Vânzările sunt blocate</h3><p>Deschideți tura în «Casă și ture» înainte de înregistrarea vânzărilor obișnuite sau cu recomandarea medicului.</p><button className="ob-primary" type="button" onClick={()=>setTab('cash')}>Deschide tura</button></div>)}
   {tab==='stock'&&<div className="ob-box"><h3>Stoc disponibil — {branch.name}</h3><div className="ob-table"><table><thead><tr><th>SKU</th><th>Produs</th><th>Mărime</th><th>Disponibil</th></tr></thead><tbody>{stockLines.filter(x=>x.qty>0).map(x=><tr key={x.sku+x.size}><td><b>{x.sku}</b></td><td>{x.name}</td><td>{x.size}</td><td><b>{x.qty} buc.</b></td></tr>)}</tbody></table></div>{stockLines.every(x=>x.qty===0)&&<p className="ob-empty">Niciun produs în stoc.</p>}</div>}
   {tab==='returns'&&<div className="ob-box">
     <h3><ArrowLeftRight size={22}/> Retur de marfă către depozitul central</h3>
     <p>Trimiteți din <strong>{branch.name}</strong> către <strong>ORTOMED Bălți — Depozit central</strong>. Puteți selecta mai multe mărimi ale aceluiași SKU într-un singur document. Produsele rezervate pentru comenzile online nu sunt disponibile pentru retur.</p>
     <form className="ob-return-form" onSubmit={submitReturn}>
       <label className="ob-return-product">Produs / SKU
         <select value={returnSku} onChange={e=>{setReturnSku(e.target.value);setReturnAmounts({});setError('')}}>
           {products.map(p=><option key={p.id} value={p.id}>{p.id} · {p.nameRo}</option>)}
         </select>
       </label>
       <div className="ob-return-table">
         <div className="ob-return-head"><span>Mărime</span><span>Stoc fizic</span><span>Rezervat</span><span>Disponibil</span><span>Cantitate de returnat</span></div>
         {returnSizes.map(size=><div className="ob-return-row" key={size}>
           <strong>{size}</strong><span>{stock(returnSku,size)} buc.</span><span>{reservedFor(returnSku,size)} buc.</span><b>{freeForReturn(returnSku,size)} buc.</b>
           <input type="number" min="0" max={freeForReturn(returnSku,size)} step="1" value={returnAmounts[size]??''} placeholder="0" aria-label={'Cantitate de returnat, mărimea '+size} onChange={e=>{setReturnAmounts(old=>({...old,[size]:e.target.value}));setError('')}}/>
         </div>)}
       </div>
       <label>Observații / curier (opțional)
         <textarea rows={2} maxLength={300} value={returnNote} onChange={e=>setReturnNote(e.target.value)} placeholder="Curier, număr colet, detalii de retur..."/>
       </label>
       <div className="ob-return-footer"><span>Total selectat: <b>{returnQty} buc.</b></span><button type="submit" className="ob-primary" disabled={returnQty===0||invalidReturn}><Truck size={17}/> Expediere retur către Bălți</button></div>
     </form>
     <div className="ob-return-info">După expediere, documentul apare ca „În tranzit”. Un administrator confirmă recepția în „Filiale și transferuri” selectând depozitul central. Până atunci, stocul nu este adăugat în Bălți.</div>
   </div>}
   {tab==='customerReturns'&&<div className="ob-box"><h3><ArrowLeftRight size={21}/> Retur client — {branch.name}</h3>
     <p>Returul se leagă de poziția vândută inițial. Se admit doar produse verificate, apte pentru revânzare. Retururile fără repunere în stoc necesită un flux separat de carantină.</p>
     <form className="ob-form" onSubmit={submitCustomerReturn}>
       <label className="ob-wide">Document / articol vândut<select required value={chosenReturn?.id??''} onChange={e=>{setReturnSaleId(e.target.value);setReturnCustomerQty('1')}}><option value="">Selectați vânzarea</option>{returnable.slice().reverse().map(s=><option value={s.id} key={s.id}>{s.receiptId??s.id} · {s.sku} / {s.size} · {s.remaining} buc. rămase{s.doctorId?' · recomandare medic':''}</option>)}</select></label>
       {chosenReturn&&<div className="ob-wide ob-summary">Preț inițial: {money(chosenReturn.unitPrice)} · Cantitate returnabilă: <b>{chosenReturn.remaining} buc.</b> · Returnare pe aceeași locație și variantă.</div>}
       <label>Cantitate<input type="number" min="1" max={chosenReturn?.remaining??1} step="1" required value={returnCustomerQty} onChange={e=>setReturnCustomerQty(e.target.value)}/></label>
       <label className="ob-wide">Motivul returului<textarea required minLength={5} maxLength={300} rows={2} value={returnCustomerReason} onChange={e=>setReturnCustomerReason(e.target.value)} placeholder="Motivul, verificarea produsului, referința bonului..."/></label>
       <div className="ob-wide"><button type="submit" className="ob-primary" disabled={!chosenReturn||!integer(returnCustomerQty)||Number(returnCustomerQty)>(chosenReturn?.remaining??0)||returnCustomerReason.trim().length<5}>Înregistrează retur client (DEMO)</button></div>
     </form>
     <p className="ob-return-info">Se înregistrează o operațiune negativă cu data returului. Sumele asociate medicului se corectează în perioada returului. Nu se execută restituiri bancare, bonuri fiscale sau operațiuni de casă reale.</p>
   </div>}
   {tab==='cash'&&<CashRegisterPanel warehouseId={warehouseId} warehouseName={branch.name} operator={employeeName} sales={sales} shifts={cashShifts} movements={cashMovements} onOpen={onOpenCashShift} onClose={onCloseCashShift} onMovement={onCashMovement}/>}
   {tab==='history'&&<div className="ob-box"><h3>Vânzări fizice — {branch.name}</h3><div className="ob-table"><table><thead><tr><th>Data</th><th>Operator</th><th>SKU / mărime</th><th>Medic / document</th><th>Buc.</th><th>Plată</th><th>Total</th></tr></thead><tbody>{[...localSales].reverse().map(s=><tr key={s.id}><td>{new Date(s.at).toLocaleString('ro-MD')}</td><td>{s.employeeName}</td><td>{s.sku} / {s.size}</td><td>{s.doctorId?(s.doctorName??s.doctorId)+" · "+(s.receiptId??s.id):"—"}</td><td>{s.returnOf?`Retur ${s.qty}`:s.qty}</td><td>{s.payment}{s.returnOf&&<small>Retur din {s.returnOf}</small>}</td><td><b>{money(s.qty*s.unitPrice)}</b></td></tr>)}</tbody></table></div>{localSales.length===0&&<p className="ob-empty">Nu au fost înregistrate vânzări.</p>}</div>}
  </>}
 </section>
}
