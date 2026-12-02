import {useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {Plus,Trash2,Stethoscope,ShoppingCart} from 'lucide-react';
import {products} from '../data/products';
import {variantOptions} from '../store/stockVariantOptions';
import type {BranchSale} from './BranchOperationsPanel';
import './MedicalSaleComposer.css';

export type MedicalSaleLine={sku:string;size:string;qty:number;unitPrice:number};
type Doctor={id:string;name:string;institution:string;status:'active'|'inactive'};
type Props={warehouseId:string;employeeId:string;employeeName:string;freeStock:(sku:string,size:string)=>number;onSubmitBatch:(rows:BranchSale[])=>string|null};
const KEY='ortomed_medical_doctors_demo_v1';
const fmt=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
const validMoney=(n:number)=>Number.isFinite(n)&&n>=0&&Math.abs(Math.round(n*100)-n*100)<0.000001;
function doctorsRead():Doctor[]{try{const d:unknown=JSON.parse(localStorage.getItem(KEY)??'[]');return Array.isArray(d)?d.filter((x):x is Doctor=>Boolean(x&&typeof x==='object'&&typeof x.id==='string'&&typeof x.name==='string'&&x.status==='active')):[]}catch{return []}}
export default function MedicalSaleComposer({warehouseId,employeeId,employeeName,freeStock,onSubmitBatch}:Props){
 const doctors=useMemo(doctorsRead,[]);
 const [doctorId,setDoctorId]=useState('');
 const [sku,setSku]=useState(products[0]?.id??'');
 const [size,setSize]=useState('');
 const [qty,setQty]=useState('1');
 const [price,setPrice]=useState(String(products[0]?.price??0));
 const [payment,setPayment]=useState<BranchSale['payment']>('cash');
 const [rows,setRows]=useState<MedicalSaleLine[]>([]);
 const [error,setError]=useState('');
 const [success,setSuccess]=useState('');
 const product=products.find(p=>p.id===sku);
 const sizes=variantOptions(sku,product?.sizes??[]);
 const selectedSize=sizes.includes(size)?size:sizes[0]??'';
 const enteredQty=Number(qty),enteredPrice=Number(price);
 const stagedFor=(id:string,variant:string)=>rows.reduce((sum,row)=>sum+(row.sku===id&&row.size===variant?row.qty:0),0);
 const available=Math.max(0,freeStock(sku,selectedSize)-stagedFor(sku,selectedSize));
 const total=rows.reduce((sum,row)=>sum+row.qty*row.unitPrice,0);
 const append=()=>{
  setError('');setSuccess('');
  if(!product||!selectedSize){setError('Selectați produsul și varianta disponibilă.');return;}
  if(!Number.isSafeInteger(enteredQty)||enteredQty<=0){setError('Cantitatea trebuie să fie un număr întreg pozitiv.');return;}
  if(!validMoney(enteredPrice)){setError('Prețul trebuie să fie pozitiv, cu cel mult două zecimale.');return;}
  if(enteredQty>available){setError(`Stoc insuficient: ${sku} / ${selectedSize}. Disponibil ${available}, solicitat ${enteredQty}.`);return;}
  setRows(prev=>[...prev,{sku,size:selectedSize,qty:enteredQty,unitPrice:enteredPrice}]);setQty('1');
 };
 const submit=(e:FormEvent)=>{
  e.preventDefault();setError('');setSuccess('');
  const doctor=doctors.find(d=>d.id===doctorId&&d.status==='active');
  if(!doctor){setError('Selectați un medic activ din registru.');return;}
  if(rows.length===0){setError('Adăugați cel puțin un produs în document.');return;}
  if(!warehouseId){setError('Selectați filiala.');return;}
  const id=`MEDSALE-${Date.now()}-${Math.random().toString(36).slice(2,8).toUpperCase()}`;
  if(!window.confirm(`Înregistrați vânzarea ${id} cu ${rows.length} poziții, asociată medicului ${doctor.name}?`))return;
  const when=new Date().toISOString();
  const sales:BranchSale[]=rows.map((row,i)=>({id:`${id}-${i+1}`,receiptId:id,doctorId,doctorName:doctor.name,warehouseId,sku:row.sku,size:row.size,qty:row.qty,unitPrice:row.unitPrice,payment,at:when,employeeId,employeeName,comment:'Vânzare asociată recomandării medicului (DEMO)'}));
  const problem=onSubmitBatch(sales);
  if(problem){setError(problem);return;}
  setSuccess(`Vânzare ${id} înregistrată: ${fmt(total)}. Istoricul medicului a fost actualizat în registrul DEMO.`);setRows([]);
 };
 return <form className="msc-root" onSubmit={submit}>
  <div className="msc-heading"><Stethoscope size={20}/><div><strong>Vânzare pe recomandarea unui medic</strong><small>Medicul se selectează la vânzare; nu este necesar un cod emis anterior.</small></div></div>
  <p className="msc-caution">DEMO local. Nu introduceți date despre pacient sau diagnostic. Cotele salariale și sumele aferente nu sunt afișate vânzătorului. Operațiunea nu efectuează plăți salariale.</p>
  <label>Medic recomandant *<select required value={doctorId} onChange={e=>setDoctorId(e.target.value)}><option value="">— Selectați medicul —</option>{doctors.map(d=><option key={d.id} value={d.id}>{d.name}{d.institution?` · ${d.institution}`:''}</option>)}</select></label>
  {doctors.length===0&&<p className="msc-caution">Nu există medici activi. Administratorul îi poate înregistra la Colaboratori medicali.</p>}
  <div className="msc-grid">
   <label className="msc-wide">Produs / SKU<select value={sku} onChange={e=>{setSku(e.target.value);setSize('');setPrice(String(products.find(p=>p.id===e.target.value)?.price??0))}}>{products.map(p=><option key={p.id} value={p.id}>{p.id} · {p.nameRo}</option>)}</select></label>
   <label>Mărime / Partea<select value={selectedSize} onChange={e=>setSize(e.target.value)}>{sizes.map(v=><option key={v} value={v}>{v} · liber {Math.max(0,freeStock(sku,v)-stagedFor(sku,v))} buc.</option>)}</select></label>
   <label>Cantitate<input value={qty} onChange={e=>setQty(e.target.value)} type="number" min="1" step="1" required/></label>
   <label>Preț / buc. (MDL)<input value={price} onChange={e=>setPrice(e.target.value)} type="number" min="0" step="0.01" required/></label>
   <label>Plată<select value={payment} onChange={e=>setPayment(e.target.value as BranchSale['payment'])}><option value="cash">Numerar</option><option value="card">Card</option><option value="transfer">Transfer bancar</option></select></label>
  </div>
  <div className="msc-actions"><span>Disponibil: <b>{available} buc.</b></span><button type="button" onClick={append}><Plus size={16}/> Adaugă produs în vânzare</button></div>
  {rows.length>0&&<div className="msc-scroll"><table><thead><tr><th>SKU</th><th>Mărime / Partea</th><th>Qty</th><th>Preț</th><th>Total</th><th></th></tr></thead><tbody>{rows.map((r,i)=><tr key={i}><td>{r.sku}</td><td>{r.size}</td><td>{r.qty}</td><td>{fmt(r.unitPrice)}</td><td>{fmt(r.qty*r.unitPrice)}</td><td><button type="button" aria-label="Elimină poziția" onClick={()=>setRows(list=>list.filter((_,j)=>j!==i))}><Trash2 size={15}/></button></td></tr>)}</tbody></table></div>}
  <div className="msc-footer"><strong>Total: {fmt(total)}</strong><button type="submit" disabled={rows.length===0||!doctorId}><ShoppingCart size={16}/> Înregistrează vânzarea (DEMO)</button></div>
  {error&&<p role="alert" className="msc-error">{error}</p>}{success&&<p role="status" className="msc-success">{success}</p>}
 </form>;
}
