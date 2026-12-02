import {useMemo,useState} from 'react';
import {Building2,Download,Info,PackageCheck,Search} from 'lucide-react';
import {products} from '../data/products';
import type {ConsignmentEntry} from './ConsignmentPanel';
import './PartnerWarehouseOverview.css';

type Partner={id:string;name:string;discount:number;status?:string};
type Props={partners:Partner[];entries:ConsignmentEntry[];heading?:string};
type Line={partnerId:string;partner:string;sku:string;product:string;size:string;onHand:number;dispatched:number;inTransit:number;sold:number;returned:number;unit:number;value:number};
const fmt=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
const csvCell=(v:unknown)=>'"'+String(v??'').replace(/"/g,'""')+'"';
const download=(filename:string,lines:string[][])=>{const data='\ufeff'+lines.map(l=>l.map(csvCell).join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
export default function PartnerWarehouseOverview({partners,entries,heading='Stocuri la partenerii în consignație'}:Props){
 const [partnerFilter,setPartnerFilter]=useState('all');
 const [search,setSearch]=useState('');
 const lines=useMemo<Line[]>(()=>{
  const byKey=new Map<string,Line>();
  const partnerNames=new Map(partners.map(p=>[p.id,p.name]));
  const names=new Map(products.map(p=>[p.id,p.nameRo]));
  for(const e of entries){
   if(e.type==='payment'||!e.sku||!e.size)continue;
   const k=JSON.stringify([e.partnerId,e.sku,e.size]);
   let line=byKey.get(k);
   if(!line){line={partnerId:e.partnerId,partner:partnerNames.get(e.partnerId)??`Partener indisponibil (${e.partnerId})`,sku:e.sku,product:names.get(e.sku)??e.sku,size:e.size,onHand:0,dispatched:0,inTransit:0,sold:0,returned:0,unit:0,value:0};byKey.set(k,line)}
   const q=e.qty??0;
   if(e.type==='dispatch'){line.onHand+=q;line.dispatched+=q;line.unit=e.unit??0}
   if(e.type==='shipment'){line.dispatched+=q;line.inTransit+=q;line.unit=e.unit??0}
   if(e.type==='receipt'){line.onHand+=q;line.inTransit-=q;line.unit=e.unit??0}
   if(e.type==='sale'){line.onHand-=q;line.sold+=q}
   if(e.type==='return'){line.onHand-=q;line.returned+=q}
  }
  return [...byKey.values()].map(x=>({...x,value:x.onHand*x.unit})).sort((a,b)=>a.partner.localeCompare(b.partner)||a.sku.localeCompare(b.sku)||a.size.localeCompare(b.size));
 },[entries,partners]);
 const visible=lines.filter(l=>(partnerFilter==='all'||partnerFilter===l.partnerId)&&(!search||`${l.partner} ${l.sku} ${l.product} ${l.size}`.toLowerCase().includes(search.toLowerCase())));
 const onHand=visible.reduce((n,l)=>n+l.onHand,0);
 const value=visible.reduce((n,l)=>n+l.value,0);
 const discrepancies=lines.filter(l=>l.onHand<0);
 const exportCsv=()=>download('ORTOMED_stocuri_parteneri_consignment.csv',[
  ['Partener','SKU','Produs','Marime / parte','Expediat','In tranzit','Vandut','Returnat','Stoc ramas','Pret ultima predare MDL','Valoare estimata MDL'],
  ...visible.map(x=>[x.partner,x.sku,x.product,x.size,String(x.dispatched),String(x.inTransit),String(x.sold),String(x.returned),String(x.onHand),String(x.unit),String(x.value)])
 ]);
 return <section className="opw-wrap">
  <div className="opw-header"><div><h2><Building2 size={22}/> {heading}</h2><p>Locații distincte de filialele proprii. Stocul este calculat din predări, vânzări și retururi, fără dublarea mișcărilor din depozitul central.</p></div><button type="button" onClick={exportCsv}><Download size={16}/> Export CSV</button></div>
  <div className="opw-filters"><label>Partener<select value={partnerFilter} onChange={e=>setPartnerFilter(e.target.value)}><option value="all">Toți partenerii</option>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Caută SKU / mărime / parte<div className="opw-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Ex. ORT-001, XL"/></div></label></div>
  <div className="opw-stats"><div><span>Stoc la parteneri (selecție)</span><strong>{onHand} buc.</strong></div><div><span>Valoare estimată de predare</span><strong>{fmt(value)} MDL</strong></div><div><span>Parteneri cu operațiuni</span><strong>{new Set(visible.map(l=>l.partnerId)).size}</strong></div></div>
  {discrepancies.length>0&&<p className="opw-error">Atenție: {discrepancies.length} poziții au sold negativ. Verificați registrul de consignație.</p>}
  <div className="opw-table"><table><thead><tr><th>Partener / locație</th><th>SKU / produs</th><th>Mărime / parte</th><th>Expediat</th><th>În tranzit</th><th>Vândut</th><th>Returnat</th><th>Rămas</th><th>Valoare MDL</th></tr></thead><tbody>{visible.length===0?<tr><td colSpan={9} className="opw-empty">Nu există operațiuni pentru selecția curentă.</td></tr>:visible.map(l=><tr key={`${l.partnerId}|${l.sku}|${l.size}`}><td>{l.partner}</td><td><strong>{l.sku}</strong><small>{l.product}</small></td><td>{l.size}</td><td>{l.dispatched}</td><td>{l.inTransit}</td><td>{l.sold}</td><td>{l.returned}</td><td className={l.onHand<0?'opw-negative':'opw-quantity'}>{l.onHand}</td><td>{fmt(l.value)}</td></tr>)}</tbody></table></div>
  <div className="opw-note"><PackageCheck size={17}/><span>Un bun expediat în consignație este scăzut deja din stocul central de modulul Consignație. Bunurile în tranzit sunt raportate separat și intră în stocul partenerului numai după recepția confirmată de administrator (DEMO).</span></div>
  <div className="opw-note"><Info size={17}/><span>DEMO: valorile se bazează pe ultima valoare unitară de predare pe SKU și mărime. Nu reprezintă evaluare FIFO, stoc sincronizat între dispozitive sau document contabil.</span></div>
 </section>;
}
