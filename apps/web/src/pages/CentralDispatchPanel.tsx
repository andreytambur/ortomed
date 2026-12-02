import {useMemo,useState} from 'react';
import {ClipboardList,FileText,Plus,Printer,Send,Trash2,Truck} from 'lucide-react';
import {products} from '../data/products';
import {variantOptions} from '../store/stockVariantOptions';
import type {BranchWarehouse,WarehouseTransfer} from './WarehousesPanel';
import type {ConsignmentEntry} from './ConsignmentPanel';
import './CentralDispatchPanel.css';

type Item={id:string;stock:number;stockBySize?:Record<string,number>;stockByVariant?:Record<string,number>;active:boolean};
type Partner={id:string;name:string;discount:number;status:'active'|'paused'};
type Line={sku:string;variant:string;qty:number;unit:number};
type Props={
 items:Item[];warehouses:BranchWarehouse[];partners:Partner[];transfers:WarehouseTransfer[];consignmentEntries:ConsignmentEntry[];
 actor:string;availableCentral:(sku:string,variant:string)=>number;
 onDispatchTransfer:(lines:WarehouseTransfer[])=>string|null;
 onDispatchConsignment:(lines:ConsignmentEntry[])=>string|null;
 onOpenConsignmentAct:(documentId:string)=>void;
};
const money=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
const uid=()=>Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,7).toUpperCase();
const productName=(sku:string)=>products.find(p=>p.id===sku)?.nameRo??sku;
export default function CentralDispatchPanel({items,warehouses,partners,transfers,consignmentEntries,actor,availableCentral,onDispatchTransfer,onDispatchConsignment,onOpenConsignmentAct}:Props){
 const [kind,setKind]=useState<'branch'|'partner'>('branch');
 const [recipient,setRecipient]=useState('');
 const [sku,setSku]=useState(products[0]?.id??'');
 const [variant,setVariant]=useState('');
 const [qty,setQty]=useState('1');
 const [unit,setUnit]=useState('');
 const [note,setNote]=useState('');
 const [draft,setDraft]=useState<Line[]>([]);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [lastDoc,setLastDoc]=useState('');
 const [actDoc,setActDoc]=useState('');
 const [actPreview,setActPreview]=useState(false);
 const [actLines,setActLines]=useState<Line[]>([]);
 const [actRecipient,setActRecipient]=useState('');
 const [actKind,setActKind]=useState<'branch'|'partner'>('branch');
 const [actDate,setActDate]=useState('');
 const partner=partners.find(p=>p.id===recipient);
 const selected=products.find(p=>p.id===sku);
 const options=variantOptions(sku,selected?.sizes?.length?selected.sizes:['Universal']);
 const selectedVariant=options.includes(variant)?variant:(options[0]??'Universal');
 const suggested=Number(selected?.price??0)*(1-(partner?.discount??0)/100);
 const unitPrice=unit.trim()===''?suggested:Number(unit);
 const inDraft=(id:string,label:string)=>draft.filter(l=>l.sku===id&&l.variant===label).reduce((n,l)=>n+l.qty,0);
 const free=(id:string,label:string)=>Math.max(0,availableCentral(id,label)-inDraft(id,label));
 const recipients=kind==='branch'?warehouses.filter(w=>w.active).map(w=>({id:w.id,name:w.name+' — '+w.city})):partners.filter(p=>p.status==='active').map(p=>({id:p.id,name:p.name}));
 const recipientName=recipients.find(r=>r.id===recipient)?.name??'';
 const totalQty=draft.reduce((n,l)=>n+l.qty,0);
 const totalValue=draft.reduce((n,l)=>n+l.qty*l.unit,0);
 const recentTransfers=useMemo(()=>{
  const docs=new Map<string,WarehouseTransfer[]>();
  for(const row of transfers.filter(t=>t.from==='central')){
   const key=row.documentId??row.id;docs.set(key,[...(docs.get(key)??[]),row]);
  }
  return [...docs.entries()].reverse().slice(0,8);
 },[transfers]);
 const resetDraft=()=>{setDraft([]);setQty('1');setUnit('');setVariant('');setNote('');setError('')};
 const addLine=()=>{
  if(!items.some(item=>item.id===sku&&item.active)){setError('Produsul nu este activ sau nu există în gestiunea centrală.');return}
  const amount=Number(qty);
  if(!Number.isSafeInteger(amount)||amount<1||amount>999999){setError('Introduceți o cantitate întreagă și pozitivă.');return}
  if(free(sku,selectedVariant)<amount){setError(`Stoc insuficient pentru ${sku} / ${selectedVariant}: disponibil ${free(sku,selectedVariant)} buc., solicitat ${amount} buc.`);return}
  if(kind==='partner'&&(!Number.isFinite(unitPrice)||unitPrice<0)){setError('Preț de predare invalid.');return}
  setDraft(old=>{const at=old.findIndex(l=>l.sku===sku&&l.variant===selectedVariant);if(at<0)return [...old,{sku,variant:selectedVariant,qty:amount,unit:kind==='partner'?unitPrice:0}];return old.map((l,i)=>i===at?{...l,qty:l.qty+amount,unit:kind==='partner'?unitPrice:0}:l)});
  setQty('1');setUnit('');setError('');setNotice('Produs adăugat. Alegeți un alt SKU sau o altă mărime.');
 };
 const changeKind=(newKind:'branch'|'partner')=>{
  if(draft.length&&!window.confirm('Schimbați tipul expediției? Pozițiile curente vor fi șterse.'))return;
  setKind(newKind);setRecipient('');resetDraft();setNotice('');setLastDoc('');
 };
 const openAct=(doc:string,lines:Line[],destination:string,docKind:'branch'|'partner',date:string)=>{
  setActDoc(doc);setActLines(lines);setActRecipient(destination);setActKind(docKind);setActDate(date);setActPreview(true);
 };
 const submit=()=>{
  if(!recipient||!recipients.some(r=>r.id===recipient)){setError('Selectați destinatarul activ.');return}
  if(!draft.length){setError('Adăugați cel puțin o poziție.');return}
  for(const row of draft){const available=availableCentral(row.sku,row.variant);const total=inDraft(row.sku,row.variant);if(available<total){setError(`Stoc insuficient ${row.sku} / ${row.variant}: disponibil ${available}, în document ${total}.`);return}}
  const code=uid(),doc=(kind==='branch'?'TR-':'CON-')+code,at=new Date().toISOString();
  const recipientLabel=recipientName;
  if(!window.confirm(`Confirmați expedierea documentului ${doc} către ${recipientLabel}? ${totalQty} buc., ${draft.length} poziții.`))return;
  let problem:string|null;
  if(kind==='branch'){
   const lines:WarehouseTransfer[]=draft.map((line,i)=>({id:doc+'-'+String(i+1).padStart(3,'0'),documentId:doc,from:'central',to:recipient,sku:line.sku,size:line.variant,qty:line.qty,status:'in_transit',sentAt:at,note:note.trim()}));
   problem=onDispatchTransfer(lines);
  }else{
   const lines:ConsignmentEntry[]=draft.map((line,i)=>({id:doc+'-'+String(i+1).padStart(3,'0'),doc,at,partnerId:recipient,type:'shipment',sku:line.sku,size:line.variant,qty:line.qty,unit:line.unit,note:note.trim(),actor}));
   problem=onDispatchConsignment(lines);
  }
  if(problem){setError(problem);return}
  setLastDoc(doc);setError('');setNotice(`Expedierea ${doc} a fost înregistrată. Marfa este în tranzit până la recepție.`);
  openAct(doc,draft,recipientLabel,kind,at);setDraft([]);setQty('1');setUnit('');
 };
 const previewDraft=()=>{
  if(!draft.length){setError('Adăugați produse înainte de previzualizare.');return}
  openAct('PROIECT',draft,recipientName||'Destinatar neales',kind,new Date().toISOString());
 };
 const openTransferAct=(doc:string,lines:WarehouseTransfer[])=>{
  const first=lines[0];
  openAct(doc,lines.map(l=>({sku:l.sku,variant:l.size,qty:l.qty,unit:0})),warehouses.find(w=>w.id===first.to)?.name??first.to,'branch',first.sentAt);
 };
 return <section id="central-dispatch-form" className="cd-root">
  <div className="cd-head"><div><h2><Truck size={22}/> Expediere din depozitul central</h2><p>Un singur document pentru mai multe SKU, mărimi și părți. Transferurile și consignațiile utilizează gestiunea deja existentă.</p></div><span className="cd-demolabel">DEMO · evidență locală</span></div>
  <div className="cd-two"><div className="cd-block"><h3>1. Destinație</h3><div className="cd-mode"><button type="button" className={kind==='branch'?'active':''} onClick={()=>changeKind('branch')}>Transfer către filială</button><button type="button" className={kind==='partner'?'active':''} onClick={()=>changeKind('partner')}>Predare în consignație</button></div><label>Destinatar<select value={recipient} onChange={e=>{setRecipient(e.target.value);setError('')}}><option value="">— Alegeți destinatarul —</option>{recipients.map(r=><option value={r.id} key={r.id}>{r.name}</option>)}</select></label><p className="cd-muted">Expeditor: ORTOMED Bălți — Depozit central. Destinatarul confirmă recepția în modulul corespunzător.</p></div>
  <div className="cd-block"><h3>2. Adaugă un produs</h3><div className="cd-fields"><label className="wide">Produs / SKU<select value={sku} onChange={e=>{setSku(e.target.value);setVariant('');setUnit('');setError('')}}>{products.map(p=><option key={p.id} value={p.id}>{p.id} · {p.nameRo}</option>)}</select></label><label>Mărime / Parte<select value={selectedVariant} onChange={e=>{setVariant(e.target.value);setError('')}}>{options.map(opt=><option key={opt} value={opt}>{opt}</option>)}</select></label><label>Cantitate<input type="number" min="1" step="1" value={qty} onChange={e=>setQty(e.target.value)}/></label>{kind==='partner'&&<label className="wide">Preț de predare / buc. (MDL)<input type="number" min="0" step="0.01" value={unit} onChange={e=>setUnit(e.target.value)} placeholder={suggested.toFixed(2)}/></label>}</div><p className="cd-stock">În depozit: <strong>{availableCentral(sku,selectedVariant)} buc.</strong> · În document: <strong>{inDraft(sku,selectedVariant)} buc.</strong> · Disponibil de adăugat: <strong>{free(sku,selectedVariant)} buc.</strong></p><button className="cd-outline" type="button" onClick={addLine}><Plus size={16}/> Adaugă în document / următorul SKU</button></div></div>
  <div className="cd-block"><h3>3. Document de expediere — {draft.length} poziții</h3><div className="cd-table"><table><thead><tr><th>SKU</th><th>Produs</th><th>Mărime / Parte</th><th>Cantitate</th>{kind==='partner'&&<><th>Preț</th><th>Total</th></>}<th>Elimină</th></tr></thead><tbody>{draft.map(l=><tr key={l.sku+'|'+l.variant}><td><strong>{l.sku}</strong></td><td>{productName(l.sku)}</td><td>{l.variant}</td><td>{l.qty} buc.</td>{kind==='partner'&&<><td>{money(l.unit)}</td><td>{money(l.qty*l.unit)}</td></>}<td><button type="button" className="cd-delete" aria-label={'Șterge '+l.sku+' '+l.variant} onClick={()=>setDraft(old=>old.filter(x=>x!==l))}><Trash2 size={16}/></button></td></tr>)}{!draft.length&&<tr><td colSpan={kind==='partner'?7:5}>Niciun produs adăugat. Puteți selecta mai multe SKU în același document.</td></tr>}</tbody></table></div><div className="cd-totals"><span>Total: <strong>{totalQty} buc.</strong></span>{kind==='partner'&&<span>Valoare predare: <strong>{money(totalValue)}</strong></span>}</div><label>Observații / curier / nr. act fizic<textarea rows={2} value={note} onChange={e=>setNote(e.target.value)} placeholder="Observații pentru documentul de expediere"/></label><div className="cd-buttons"><button type="button" className="cd-outline" onClick={previewDraft} disabled={!draft.length}><FileText size={16}/> Previzualizează actul</button><button type="button" className="cd-primary" onClick={submit} disabled={!draft.length||!recipient}><Send size={17}/> Înregistrează expedierea ({totalQty} buc.)</button></div>{error&&<p className="cd-error" role="alert">{error}</p>}{notice&&<p className="cd-success" role="status">{notice} {lastDoc&&<button type="button" onClick={()=>actKind==='partner'?onOpenConsignmentAct(lastDoc):setActPreview(true)}>Deschide documentul {lastDoc}</button>}</p>}</div>
  <div className="cd-block"><h3><ClipboardList size={19}/> Transferuri recente din depozitul central</h3><div className="cd-table"><table><thead><tr><th>Document</th><th>Către</th><th>Poziții</th><th>Status</th><th>Act</th></tr></thead><tbody>{recentTransfers.map(([doc,lines])=><tr key={doc}><td>{doc}</td><td>{warehouses.find(w=>w.id===lines[0].to)?.name??lines[0].to}</td><td>{lines.length} / {lines.reduce((n,l)=>n+l.qty,0)} buc.</td><td>{lines.every(l=>l.status==='received')?'Recepționat':'În tranzit'}</td><td><button className="cd-link" type="button" onClick={()=>openTransferAct(doc,lines)}>Deschide actul</button></td></tr>)}{!recentTransfers.length&&<tr><td colSpan={5}>Nu există transferuri de la depozitul central.</td></tr>}</tbody></table></div><p className="cd-muted">Consignațiile în tranzit: {new Set(consignmentEntries.filter(e=>e.type==='shipment'&&!consignmentEntries.some(r=>r.type==='receipt'&&r.doc===e.doc)).map(e=>e.doc)).size} documente. Confirmați recepția în „Consignație și decontări”.</p></div>
  {actPreview&&<div className="cd-backdrop" onClick={()=>setActPreview(false)}><div className="cd-act-modal" role="dialog" aria-modal="true" aria-label="Act de predare-primire" onClick={e=>e.stopPropagation()}><div className="cd-act-tools"><button type="button" onClick={()=>setActPreview(false)}>Închide</button><button type="button" onClick={()=>window.print()}><Printer size={16}/> Imprimă / Salvează PDF</button>{actKind==='partner'&&actDoc!=='PROIECT'&&<button type="button" onClick={()=>{setActPreview(false);onOpenConsignmentAct(actDoc)}}>Act de consignație</button>}</div><article className="cd-print-act"><header><h2>ORTO<span>MED</span></h2><strong>ACT DE PREDARE-PRIMIRE</strong></header><p>Document: <strong>{actDoc}</strong> · Data: {new Date(actDate).toLocaleString('ro-MD')}</p><p>Predător: <strong>ORTOMED PLUS S.R.L. — Depozit central Bălți</strong></p><p>Primitor: <strong>{actRecipient}</strong></p><p>Tip: {actKind==='partner'?'Predare în consignație':'Transfer către filială'} · Stare la expediere: În tranzit</p><table><thead><tr><th>Nr.</th><th>SKU / Produs</th><th>Mărime / Parte</th><th>Cant.</th>{actKind==='partner'&&<><th>Preț</th><th>Total</th></>}</tr></thead><tbody>{actLines.map((l,i)=><tr key={i}><td>{i+1}</td><td>{l.sku} — {productName(l.sku)}</td><td>{l.variant}</td><td>{l.qty}</td>{actKind==='partner'&&<><td>{money(l.unit)}</td><td>{money(l.qty*l.unit)}</td></>}</tr>)}</tbody></table><p><strong>Total: {actLines.reduce((n,l)=>n+l.qty,0)} buc.</strong>{actKind==='partner'&&<> · <strong>{money(actLines.reduce((n,l)=>n+l.qty*l.unit,0))}</strong></>}</p><div className="cd-signatures"><p>Predător: ______________________</p><p>Primitor: ______________________</p></div><small>Document de evidență DEMO. Recepția se confirmă separat; documentul nu este factură fiscală.</small></article></div></div>}
 </section>;
}
