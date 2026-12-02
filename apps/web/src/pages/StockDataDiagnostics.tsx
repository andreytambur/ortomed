import {useMemo,useState} from 'react';
import {AlertTriangle,ChevronDown,ChevronUp,CheckCircle2,Warehouse} from 'lucide-react';
import {products} from '../data/products';
import {usesSide,SIDES,stockVariantKey} from '../store/centralAvailability';
import './StockDataDiagnostics.css';

type Item={id:string;stock:number;stockBySize?:Record<string,number>;stockByVariant?:Record<string,number>;active:boolean};
type Issue={key:string;sku:string;variant:string;message:string};
type Props={items:Item[];onOpenStock:()=>void};
export default function StockDataDiagnostics({items,onOpenStock}:Props){
 const [expanded,setExpanded]=useState(false);
 const result=useMemo(()=>{
  const issues:Issue[]=[];
  for(const item of items){
   const product=products.find(p=>p.id===item.id);
   if(!product||!item.active)continue;
   const sizes=product.sizes?.length?product.sizes:['Universal'];
   for(const size of sizes){
    const count=item.stockBySize?.[size];
    if(count===undefined){issues.push({key:item.id+'-'+size,sku:item.id,variant:size,message:'Stocul pe mărime nu este configurat'});continue;}
    if(!Number.isSafeInteger(count)||count<0){issues.push({key:item.id+'-'+size,sku:item.id,variant:size,message:'Cantitate invalidă în stocul pe mărime'});continue;}
    if(usesSide(item.id)){
     const values=SIDES.map(side=>item.stockByVariant?.[stockVariantKey(size,side)]);
     if(values.some(v=>v===undefined)){
      issues.push({key:item.id+'-'+size,sku:item.id,variant:size,message:'Repartizarea Stâng / Drept / Universal este incompletă'});
     }else if(values.some(v=>!Number.isSafeInteger(v)||Number(v)<0)){
      issues.push({key:item.id+'-'+size,sku:item.id,variant:size,message:'Cantitate invalidă pe partea produsului'});
     }else if(values.reduce<number>((sum,v)=>sum+Number(v),0)!==count){
      issues.push({key:item.id+'-'+size,sku:item.id,variant:size,message:'Total pe părți diferit de totalul mărimii'});
     }
    }
   }
  }
  return issues;
 },[items]);
 return <section className="oa-stock-diagnostic" aria-label="Control integritate stoc">
  <div className="oa-stock-diagnostic-header">
   {result.length?<AlertTriangle size={21}/>:<CheckCircle2 size={21}/>}
   <div><h2>Controlul datelor de stoc</h2><p>{result.length?`${result.length} variante necesită verificare înainte de vânzare sau transfer.`:'Nu au fost găsite neconcordanțe în repartizarea stocurilor configurate.'}</p></div>
   <button type="button" className="oa-stock-diagnostic-toggle" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>{expanded?'Ascunde':'Vezi detalii'} {expanded?<ChevronUp size={15}/>:<ChevronDown size={15}/>}</button>
  </div>
  {expanded&&<div className="oa-stock-diagnostic-detail">
   {result.length===0?<p>Verificarea locală a trecut. Acest rezultat nu înlocuiește inventarierea fizică sau validarea serverului.</p>:<>
    <p>Exemple de neconcordanțe ({Math.min(result.length,12)} din {result.length}):</p>
    <ul>{result.slice(0,12).map(issue=><li key={issue.key}><strong>{issue.sku} / {issue.variant}</strong> — {issue.message}</li>)}</ul>
    <button type="button" onClick={onOpenStock}><Warehouse size={16}/> Deschide Produse și stocuri</button>
   </>}
  </div>}
  <small>Diagnostic read-only · DEMO. Nu modifică stocul și nu distribuie automat cantități pe părți.</small>
 </section>
}
