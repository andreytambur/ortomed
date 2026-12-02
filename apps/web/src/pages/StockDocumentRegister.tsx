import {useMemo,useState} from 'react';
import type {WarehouseTransfer} from './WarehousesPanel';
import type {ConsignmentEntry} from './ConsignmentPanel';
import type {StockMovement} from './StockMovements';
import './StockDocumentRegister.css';

type Props={transfers:WarehouseTransfer[];consignmentEntries:ConsignmentEntry[];movements:StockMovement[];partnerNames:Record<string,string>;warehouseNames:Record<string,string>;onOpenConsignment:(doc:string)=>void};
type Row={key:string;doc:string;kind:'TR'|'CON'|'STOC';date:string;route:string;status:string;qty:number;lines:number;details:string;warnings:string[]};
const sum=(items:{qty?:number}[])=>items.reduce((n,x)=>n+(x.qty??0),0);
const dateString=(s:string)=>{const d=new Date(s);return Number.isNaN(d.getTime())?s:d.toLocaleString('ro-MD')};
export default function StockDocumentRegister({transfers,consignmentEntries,movements,partnerNames,warehouseNames,onOpenConsignment}:Props){
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState<'all'|'transit'|'issues'>('all');
 const [limit,setLimit]=useState(20);
 const rows=useMemo(()=>{
   const out:Row[]=[];
   const groupedTransfers=new Map<string,WarehouseTransfer[]>();
   for(const t of transfers){const doc=t.documentId??t.id;groupedTransfers.set(doc,[...(groupedTransfers.get(doc)??[]),t]);}
   for(const [doc,lines] of groupedTransfers){
     const first=lines[0];const warnings:string[]=[];
     if(lines.some(t=>t.from!==first.from||t.to!==first.to))warnings.push('Documentul conține trasee diferite.');
     if(new Set(lines.map(t=>t.id)).size!==lines.length)warnings.push('Identificatori de linie repetați.');
     if(lines.some(t=>!Number.isSafeInteger(t.qty)||t.qty<=0))warnings.push('Cantități invalide.');
     const received=lines.filter(t=>t.status==='received').length;
     if(received>0&&received<lines.length)warnings.push('Recepție parțială: verificați documentul.');
     const src=warehouseNames[first.from]??first.from,dst=warehouseNames[first.to]??first.to;
     out.push({key:'TR:'+doc,doc,kind:'TR',date:first.sentAt,route:`${src} → ${dst}`,status:received===0?'În tranzit':received===lines.length?'Recepționat':'Recepție parțială',qty:sum(lines),lines:lines.length,details:lines.map(t=>`${t.sku} / ${t.size} × ${t.qty}`).join('; '),warnings});
   }
   const groupedConsignment=new Map<string,ConsignmentEntry[]>();
   for(const e of consignmentEntries){const doc=e.doc||e.id;groupedConsignment.set(doc,[...(groupedConsignment.get(doc)??[]),e]);}
   for(const [doc,entries] of groupedConsignment){
     const first=entries[0];const warnings:string[]=[];
     if(entries.some(e=>e.partnerId!==first.partnerId))warnings.push('Parteneri diferiți în același document.');
     if(new Set(entries.map(e=>e.id)).size!==entries.length)warnings.push('Identificatori de operațiune repetați.');
     const sent=entries.filter(e=>e.type==='shipment');const received=entries.filter(e=>e.type==='receipt');
     const sentMap=new Map<string,number>(),receivedMap=new Map<string,number>();
     for(const e of sent){const k=`${e.sku??''}|${e.size??''}`;sentMap.set(k,(sentMap.get(k)??0)+(e.qty??0));}
     for(const e of received){const k=`${e.sku??''}|${e.size??''}`;receivedMap.set(k,(receivedMap.get(k)??0)+(e.qty??0));}
     for(const [k,q] of receivedMap){if(q>(sentMap.get(k)??0))warnings.push(`Recepția depășește expedierea pentru ${k.replace('|',' / ')}.`);}
     const pending=[...sentMap].some(([k,q])=>(receivedMap.get(k)??0)<q);
     const status=sent.length?pending?'În tranzit': 'Recepționat':first.type==='dispatch'?'Predat (istoric)':first.type==='sale'?'Vânzare':first.type==='return'?'Retur':first.type==='payment'?'Încasare':'Operațiune';
     const products=entries.filter(e=>e.sku&&e.qty).map(e=>`${e.sku} / ${e.size??'—'} × ${e.qty}`).join('; ');
     out.push({key:'CON:'+doc,doc,kind:'CON',date:first.at,route:`Depozit central → ${partnerNames[first.partnerId]??first.partnerId}`,status,qty:sum(sent.length?sent:entries.filter(e=>e.type==='dispatch')),lines:entries.length,details:products||'Plată fără articole',warnings});
   }
   for(const m of movements){
      out.push({key:'STOC:'+m.id,doc:m.reference||m.id,kind:'STOC',date:m.date,route:'Depozit central',status:m.type,qty:m.quantity,lines:1,details:`${m.sku} / ${m.size} × ${m.quantity} (${m.before} → ${m.after})`,warnings:!Number.isFinite(m.quantity)||m.quantity<0?['Cantitate invalidă.']:[]});
   }
   return out.sort((a,b)=>b.date.localeCompare(a.date));
 },[transfers,consignmentEntries,movements,partnerNames,warehouseNames]);
 const issueCount=rows.filter(r=>r.warnings.length>0).length;
 const visible=rows.filter(r=>{if(filter==='issues'&&!r.warnings.length)return false;if(filter==='transit'&&r.status!=='În tranzit')return false;return [r.doc,r.route,r.details,r.status].join(' ').toLowerCase().includes(query.trim().toLowerCase())});
 const csv=()=>{const body=[['Tip','Document','Data','Ruta','Stare','Linii','Cantitate','Produse','Avertizări'],...visible.map(r=>[r.kind,r.doc,r.date,r.route,r.status,String(r.lines),String(r.qty),r.details,r.warnings.join('; ')])];const csv='\uFEFF'+body.map(x=>x.map(v=>'"'+v.replace(/"/g,'""')+'"').join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='ortomed_registru_documente_demo.csv';a.click();URL.revokeObjectURL(url)};
 return <section className="osdr">
  <header><div><h2>Registru unic de documente · DEMO</h2><p>Un singur loc pentru documentele TR, CON și mișcările de stoc. Registrul verifică istoricul existent, fără a modifica cantitățile.</p></div><button type="button" onClick={csv}>Export CSV</button></header>
  <div className="osdr-kpis"><span><strong>{rows.length}</strong> documente</span><span><strong>{rows.filter(r=>r.status==='În tranzit').length}</strong> în tranzit</span><span className={issueCount?'osdr-warn':''}><strong>{issueCount}</strong> cu avertizări</span></div>
  <div className="osdr-tools"><input aria-label="Caută document" placeholder="Caută nr. document, SKU, destinatar..." value={query} onChange={e=>{setQuery(e.target.value);setLimit(20)}}/><select aria-label="Filtru documente" value={filter} onChange={e=>{setFilter(e.target.value as typeof filter);setLimit(20)}}><option value="all">Toate documentele</option><option value="transit">Doar în tranzit</option><option value="issues">Cu avertizări</option></select></div>
  <div className="osdr-scroll"><table><thead><tr><th>Document</th><th>Data</th><th>Rută</th><th>Status</th><th>Cantitate</th><th>Detalii și control</th></tr></thead><tbody>{visible.slice(0,limit).map(r=><tr key={r.key}><td><b>{r.kind} · {r.doc}</b>{r.kind==='CON'&&<button type="button" className="osdr-link" onClick={()=>onOpenConsignment(r.doc)}>Deschide actul</button>}</td><td>{dateString(r.date)}</td><td>{r.route}</td><td><span className={r.status==='În tranzit'?'osdr-status transit':'osdr-status'}>{r.status}</span></td><td>{r.qty} buc.<small>{r.lines} înregistrări</small></td><td><span>{r.details}</span>{r.warnings.map((w,i)=><small className="osdr-error" key={i}>⚠ {w}</small>)}</td></tr>)}</tbody></table>{visible.length===0&&<p className="osdr-empty">Nu există documente pentru filtrul selectat.</p>}</div>
  <div className="osdr-foot"><span>Afișate {Math.min(limit,visible.length)} din {visible.length}</span>{limit<visible.length&&<button type="button" onClick={()=>setLimit(n=>n+20)}>Arată încă 20</button>}</div>
  <p className="osdr-note">Important: verificare locală orientativă; nu constituie jurnal contabil sau protecție împotriva operațiunilor simultane. Înainte de folosirea reală este necesară tranzacționarea pe server.</p>
 </section>;
}
