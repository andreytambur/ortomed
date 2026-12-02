import {useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {BarChart3,Boxes,ClipboardCheck,Download,FileDown,Filter,PackageCheck,Printer,ShieldAlert,Truck,Wallet} from 'lucide-react';
import {products} from '../data/products';
import {variantOptions,variantPhysical} from '../store/stockVariantOptions';
import type {StockMovement} from './StockMovements';
import type {BranchWarehouse,WarehouseTransfer} from './WarehousesPanel';
import type {BranchSale} from './BranchOperationsPanel';
import './ReportsPanel.css';

type Item={id:string;cost:number;stock:number;stockBySize?:Record<string,number>;stockByVariant?:Record<string,number>;active:boolean};
type Order={id:string;created:string;partner:string;status:string;lines:{id:string;qty:number;unit:number}[];assignedWarehouseId?:string;requestedSizes?:{id:string;size:string;qty:number}[];centralShippedAt?:string;fulfillmentLines?:{id:string;size:string;qty:number}[];fulfillmentStatus?:string;fulfilledAt?:string};
type Partner={id:string;name:string;discount:number};
type Row={key:string;warehouseId:string;warehouse:string;sku:string;product:string;size:string;quantity:number;cost:number;retail:number;reserved:number;available:number;inTransit:number};
type SessionLine={key:string;warehouseId:string;sku:string;size:string;book:number;actual:number};
type Session={id:string;createdAt:string;warehouseId:string;warehouseName:string;status:'draft'|'closed';lines:SessionLine[];closedAt?:string;closedBy?:string;notes:string};
export type InventoryAdjustment={sku:string;size:string;before:number;after:number;warehouseId:string;documentId:string};
type Props={items:Item[];warehouses:BranchWarehouse[];transfers:WarehouseTransfer[];sales:BranchSale[];movements:StockMovement[];orders:Order[];partners:Partner[];actor:string;onApproveCentral:(adjustments:InventoryAdjustment[])=>string|null;onAudit:(action:string,target:string,detail:string)=>void};
const fmt=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
const int=(n:number)=>new Intl.NumberFormat('ro-MD').format(n);
const today=()=>new Date().toISOString().slice(0,10);
const minDate=()=>{const d=new Date();d.setDate(d.getDate()-30);return d.toISOString().slice(0,10)};
const esc=(s:unknown)=>String(s??'');
function exportCSV(filename:string,rows:string[][]){const csv='\ufeff'+rows.map(r=>r.map(x=>'"'+esc(x).replace(/"/g,'""')+'"').join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function localSessions():Session[]{try{const raw=localStorage.getItem('ortomed_inventory_sessions_v1');return raw?JSON.parse(raw) as Session[]:[]}catch{return []}}
const total=(s:Row[])=>s.reduce((n,r)=>n+r.quantity,0);
export default function ReportsPanel({items,warehouses,transfers,sales,movements,orders,partners,actor,onApproveCentral,onAudit}:Props){
 const [view,setView]=useState<'stock'|'inventory'|'movements'|'sales'|'consignment'>('stock');
 const [warehouse,setWarehouse]=useState('all');
 const [from,setFrom]=useState(minDate());const [to,setTo]=useState(today());
 const [query,setQuery]=useState('');
 const [sessions,setSessions]=useState<Session[]>(localSessions);
 const [activeSession,setActiveSession]=useState<string|null>(null);
 const [message,setMessage]=useState('');
 const locations=[{id:'central',name:'ORTOMED Bălți — depozit central'},...warehouses.map(w=>({id:w.id,name:w.name+' · '+w.city}))];
  // Resolve warehouse IDs to human-readable names for reports and CSV exports.
  const warehouseLabel=(id:string)=>locations.find(w=>w.id===id)?.name??(id==='central'?'ORTOMED Bălți — depozit central':`Filială indisponibilă (ID: ${id})`);
 const productMap=useMemo(()=>new Map(products.map(p=>[p.id,p])),[]);
 const itemMap=useMemo(()=>new Map(items.map(p=>[p.id,p])),[items]);
 const rows=useMemo<Row[]>(()=>{
   const output:Row[]=[];
   const used=new Set<string>();
   const make=(warehouseId:string,sku:string,size:string)=>{
     const key=warehouseId+'|'+sku+'|'+size;
     if(used.has(key))return;used.add(key);
     const product=productMap.get(sku),item=itemMap.get(sku);
     const warehouseName=locations.find(w=>w.id===warehouseId)?.name??warehouseId;
     const base=warehouseId==='central'?variantPhysical(item,sku,size):
      transfers.reduce((n,t)=>n+(t.sku===sku&&t.size===size&&t.to===warehouseId&&t.status==='received'?t.qty:0)-(t.sku===sku&&t.size===size&&t.from===warehouseId?t.qty:0),0)-
      sales.reduce((n,s)=>n+(s.warehouseId===warehouseId&&s.sku===sku&&s.size===size?s.qty:0),0);
     const reserved=orders.reduce((n,o)=>n+(warehouseId==='central'?(!o.assignedWarehouseId&&o.status==='processing'&&!o.centralShippedAt?(o.requestedSizes??[]).reduce((v,l)=>v+(l.id===sku&&l.size===size?l.qty:0),0):0):(o.assignedWarehouseId===warehouseId&&o.fulfillmentStatus!=='delivered'?(o.fulfillmentLines??[]).reduce((v,l)=>v+(l.id===sku&&l.size===size?l.qty:0),0):0)),0);
     const transit=transfers.reduce((n,t)=>n+(t.sku===sku&&t.size===size&&t.to===warehouseId&&t.status==='in_transit'?t.qty:0),0);
     const qty=Math.max(0,base);
     output.push({key,warehouseId,warehouse:warehouseName,sku,product:product?.nameRo??sku,size,quantity:qty,cost:Number(item?.cost??0),retail:Number(product?.price??0),reserved,available:Math.max(0,qty-reserved),inTransit:transit});
   };
   for(const item of items){const p=productMap.get(item.id);const sizes=Array.from(new Set([...(p?.sizes??[]),...Object.keys(item.stockBySize??{})]));if(sizes.length===0)sizes.push('Universal');for(const size of variantOptions(item.id,sizes)){make('central',item.id,size);for(const w of warehouses)make(w.id,item.id,size)}}
   for(const t of transfers){make(t.from,t.sku,t.size);make(t.to,t.sku,t.size)}
   for(const s of sales)make(s.warehouseId,s.sku,s.size);
   return output;
 },[items,warehouses,transfers,sales,orders,productMap,itemMap]);
 const filtered=rows.filter(r=>(warehouse==='all'||r.warehouseId===warehouse)&&(r.sku+' '+r.product+' '+r.size+' '+r.warehouse).toLowerCase().includes(query.toLowerCase()));
 const filterDates=(d:string)=>d.slice(0,10)>=from&&d.slice(0,10)<=to;
 const movementRows=movements.filter(m=>filterDates(m.date)&& (warehouse==='all'||warehouse==='central')).slice().sort((a,b)=>b.date.localeCompare(a.date));
 const transferRows=transfers.filter(t=>filterDates(t.sentAt)&&(warehouse==='all'||t.from===warehouse||t.to===warehouse));
 const salesRows=sales.filter(s=>filterDates(s.at)&&(warehouse==='all'||s.warehouseId===warehouse));
 const orderRows=orders.filter(o=>filterDates(o.created)&&(warehouse==='all'||(o.assignedWarehouseId??'central')===warehouse));
 const stockCost=filtered.reduce((n,r)=>n+r.quantity*r.cost,0);
 const stockRetail=filtered.reduce((n,r)=>n+r.quantity*r.retail,0);
 const salesRevenue=salesRows.reduce((n,s)=>n+s.qty*s.unitPrice,0);
 const salesCost=salesRows.reduce((n,s)=>n+s.qty*(itemMap.get(s.sku)?.cost??0),0);
 const session=sessions.find(s=>s.id===activeSession);
 const storeSessions=(next:Session[])=>{try{localStorage.setItem('ortomed_inventory_sessions_v1',JSON.stringify(next));setSessions(next);return true}catch{setMessage('Memoria browserului este plină. Nu s-a salvat inventarierea.');return false}};
 const createSession=()=>{
  const id='INV-'+new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14);
  const wh=warehouse==='all'?'central':warehouse;
  const lines=rows.filter(r=>r.warehouseId===wh&&(r.quantity>0||r.inTransit>0)).map(r=>({key:r.key,warehouseId:wh,sku:r.sku,size:r.size,book:r.quantity,actual:r.quantity}));
  const next:Session={id,createdAt:new Date().toISOString(),warehouseId:wh,warehouseName:locations.find(l=>l.id===wh)?.name??wh,status:'draft',lines,notes:''};
  if(storeSessions([next,...sessions])){setActiveSession(id);onAudit('INVENTORY_CREATE',id,'Inventariere '+next.warehouseName+', '+lines.length+' poziții');setMessage('Inventarierea a fost creată. Introduceți stocul fizic constatat.');setView('inventory')}
 };
 const updateSession=(fn:(s:Session)=>Session)=>{if(!session||session.status==='closed')return;storeSessions(sessions.map(s=>s.id===session.id?fn(s):s))};
 const closeSession=(event:FormEvent)=>{event.preventDefault();if(!session||session.status==='closed')return;
  if(session.lines.some(l=>!Number.isSafeInteger(l.actual)||l.actual<0||l.actual>999999)){setMessage('Introduceți cantități întregi și nenegative.');return}
  if(session.warehouseId==='central'){
   // Compare against the CURRENT balance to prevent applying a stale stocktake.
   const changed=session.lines.filter(l=>l.actual!==l.book);
   for(const l of changed){const current=items.find(i=>i.id===l.sku)?.stockBySize?.[l.size]??0;if(current!==l.book){setMessage('Stocul '+l.sku+'/'+l.size+' s-a schimbat între timp. Refaceți inventarierea.');return}}
   if(changed.length){if(!window.confirm('Aprobați diferențele și modificați stocul central? Această acțiune este înregistrată în jurnal.'))return;
    const error=onApproveCentral(changed.map(l=>({sku:l.sku,size:l.size,before:l.book,after:l.actual,warehouseId:l.warehouseId,documentId:session.id})));
    if(error){setMessage(error);return}
   }
  }else if(session.lines.some(l=>l.actual!==l.book)){
   setMessage('Inventarierea filialei poate fi închisă ca proces-verbal, dar diferențele NU ajustează automat stocul în versiunea DEMO. Ajustările de filială necesită mișcări de stoc server-side.');
  }
  const next:Session={...session,status:'closed',closedAt:new Date().toISOString(),closedBy:actor};
  if(storeSessions(sessions.map(s=>s.id===session.id?next:s))){onAudit('INVENTORY_CLOSE',session.id,'Depozit '+session.warehouseName+'; diferențe '+session.lines.filter(l=>l.book!==l.actual).length);setMessage('Inventarierea a fost închisă. Fișa rămâne în istoricul acestui browser.')}
 };
 const downloadStock=()=>exportCSV('ORTOMED_STOCURI_'+today()+'.csv',[['Depozit','SKU','Denumire','Mărime','Stoc fizic','Rezervat','Disponibil','În tranzit spre depozit','Cost/unitar MDL','Retail/unitar MDL','Cost stoc MDL','Retail stoc MDL'],...filtered.map(r=>[r.warehouse,r.sku,r.product,r.size,String(r.quantity),String(r.reserved),String(r.available),String(r.inTransit),fmt(r.cost),fmt(r.retail),fmt(r.quantity*r.cost),fmt(r.quantity*r.retail)])]);
 return <div className="orp">
  <section className="orp-header"><div><span className="orp-overline">ORTOMED / ADMINISTRARE</span><h2>Rapoarte și inventariere</h2><p>Stocuri pe mărimi, inventariere, vânzări, mișcări și evidența partenerilor.</p></div><span className="orp-demo"><ShieldAlert size={16}/> DEMO · în acest browser</span></section>
  <div className="orp-alert"><ShieldAlert size={19}/><div><strong>Raportare orientativă, fără contabilitate.</strong> Stocurile sunt calculate din datele locale. Nu avem încă istoric complet pentru date anterioare, încasări de la parteneri sau facturi de consignație. Raportul de stoc este la momentul actual; filtrul de perioadă se aplică mișcărilor și vânzărilor.</div></div>
  <div className="orp-tabs">{([{id:'stock',label:'Stocuri',icon:Boxes},{id:'inventory',label:'Inventariere',icon:ClipboardCheck},{id:'movements',label:'Mișcări și transferuri',icon:Truck},{id:'sales',label:'Vânzări',icon:BarChart3},{id:'consignment',label:'Consignație și creanțe',icon:Wallet}] as const).map(t=>{const Icon=t.icon;return <button key={t.id} type="button" className={view===t.id?'active':''} onClick={()=>{setView(t.id);setMessage('')}}><Icon size={17}/>{t.label}</button>})}</div>
  <section className="orp-filters"><label><Filter size={15}/> Depozit<select value={warehouse} onChange={e=>setWarehouse(e.target.value)}><option value="all">Toate depozitele</option>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>{(view==='movements'||view==='sales')&&<><label>De la<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label><label>Până la<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label></>}{view==='stock'&&<label className="orp-search">Caută produs, SKU, mărime<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Ex. HL52069 / M"/></label>}</section>
  {message&&<div className="orp-message" role="status">{message}</div>}
  {view==='stock'&&<><div className="orp-kpis"><div><span>Unități fizice</span><b>{int(total(filtered))}</b></div><div><span>Valoare la cost</span><b>{fmt(stockCost)} MDL</b></div><div><span>Valoare retail</span><b>{fmt(stockRetail)} MDL</b></div><div><span>Rezervate online</span><b>{int(filtered.reduce((n,r)=>n+r.reserved,0))}</b></div><div><span>În tranzit spre depozit</span><b>{int(filtered.reduce((n,r)=>n+r.inTransit,0))}</b></div></div><section className="orp-card"><div className="orp-cardhead"><div><h3>Stoc disponibil pe SKU și mărimi</h3><p>Disponibil = fizic − rezervat. Transferurile în tranzit nu intră în stocul fizic al destinatarului.</p></div><button className="orp-btn" onClick={downloadStock}><Download size={17}/> Export CSV (Excel)</button></div><div className="orp-table"><table><thead><tr><th>Depozit</th><th>SKU / Produs</th><th>Mărime</th><th>Fizic</th><th>Rezervat</th><th>Disponibil</th><th>În tranzit</th><th>Cost stoc</th><th>Retail stoc</th></tr></thead><tbody>{filtered.filter(r=>r.quantity!==0||r.inTransit!==0||r.reserved!==0).map(r=><tr key={r.key}><td>{r.warehouse}</td><td><strong>{r.sku}</strong><small>{r.product}</small></td><td>{r.size}</td><td>{r.quantity}</td><td>{r.reserved}</td><td className={r.available===0?'orp-low':''}>{r.available}</td><td>{r.inTransit}</td><td>{fmt(r.quantity*r.cost)}</td><td>{fmt(r.quantity*r.retail)}</td></tr>)}</tbody></table></div></section></>}
  {view==='inventory'&&<><section className="orp-card"><div className="orp-cardhead"><div><h3>Inventariere fizică</h3><p>Se creează un instantaneu al stocului fizic pe fiecare mărime.</p></div><button className="orp-primary" onClick={createSession}><ClipboardCheck size={17}/> Inventariere nouă</button></div><div className="orp-table"><table><thead><tr><th>Document</th><th>Creat la</th><th>Depozit</th><th>Poziții</th><th>Diferențe</th><th>Status</th><th></th></tr></thead><tbody>{sessions.map(s=><tr key={s.id}><td><strong>{s.id}</strong></td><td>{new Date(s.createdAt).toLocaleString('ro-MD')}</td><td>{s.warehouseName}</td><td>{s.lines.length}</td><td>{s.lines.filter(l=>l.book!==l.actual).length}</td><td>{s.status==='closed'?'Închis':'Ciornă'}</td><td><button className="orp-link" onClick={()=>setActiveSession(s.id)}>Deschide</button></td></tr>)}</tbody></table></div></section>{session&&<section className="orp-card"><div className="orp-cardhead"><div><h3>{session.id} · {session.warehouseName}</h3><p>Stoc contabil demo la crearea fișei versus cantitate constatată fizic.</p></div><button className="orp-btn" onClick={()=>exportCSV(session.id+'.csv',[['Document','Depozit','SKU','Mărime','Evidență','Constatat','Diferență'],...session.lines.map(l=>[session.id,session.warehouseName,l.sku,l.size,String(l.book),String(l.actual),String(l.actual-l.book)])])}><FileDown size={17}/> Export fișă</button></div><form onSubmit={closeSession}><div className="orp-table"><table><thead><tr><th>SKU</th><th>Mărime</th><th>Stoc în evidență</th><th>Constatat</th><th>Diferență</th></tr></thead><tbody>{session.lines.map(l=><tr key={l.key}><td>{l.sku}<small>{productMap.get(l.sku)?.nameRo}</small></td><td>{l.size}</td><td>{l.book}</td><td><input className="orp-qty" type="number" min="0" max="999999" step="1" required disabled={session.status==='closed'} value={l.actual} onChange={e=>updateSession(s=>({...s,lines:s.lines.map(x=>x.key===l.key?{...x,actual:Number(e.target.value)}:x)}))}/></td><td className={l.actual<l.book?'orp-low':l.actual>l.book?'orp-high':''}>{l.actual-l.book>0?'+':''}{l.actual-l.book}</td></tr>)}</tbody></table></div><label className="orp-notes">Observații<textarea disabled={session.status==='closed'} value={session.notes} onChange={e=>updateSession(s=>({...s,notes:e.target.value}))} placeholder="Comisia, motivul diferențelor, observații..."/></label><div className="orp-actions"><button className="orp-btn" type="button" onClick={()=>window.print()}><Printer size={17}/> Imprimă</button>{session.status==='draft'&&<button className="orp-primary" type="submit"><PackageCheck size={17}/> Închide inventarierea</button>}</div></form>{session.warehouseId!=='central'&&<p className="orp-footnote">Diferențele constatate la filială nu ajustează automat mișcările din acest demo. Pentru ajustări corecte trebuie aprobare și operațiuni în baza serverului.</p>}</section>}</>}
  {view==='movements'&&<><div className="orp-kpis"><div><span>Mișcări centrale</span><b>{movementRows.length}</b></div><div><span>Linii transfer</span><b>{transferRows.length}</b></div><div><span>În tranzit</span><b>{transferRows.filter(t=>t.status==='in_transit').reduce((n,t)=>n+t.qty,0)} buc.</b></div></div><section className="orp-card"><div className="orp-cardhead"><h3>Transferuri · perioada selectată</h3><button className="orp-btn" onClick={()=>exportCSV('transferuri_'+today()+'.csv',[['Document','Data expedierii','De la depozit','Către depozit','SKU','Mărime','Cantitate','Status'],...transferRows.map(t=>[t.documentId??t.id,t.sentAt,warehouseLabel(t.from),warehouseLabel(t.to),t.sku,t.size,String(t.qty),t.status==='received'?'Recepționat':'În tranzit'])])}><Download size={16}/> CSV</button></div><div className="orp-table"><table><thead><tr><th>Document</th><th>Expediat la</th><th>De la depozit</th><th>Către depozit</th><th>SKU</th><th>Mărime</th><th>Cant.</th><th>Status</th></tr></thead><tbody>{transferRows.map(t=><tr key={t.id}><td>{t.documentId??t.id}</td><td>{t.sentAt.slice(0,16)}</td><td>{warehouseLabel(t.from)}</td><td>{warehouseLabel(t.to)}</td><td>{t.sku}</td><td>{t.size}</td><td>{t.qty}</td><td>{t.status==='received'?'Recepționat':'În tranzit'}</td></tr>)}</tbody></table></div></section><section className="orp-card"><div className="orp-cardhead"><h3>Mișcări de stoc central</h3><button className="orp-btn" onClick={()=>exportCSV('miscari_'+today()+'.csv',[['Data','SKU','Mărime','Tip','Cantitate','Înainte','După','Referință'],...movementRows.map(m=>[m.date,m.sku,m.size,m.type,String(m.quantity),String(m.before),String(m.after),m.reference])])}><Download size={16}/> CSV</button></div><div className="orp-table"><table><thead><tr><th>Data</th><th>SKU</th><th>Mărime</th><th>Operațiune</th><th>Cant.</th><th>Înainte / După</th><th>Document</th></tr></thead><tbody>{movementRows.map(m=><tr key={m.id}><td>{m.date.slice(0,16)}</td><td>{m.sku}</td><td>{m.size}</td><td>{m.type}</td><td>{m.quantity}</td><td>{m.before} → {m.after}</td><td>{m.reference}</td></tr>)}</tbody></table></div></section></>}
  {view==='sales'&&<><div className="orp-kpis"><div><span>Vânzări fizice, filiale</span><b>{fmt(salesRevenue)} MDL</b></div><div><span>Cost orientativ</span><b>{fmt(salesCost)} MDL</b></div><div><span>Marjă brută orientativă</span><b>{fmt(salesRevenue-salesCost)} MDL</b></div><div><span>Comenzi online demo</span><b>{orderRows.length}</b></div></div><section className="orp-card"><div className="orp-cardhead"><div><h3>Vânzări în filială · perioada selectată</h3><p>Preț de vânzare la momentul înregistrării. Costul se bazează pe prețul de achiziție curent și este doar orientativ.</p></div><button className="orp-btn" onClick={()=>exportCSV('vanzari_'+today()+'.csv',[['Data','Filială','SKU','Mărime','Cantitate','Preț','Total','Angajat'],...salesRows.map(s=>[s.at,warehouseLabel(s.warehouseId),s.sku,s.size,String(s.qty),fmt(s.unitPrice),fmt(s.qty*s.unitPrice),s.employeeName])])}><Download size={17}/> CSV</button></div><div className="orp-table"><table><thead><tr><th>Data</th><th>Filială</th><th>SKU</th><th>Mărime</th><th>Cant.</th><th>Preț</th><th>Total</th><th>Vânzător</th></tr></thead><tbody>{salesRows.map(s=><tr key={s.id}><td>{s.at.slice(0,16)}</td><td>{locations.find(l=>l.id===s.warehouseId)?.name??s.warehouseId}</td><td>{s.sku}</td><td>{s.size}</td><td>{s.qty}</td><td>{fmt(s.unitPrice)}</td><td>{fmt(s.qty*s.unitPrice)}</td><td>{s.employeeName}</td></tr>)}</tbody></table></div></section></>}
  {view==='consignment'&&<section className="orp-card orp-consignment"><div className="orp-cons-icon"><Wallet size={28}/></div><h3>Consignație · marfă dată spre realizare</h3><p>Pentru a calcula corect marfa neridicată, cantitatea vândută și sumele neachitate avem nevoie de documente separate: predare către partener, raport de vânzare, retur, încasare și scadență. Partenerii B2B din lista curentă nu dovedesc existența acestor operațiuni.</p><div className="orp-partners">{partners.map(p=><div key={p.id}><strong>{p.name}</strong><span>Deconturi: date indisponibile · Creanță: nedeterminată</span></div>)}</div><p className="orp-footnote"><ShieldAlert size={16}/> Nu afișăm 0 MDL drept datorie: lipsa datelor nu înseamnă că partenerul nu datorează nimic. Registrul de consignație va fi implementat în etapa 08.33.</p></section>}
 </div>;
}
