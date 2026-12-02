import {useMemo,useState} from 'react';
import {FileText,PackageCheck,Truck} from 'lucide-react';
import type {BranchWarehouse,WarehouseTransfer} from './WarehousesPanel';
import type {ConsignmentEntry} from './ConsignmentPanel';
import './UnifiedTransitPanel.css';

type Partner={id:string;name:string};
type Props={transfers:WarehouseTransfer[];warehouses:BranchWarehouse[];partners:Partner[];consignmentEntries:ConsignmentEntry[];onOpenAct:(doc:string)=>void;onGoToConsignment:()=>void};
type Row={key:string;doc:string;source:string;destination:string;kind:'Filială'|'Partener';status:'În tranzit'|'Recepționat';qty:number;sentAt:string;details:string;partnerDocument:boolean};
const qtyLabel=(n:number)=>`${new Intl.NumberFormat('ro-MD').format(n)} buc.`;
export default function UnifiedTransitPanel({transfers,warehouses,partners,consignmentEntries,onOpenAct,onGoToConsignment}:Props){
 const [all,setAll]=useState(false);
 const records=useMemo<Row[]>(()=>{
  const location=(id:string)=>id==='central'?'ORTOMED Bălți — Depozit central':warehouses.find(w=>w.id===id)?.name??id;
  const rows:Row[]=[];
  const groups=new Map<string,WarehouseTransfer[]>();
  for(const transfer of transfers){const id=transfer.documentId??transfer.id;groups.set(id,[...(groups.get(id)??[]),transfer]);}
  for(const [doc,lines] of groups){
   if(!lines.length)continue;
   const first=lines[0];
   rows.push({key:`transfer:${doc}`,doc,source:location(first.from),destination:location(first.to),kind:'Filială',status:lines.every(x=>x.status==='received')?'Recepționat':'În tranzit',qty:lines.reduce((sum,x)=>sum+x.qty,0),sentAt:first.sentAt,details:lines.map(x=>`${x.sku} / ${x.size}: ${x.qty}`).join(' · '),partnerDocument:false});
  }
  const sentByDoc=new Map<string,ConsignmentEntry[]>();
  const receipts=new Set<string>();
  for(const entry of consignmentEntries){
   if(entry.type==='receipt')receipts.add(`${entry.partnerId}:${entry.doc}`);
   if(entry.type==='shipment'||entry.type==='dispatch'){
    const id=`${entry.partnerId}:${entry.doc}`;
    sentByDoc.set(id,[...(sentByDoc.get(id)??[]),entry]);
   }
  }
  for(const [key,lines] of sentByDoc){
   if(!lines.length)continue;
   const first=lines[0];
   const alreadyAccepted=first.type==='dispatch'||receipts.has(key);
   rows.push({key:`consignment:${key}`,doc:first.doc,source:'ORTOMED Bălți — Depozit central',destination:partners.find(p=>p.id===first.partnerId)?.name??first.partnerId,kind:'Partener',status:alreadyAccepted?'Recepționat':'În tranzit',qty:lines.reduce((sum,x)=>sum+(x.qty??0),0),sentAt:first.at,details:lines.map(x=>`${x.sku??'SKU'} / ${x.size??'—'}: ${x.qty??0}`).join(' · '),partnerDocument:true});
  }
  return rows.sort((a,b)=>b.sentAt.localeCompare(a.sentAt));
 },[transfers,warehouses,partners,consignmentEntries]);
 const pending=records.filter(x=>x.status==='În tranzit');
 const visible=all?records:pending;
 const inTransitCount=pending.reduce((n,r)=>n+r.qty,0);
 return <section className="out-wrap">
  <div className="out-head"><div><h2><Truck size={23}/> Registru comun de tranzit</h2><p>Transferuri între filialele ORTOMED (TR) și expedieri către parteneri în consignație (CON), fără dublarea stocurilor.</p></div><div className="out-counter"><strong>{pending.length} documente</strong><span>{qtyLabel(inTransitCount)} în tranzit</span></div></div>
  <div className="out-tabs"><button type="button" className={!all?'selected':''} onClick={()=>setAll(false)}>Doar în tranzit ({pending.length})</button><button type="button" className={all?'selected':''} onClick={()=>setAll(true)}>Toate documentele ({records.length})</button></div>
  <div className="out-scroll"><table><thead><tr><th>Document</th><th>Tip</th><th>De la / către</th><th>Produse / mărimi</th><th>Cantitate</th><th>Status</th><th>Acțiune</th></tr></thead><tbody>{visible.length===0?<tr><td colSpan={7} className="out-empty"><PackageCheck size={17}/> Nu există documente în tranzit în selecția curentă.</td></tr>:visible.map(row=><tr key={row.key}><td><strong>{row.doc}</strong><small>{new Date(row.sentAt).toLocaleString('ro-MD')}</small></td><td>{row.kind}</td><td><strong>{row.source}</strong><small>→ {row.destination}</small></td><td className="out-details">{row.details}</td><td><strong>{qtyLabel(row.qty)}</strong></td><td><span className={'out-status '+(row.status==='În tranzit'?'pending':'done')}>{row.status}</span></td><td>{row.partnerDocument?<div className="out-actions"><button type="button" onClick={()=>onOpenAct(row.doc)}><FileText size={15}/> Act</button>{row.status==='În tranzit'&&<button type="button" onClick={onGoToConsignment}>Recepții</button>}</div>:<span className="out-muted">În tabelul TR de mai jos</span>}</td></tr>)}</tbody></table></div>
  <p className="out-foot">Documentele CON sunt expedieri către parteneri, nu transferuri între filialele proprii. Confirmarea recepției CON se efectuează în „Consignație și decontări → Recepții”; recepția TR se efectuează în „Transferuri / recepții”. Date demonstrative locale.</p>
 </section>;
}
