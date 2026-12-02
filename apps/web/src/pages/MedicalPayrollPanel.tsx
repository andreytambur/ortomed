import {useMemo,useState} from 'react';
import {Download,LockKeyhole,ShieldAlert} from 'lucide-react';
import type {BranchSale} from './BranchOperationsPanel';
import {scenarioForSale,calculatedScenarioAmount} from './medicalRateModel';
import type {RateScenario} from './medicalRateModel';
import './MedicalPayrollPanel.css';

type Doctor={id:string;name:string;institution:string};
type Props={doctors:Doctor[];sales:BranchSale[];rates:RateScenario[];actor:string;onAudit:(action:string,target:string,details:string)=>void};
type PayrollStatement={id:string;doctorId:string;month:string;createdAt:string;actor:string;documents:number;qty:number;salesTotal:number;grossVariable:number;items:{saleId:string;receiptId:string;sku:string;variant:string;qty:number;amount:number;rate:number;grossVariable:number}[]};
const KEY='ortomed_medical_payroll_statements_demo_v1';
const cash=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
const monthNow=()=>new Date().toISOString().slice(0,7);
function readStatements():PayrollStatement[]{try{const raw:unknown=JSON.parse(localStorage.getItem(KEY)??'[]');return Array.isArray(raw)?raw.filter((x):x is PayrollStatement=>Boolean(x&&typeof x==='object'&&typeof x.doctorId==='string'&&typeof x.month==='string'&&Array.isArray(x.items))):[]}catch{return []}}
function csv(v:unknown){let s=String(v??'');if(/^\s*[=+@\-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function download(file:string,rows:(string|number)[][]){const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(csv).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=file;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
export default function MedicalPayrollPanel({doctors,sales,rates,actor,onAudit}:Props){
 const [doctorId,setDoctorId]=useState(doctors[0]?.id??'');
 const [month,setMonth]=useState(monthNow());
 const [saved,setSaved]=useState(readStatements);
 const [message,setMessage]=useState('');
 const doctor=doctors.find(d=>d.id===doctorId);
 const closed=saved.find(s=>s.doctorId===doctorId&&s.month===month);
 const calculated=useMemo(()=>sales.filter(s=>s.doctorId===doctorId&&s.at.slice(0,7)===month).map(s=>{
   const original=s.returnOf?sales.find(x=>x.id===s.returnOf):undefined;const historical=scenarioForSale(rates,doctorId,original?.at??s.at);
   const rate=s.consultantRatePercent!==undefined?s.consultantRatePercent:historical?.ratePercent??null;
   const amount=Math.round(s.qty*s.unitPrice*100)/100;
   const gross=s.consultantGrossVariable!==undefined?s.consultantGrossVariable:(rate!==null?calculatedScenarioAmount(amount,rate):null);
   return {saleId:s.id,receiptId:s.receiptId??s.id,sku:s.sku,variant:s.size,qty:s.qty,amount,rate,grossVariable:gross};
 }),[sales,rates,doctorId,month]);
 const missing=calculated.some(x=>x.rate===null||x.grossVariable===null);
 const amount=calculated.reduce((n,x)=>n+x.amount,0);
 const gross=calculated.reduce((n,x)=>n+(x.grossVariable??0),0);
 const qty=calculated.reduce((n,x)=>n+x.qty,0);
 const docCount=new Set(calculated.map(x=>x.receiptId)).size;
 const final=closed?closed.items:calculated;
 const changedAfterClose=Boolean(closed&&(calculated.length!==closed.items.length||calculated.some(x=>{const prior=closed.items.find(i=>i.saleId===x.saleId);return !prior||prior.qty!==x.qty||prior.amount!==x.amount||prior.grossVariable!==x.grossVariable;})));
 const exportReport=()=>{
   if(!doctor)return;
   const rows:(string|number)[][]=[['ORTOMED — Centralizator componentă variabilă brută (DEMO)'],['Consultant',doctor.name],['Perioada',month],['Status',closed?'Închis DEMO':'Previzualizare'],['Vânzări MDL',closed?.salesTotal??amount],['Componentă variabilă brută MDL',closed?.grossVariable??(missing?'Cote lipsă':gross)],[],['Document','SKU','Mărime / parte','Buc.','Valoare MDL','Cotă %','Variabil brut MDL'],...final.map(x=>[x.receiptId,x.sku,x.variant,x.qty,x.amount,x.rate??'—',x.grossVariable??'—'])];
   download(`ORTOMED_consultant_${month}_${doctorId}.csv`,rows);
   onAudit('MEDICAL_PAYROLL_EXPORT',doctorId,`${actor} a exportat centralizatorul DEMO ${month} al consultantului ${doctor.name}.`);
 };
 const closeMonth=()=>{
   if(!doctor||closed||calculated.length===0||missing)return;
   // Local demo snapshot. Real payroll must be closed atomically on the authenticated backend.
   if(!window.confirm(`Închideți centralizatorul DEMO ${month} pentru ${doctor.name}? Suma brută variabilă: ${cash(gross)}. Aceasta nu reprezintă plata salariului.`))return;
   const item:PayrollStatement={id:`PAY-${month}-${doctorId}`,doctorId,month,createdAt:new Date().toISOString(),actor,documents:docCount,qty,salesTotal:amount,grossVariable:Math.round(gross*100)/100,items:calculated.map(x=>({...x,rate:x.rate!,grossVariable:x.grossVariable!}))};
   try{const next=[...saved,item];localStorage.setItem(KEY,JSON.stringify(next));setSaved(next);onAudit('MEDICAL_PAYROLL_CLOSE',item.id,`${actor} a închis centralizatorul DEMO ${month} pentru consultantul ${doctor.name}: ${cash(item.grossVariable)} brut variabil; ${docCount} documente, ${qty} produse. Fără plată efectuată.`);setMessage('Centralizator lunar DEMO închis. Nu a fost creată nicio plată.')}catch{setMessage('Nu s-a putut salva centralizatorul local.')}};
 return <section className="omp-root">
  <header><h3><LockKeyhole size={19}/> Centralizator lunar — doar administrator</h3><p>Componenta variabilă BRUTĂ pe baza vânzărilor asociate consultantului. Vânzătorul nu vede procentele sau salariul.</p></header>
  <div className="omp-controls"><label>Consultant<select value={doctorId} onChange={e=>{setDoctorId(e.target.value);setMessage('')}}><option value="">— Selectați —</option>{doctors.map(d=><option value={d.id} key={d.id}>{d.name}{d.institution?` · ${d.institution}`:''}</option>)}</select></label><label>Luna<input type="month" value={month} onChange={e=>{setMonth(e.target.value);setMessage('')}}/></label></div>
  {closed&&<div className="omp-closed"><LockKeyhole size={16}/> Centralizator închis la {new Date(closed.createdAt).toLocaleString('ro-MD')} de {closed.actor}. Valorile sunt păstrate ca instantaneu DEMO.</div>}
  <div className="omp-stats"><div><strong>{closed?.documents??docCount}</strong><small>Documente</small></div><div><strong>{closed?.qty??qty}</strong><small>Bucăți</small></div><div><strong>{cash(closed?.salesTotal??amount)}</strong><small>Vânzări asociate</small></div><div><strong>{closed?cash(closed.grossVariable):missing?'—':cash(gross)}</strong><small>Variabil brut · DEMO</small></div></div>
  {changedAfterClose&&<div className="omp-alert"><ShieldAlert size={17}/> După închiderea lunii au apărut vânzări noi sau modificări. Centralizatorul închis nu se rescrie. Este necesar document de corecție, care va fi implementat pe backend.</div>}
  {missing&&!closed&&<div className="omp-alert"><ShieldAlert size={17}/> Există vânzări fără cotă valabilă la data vânzării. Configurați istoricul cotelor în „Cotă salarială” înainte de închiderea lunii. Valorile fără cotă nu sunt estimate automat.</div>}
  <div className="omp-scroll"><table><thead><tr><th>Document</th><th>SKU / variantă</th><th>Buc.</th><th>Valoare</th><th>Cotă</th><th>Variabil brut</th></tr></thead><tbody>{final.map(x=><tr key={x.saleId}><td>{x.receiptId}</td><td>{x.sku}<small>{x.variant}</small></td><td>{x.qty}</td><td>{cash(x.amount)}</td><td>{x.rate===null?'—':`${x.rate.toFixed(2)}%`}</td><td>{x.grossVariable===null?'—':cash(x.grossVariable)}</td></tr>)}{final.length===0&&<tr><td colSpan={6}>Nu există vânzări în luna selectată.</td></tr>}</tbody></table></div>
  <div className="omp-actions"><button type="button" onClick={exportReport} disabled={!doctor||final.length===0}><Download size={16}/> Export CSV / Excel</button><button type="button" onClick={closeMonth} disabled={!doctor||!!closed||missing||!calculated.length}>Închide luna (DEMO)</button></div>
  {message&&<p role="status">{message}</p>}
  <p className="omp-note">DEMO local: fără autentificare reală și fără confidențialitate față de o persoană cu acces la browser. Nu este un stat oficial de salarii: rețineri, impozite și salariu fix nu sunt incluse. Retururile clienților înregistrate prin modulul de casă apar ca ajustări negative în luna returului; centralizatoarele închise nu se rescriu. La implementarea backend, calculul și autorizarea vor fi pe server.</p>
 </section>
}
