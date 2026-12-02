import {useEffect,useState} from 'react';
import './OrderLineEditor.css';
type ProductOption={id:string;name:string;sizes:string[];category:string;price:number};
export type EditableOrderLine={id:string;size:string;side:'Universal'|'Stâng'|'Drept';qty:number;unit:number};
type IncomingLine={id:string;qty:number;unit:number;variant:string};
type Props={orderId:string;lines:IncomingLine[];products:ProductOption[];editable:boolean;onSave:(lines:EditableOrderLine[])=>string|null};
function splitVariant(value:string):{size:string;side:EditableOrderLine['side']}{
 const [size,...extra]=value.split(' / ');const v=extra.join(' / ').toLowerCase();
 return {size:size.trim(),side:v.includes('stâng')||v.includes('лев')?'Stâng':v.includes('drept')||v.includes('прав')?'Drept':'Universal'};
}
export default function OrderLineEditor({lines,products,editable,onSave}:Props){
 const toDraft=()=>lines.map(l=>({id:l.id,qty:l.qty,unit:l.unit,...splitVariant(l.variant)}));
 const [draft,setDraft]=useState<EditableOrderLine[]>(toDraft);
 const [editing,setEditing]=useState(false);
 const [feedback,setFeedback]=useState('');
 useEffect(()=>{if(!editing)setDraft(toDraft())},[lines,editing]);
 const change=(index:number,part:Partial<EditableOrderLine>)=>setDraft(old=>old.map((l,i)=>i===index?{...l,...part}:l));
 const add=()=>{const p=products[0];if(!p)return;setDraft(old=>[...old,{id:p.id,size:p.sizes[0]??'',side:'Universal',qty:1,unit:p.price}]);setFeedback('')};
 const save=()=>{const error=onSave(draft);if(error){setFeedback(error);return}setEditing(false);setFeedback('Modificările au fost salvate și înregistrate în jurnal.')};
 return <div className="ort-ole">
 {!editing?<div className="ort-ole-summary">{lines.map((l,i)=><p key={i}><strong>{l.id}</strong> — {l.variant?l.variant.replace(' / ', ' · '):'Mărime neînregistrată'} · {l.qty} buc.</p>)}{editable&&<button type="button" className="ort-ole-primary" onClick={()=>{setDraft(toDraft());setFeedback('');setEditing(true)}}>Modifică / adaugă produs</button>}{!editable&&<small>Modificarea este indisponibilă după alocare, expediere, anulare sau finalizare.</small>}</div>:
 <div className="ort-ole-editor"><p>Corectați mărimea / partea ori adăugați produsele cerute telefonic.</p>{draft.map((line,i)=>{const product=products.find(p=>p.id===line.id);const supportsSide=Boolean(product&&['knee','ankle','hand'].includes(product.category));return <div key={i} className="ort-ole-line"><label>Produs / SKU<select value={line.id} onChange={e=>{const p=products.find(x=>x.id===e.target.value);if(p)change(i,{id:p.id,size:p.sizes[0]??'',side:'Universal',unit:p.price})}}>{products.map(p=><option key={p.id} value={p.id}>{p.id} · {p.name}</option>)}</select></label><label>Mărime<select value={line.size} onChange={e=>change(i,{size:e.target.value})}><option value="">Alege mărimea</option>{(product?.sizes??[]).map(sz=><option key={sz} value={sz}>{sz}</option>)}</select></label><label>Partea<select value={supportsSide?line.side:'Universal'} disabled={!supportsSide} onChange={e=>change(i,{side:e.target.value as EditableOrderLine['side']})}><option value="Universal">Universal</option><option value="Stâng">Stâng</option><option value="Drept">Drept</option></select></label><label>Cantitate<input type="number" min="1" max="9999" step="1" value={line.qty} onChange={e=>change(i,{qty:Number(e.target.value)})}/></label><label>Preț / buc. (MDL)<input type="number" min="0" step="0.01" value={line.unit} onChange={e=>change(i,{unit:Number(e.target.value)})}/></label><button type="button" className="ort-ole-remove" onClick={()=>setDraft(old=>old.filter((_,j)=>j!==i))}>Elimină</button></div>})}<div className="ort-ole-actions"><button type="button" onClick={add}>+ Adaugă alt produs</button><strong>Total: {draft.reduce((n,l)=>n+l.qty*l.unit,0).toFixed(2)} MDL</strong><button type="button" className="ort-ole-primary" onClick={save}>Salvează modificările</button><button type="button" onClick={()=>{setEditing(false);setFeedback('')}}>Renunță</button></div></div>}
 {feedback&&<p role="status" className="ort-ole-feedback">{feedback}</p>}
 <small>DEMO: verificarea variantelor se face la depozitul central pe SKU, mărime și parte. Filialele și consignația necesită migrare separată.</small>
 </div>
}
