import {useMemo,useState} from 'react';
import {ArrowRight,AlertTriangle,ChevronLeft,ChevronRight,Download,ImageOff,PackageCheck,Search,Truck,Warehouse} from 'lucide-react';
import {products} from '../data/products';
import {variantOptions,variantPhysical,usesSide} from '../store/stockVariantOptions';
import {SIDES,stockVariantKey,splitStockVariant} from '../store/centralAvailability';
import './CentralWarehousePanel.css';

type Item={id:string;stock:number;cost:number;active:boolean;stockBySize?:Record<string,number>;stockByVariant?:Record<string,number>};
type Order={id:string;status:string;assignedWarehouseId?:string;centralShippedAt?:string;requestedSizes?:{id:string;size:string;qty:number}[]};
type Transfer={from:string;status:string;sku:string;size:string;qty:number};
type Props={items:Item[];orders:Order[];transfers:Transfer[];onGoProducts:()=>void;onGoMovements:()=>void;onGoTransfers:()=>void;onGoReports:()=>void};
type StockRow={key:string;sku:string;name:string;image:string;variant:string;physical:number;reserved:number;available:number;configured:boolean;unallocated:boolean;cost:number;active:boolean};
const fmt=(n:number)=>new Intl.NumberFormat('ro-MD',{maximumFractionDigits:0}).format(n);
const money=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
function csvCell(x:unknown){return '"'+String(x??'').replace(/"/g,'""')+'"'}
function download(rows:StockRow[]){
 const lines=[['SKU','Produs','Mărime / Parte','Stoc fizic','Rezervat','Disponibil','Cost unitar','Status'],...rows.map(r=>[r.sku,r.name,r.variant,String(r.physical),String(r.reserved),String(r.available),String(r.cost),!r.configured?'Nerepartizat':r.active?'Activ':'Inactiv'])];
 const blob=new Blob(['\ufeff'+lines.map(row=>row.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download='ortomed_depozit_central_demo.csv';anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function CentralWarehousePanel({items,orders,transfers,onGoProducts,onGoMovements,onGoTransfers,onGoReports}:Props){
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState<'all'|'positive'|'empty'|'issues'>('all');
 const [pageSize,setPageSize]=useState<25|50|100>(25);
 const [page,setPage]=useState(1);
 const rows=useMemo<StockRow[]>(()=>{
  const result:StockRow[]=[];
  for(const item of items){
   const product=products.find(p=>p.id===item.id);
   const sizes=Array.from(new Set([...(product?.sizes??[]),...Object.keys(item.stockBySize??{})]));
   const options=variantOptions(item.id,sizes.length?sizes:['Universal']);
   for(const variant of options){
    const {size}=splitStockVariant(variant);
    const allocated=SIDES.reduce((total,side)=>total+(item.stockByVariant?.[stockVariantKey(size,side)]??0),0);
    const configured=item.stockBySize?.[size]!==undefined&&(!usesSide(item.id)||(Boolean(item.stockByVariant)&&allocated===item.stockBySize[size]));
    const physical=configured?variantPhysical(item,item.id,variant):0;
    const reserved=orders.reduce((total,order)=>{
     if(order.status!=='processing'||order.assignedWarehouseId||order.centralShippedAt)return total;
     return total+(order.requestedSizes??[]).reduce((acc,line)=>{
      if(line.id!==item.id)return acc;
      const actual=splitStockVariant(line.size);
      return acc+(line.size===variant||(!usesSide(item.id)&&actual.size===size)?line.qty:0);
     },0);
    },0);
    result.push({key:item.id+'|'+variant,sku:item.id,name:product?.nameRo??item.id,image:product?.image??'',variant,physical,reserved,available:item.active&&configured?Math.max(0,physical-reserved):0,configured,unallocated:!configured,cost:Number(item.cost)||0,active:item.active});
   }
  }
  return result;
 },[items,orders]);
 const filtered=rows.filter(row=>{
  const matches=(row.sku+' '+row.name+' '+row.variant).toLowerCase().includes(query.trim().toLowerCase());
  return matches&&(filter==='all'||(filter==='positive'&&row.available>0)||(filter==='empty'&&row.available===0)||(filter==='issues'&&(!row.configured||row.reserved>row.physical)));
 });
 const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
 const currentPage=Math.min(page,pageCount);
 const pageStart=(currentPage-1)*pageSize;
 const visibleRows=filtered.slice(pageStart,pageStart+pageSize);
 const pageNumbers=Array.from({length:pageCount},(_,i)=>i+1).filter(n=>n===1||n===pageCount||Math.abs(n-currentPage)<=2);
 const setSearch=(value:string)=>{setQuery(value);setPage(1)};
 const setStockFilter=(value:typeof filter)=>{setFilter(value);setPage(1)};
 const setRowsPerPage=(value:25|50|100)=>{setPageSize(value);setPage(1)};
 const physical=rows.reduce((n,r)=>n+r.physical,0),reserved=rows.reduce((n,r)=>n+r.reserved,0),available=rows.reduce((n,r)=>n+r.available,0);
 const issues=rows.filter(r=>!r.configured||r.reserved>r.physical);
 const transit=transfers.filter(t=>t.from==='central'&&t.status==='in_transit').reduce((n,t)=>n+t.qty,0);
 const value=rows.reduce((n,r)=>n+r.physical*r.cost,0);
 return <section className="cw-root">
  <div className="cw-heading"><div><h2><Warehouse size={25}/> Depozit central — ORTOMED Bălți</h2><p>O singură evidență a stocului fizic, rezervat și disponibil pentru fiecare SKU, mărime și parte. Valorile provin din gestiunea existentă, nu dintr-un depozit nou.</p></div><button className="cw-export" type="button" onClick={()=>download(filtered)}><Download size={17}/> Export CSV</button></div>
  <div className="cw-stats"><div><small>Stoc fizic repartizat</small><strong>{fmt(physical)} buc.</strong></div><div><small>Rezervat pentru comenzi</small><strong>{fmt(reserved)} buc.</strong></div><div><small>Stoc disponibil</small><strong>{fmt(available)} buc.</strong></div><div><small>Transferuri interne în tranzit</small><strong>{fmt(transit)} buc.</strong></div></div>
  <p className="cw-value">Valoare orientativă a stocului repartizat, la cost de referință: <strong>{money(value)}</strong></p>
  {issues.length>0&&<div className="cw-warning" role="status"><AlertTriangle size={19}/><span><strong>{issues.length} variante necesită verificare.</strong> Lipsesc repartizări pe mărimi/părți sau există rezerve mai mari decât stocul. Cantitățile nerepartizate nu sunt considerate disponibile.</span><button type="button" onClick={onGoProducts}>Configurează stocul <ArrowRight size={15}/></button></div>}
  <div className="cw-shortcuts"><button type="button" className="cw-dispatch-link" onClick={()=>document.getElementById('central-dispatch-form')?.scrollIntoView({behavior:'smooth',block:'start'})}><Truck size={17}/> Expediere către filială / partener</button><button type="button" onClick={onGoProducts}><PackageCheck size={17}/> Produse și stocuri</button><button type="button" onClick={onGoMovements}><PackageCheck size={17}/> Înregistrează mișcare</button><button type="button" onClick={onGoTransfers}><Truck size={17}/> Transferuri / recepții</button><button type="button" onClick={onGoReports}><ArrowRight size={17}/> Rapoarte și inventariere</button></div>
  <div className="cw-controls"><label><Search size={17}/><input value={query} onChange={e=>setSearch(e.target.value)} placeholder="Caută SKU, produs, mărime sau parte"/></label><select value={filter} onChange={e=>setStockFilter(e.target.value as typeof filter)} aria-label="Filtru stoc"><option value="all">Toate variantele</option><option value="positive">Disponibile</option><option value="empty">Fără disponibilitate</option><option value="issues">Necesită verificare</option></select></div>
  <div className="cw-pagination" role="navigation" aria-label="Paginare produse depozit central">
   <div className="cw-page-summary" aria-live="polite">Afișare <strong>{filtered.length?pageStart+1:0}–{Math.min(pageStart+pageSize,filtered.length)}</strong> din <strong>{filtered.length}</strong> variante · Pagina {currentPage} din {pageCount}</div>
   <label className="cw-page-size">Rânduri / pagină <select aria-label="Rânduri pe pagină" value={pageSize} onChange={e=>setRowsPerPage(Number(e.target.value) as 25|50|100)}><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
   <div className="cw-page-actions">
    <button type="button" disabled={currentPage===1} onClick={()=>setPage(Math.max(1,currentPage-1))}><ChevronLeft size={16}/> Înapoi</button>
    {pageNumbers.map((number,index)=><span key={number} className="cw-page-number-group">{index>0&&number-pageNumbers[index-1]>1&&<span className="cw-page-ellipsis">…</span>}<button type="button" aria-label={'Pagina '+number} aria-current={number===currentPage?'page':undefined} className={number===currentPage?'cw-page-active':''} onClick={()=>setPage(number)}>{number}</button></span>)}
    <button type="button" disabled={currentPage===pageCount} onClick={()=>setPage(Math.min(pageCount,currentPage+1))}>Înainte <ChevronRight size={16}/></button>
   </div>
  </div>
  <div className="cw-scroll"><table><thead><tr><th>Foto</th><th>SKU</th><th>Produs</th><th>Mărime / Parte</th><th>Stoc fizic</th><th>Rezervat</th><th>Disponibil</th><th>Stare</th></tr></thead><tbody>{visibleRows.map(row=><tr key={row.key}><td><ProductThumbnail src={row.image} name={row.name}/></td><td><strong>{row.sku}</strong></td><td className="cw-product-name">{row.name}</td><td>{row.variant}</td><td>{row.configured?fmt(row.physical):'—'}</td><td>{fmt(row.reserved)}</td><td><strong className={row.available?'cw-good':'cw-zero'}>{fmt(row.available)}</strong></td><td>{!row.configured?<span className="cw-pill cw-pill-warn">Nerepartizat</span>:!row.active?<span className="cw-pill cw-pill-warn">Inactiv</span>:row.reserved>row.physical?<span className="cw-pill cw-pill-warn">Rezervă insuficientă</span>:row.available>0?<span className="cw-pill cw-pill-ok">Disponibil</span>:<span className="cw-pill">Epuizat</span>}</td></tr>)}{visibleRows.length===0&&<tr><td colSpan={8}>Nu există produse pentru filtrul selectat.</td></tr>}</tbody></table></div>
  <div className="cw-pagination cw-pagination-bottom" role="navigation" aria-label="Paginare produse depozit central jos">
   <span className="cw-page-summary">Pagina {currentPage} / {pageCount} · {filtered.length} variante</span>
   <div className="cw-page-actions"><button type="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={16}/> Înapoi</button><button type="button" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>Înainte <ChevronRight size={16}/></button></div>
  </div>
  <p className="cw-footnote">DEMO: date locale în acest browser. Rezervele provin din comenzile centrale aflate în procesare. Tranzitul afișat reprezintă transferurile interne; consignările sunt evidențiate separat în modulul lor. Pentru mișcări sau modificări folosiți modulele existente. Nu reprezintă contabilitate fiscală și nu există sincronizare între dispozitive.</p>
 </section>
}

function ProductThumbnail({src,name}:{src:string;name:string}){
 const [failed,setFailed]=useState(false);
 if(!src||failed)return <div className="cw-thumb cw-thumb-empty" role="img" aria-label={'Fără fotografie: '+name}><ImageOff size={18}/></div>;
 return <img className="cw-thumb" src={src} alt={name} loading="lazy" onError={()=>setFailed(true)}/>;
}
