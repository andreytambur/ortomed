import {useMemo, useState} from 'react';
import {CalendarDays, Download, FileText, Printer} from 'lucide-react';
import type {BranchSale} from './BranchOperationsPanel';
import './DoctorSalesReport.css';
import {scenarioForSale,calculatedScenarioAmount} from './medicalRateModel';
import type {RateScenario} from './medicalRateModel';

type DoctorRecord={id:string;name:string;institution:string;specialty:string;status:'active'|'inactive'};
type Props={doctors:DoctorRecord[];sales:BranchSale[];onAudit:(action:string,target:string,details:string)=>void;actor:string;rateScenarios:RateScenario[]};
type Period='thisMonth'|'lastMonth'|'quarter'|'all'|'custom';
const money=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
const isoLocal=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const lineValue=(s:BranchSale)=>s.qty*s.unitPrice;
const clean=(s:unknown)=>String(s??'').replace(/\s+/g,' ').trim();
const safeHtml=(s:unknown)=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
function csvCell(value:unknown){let raw=String(value??'');if(/^\s*[=+@\-]/.test(raw))raw="'"+raw;return '"'+raw.replace(/"/g,'""')+'"'}
function downloadCsv(name:string,rows:(string|number)[][]){const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
function bounds(mode:Period,from:string,to:string){const now=new Date();if(mode==='all')return {from:'',to:''};if(mode==='custom')return {from,to};if(mode==='thisMonth')return {from:isoLocal(new Date(now.getFullYear(),now.getMonth(),1)),to:isoLocal(new Date(now.getFullYear(),now.getMonth()+1,0))};if(mode==='lastMonth')return {from:isoLocal(new Date(now.getFullYear(),now.getMonth()-1,1)),to:isoLocal(new Date(now.getFullYear(),now.getMonth(),0))};const q=Math.floor(now.getMonth()/3)*3;return {from:isoLocal(new Date(now.getFullYear(),q,1)),to:isoLocal(new Date(now.getFullYear(),q+3,0))}}
export default function DoctorSalesReport({doctors,sales,onAudit,actor,rateScenarios}:Props){
 const [doctorId,setDoctorId]=useState('');
 const [period,setPeriod]=useState<Period>('thisMonth');
 const [from,setFrom]=useState('');
 const [to,setTo]=useState('');
 const [showDetails,setShowDetails]=useState(true);
 const activeBounds=bounds(period,from,to);
 const invalidDates=Boolean(activeBounds.from&&activeBounds.to&&activeBounds.from>activeBounds.to);
 const filtered=useMemo(()=>invalidDates?[]:sales.filter(s=>s.doctorId&&doctors.some(d=>d.id===s.doctorId)&&(!doctorId||s.doctorId===doctorId)&&(!activeBounds.from||s.at.slice(0,10)>=activeBounds.from)&&(!activeBounds.to||s.at.slice(0,10)<=activeBounds.to)).sort((a,b)=>b.at.localeCompare(a.at)),[sales,doctors,doctorId,activeBounds.from,activeBounds.to,invalidDates]);
 const total=filtered.reduce((a,s)=>a+lineValue(s),0);
 const simulatedBySale=filtered.map(s=>{const original=s.returnOf?sales.find(x=>x.id===s.returnOf):undefined;const scenario=scenarioForSale(rateScenarios,s.doctorId??'',original?.at??s.at);const rate=s.consultantRatePercent!==undefined?s.consultantRatePercent:(scenario?.ratePercent??null);return {id:s.id,rate:rate??undefined,estimate:s.consultantGrossVariable!==undefined?s.consultantGrossVariable:(rate!==null?calculatedScenarioAmount(lineValue(s),rate):null)}});
 const hasFullScenario=simulatedBySale.length>0&&simulatedBySale.every(s=>s.estimate!==null);
 const simulatedTotal=simulatedBySale.reduce((acc,x)=>acc+(x.estimate??0),0);
 const simById=new Map(simulatedBySale.map(x=>[x.id,x]));
 const quantity=filtered.reduce((a,s)=>a+s.qty,0);
 const documents=new Set(filtered.map(s=>s.receiptId||s.id)).size;
 const summary=useMemo(()=>{
  const rows=new Map<string,{sku:string;variant:string;qty:number;amount:number}>();
  for(const s of filtered){const key=JSON.stringify([s.sku,s.size]);const entry=rows.get(key)??{sku:s.sku,variant:s.size,qty:0,amount:0};entry.qty+=s.qty;entry.amount+=lineValue(s);rows.set(key,entry)}
  return [...rows.values()].sort((a,b)=>b.amount-a.amount)
 },[filtered]);
 const selectedDoctor=doctors.find(d=>d.id===doctorId);
 const periodText=period==='all'?'Toată perioada':`${activeBounds.from||'început'} — ${activeBounds.to||'prezent'}`;
 const exportData=(kind:'summary'|'details')=>{
  const heading=[['ORTOMED — Raport vânzări asociate medicilor'],['Medic',selectedDoctor?.name??'Toți medicii (administrator)'],['Perioadă',periodText],['Documente',documents],['Produse vândute',quantity],['Valoarea vânzărilor MDL',total],['Componentă variabilă brută estimată (MDL; DEMO)',hasFullScenario?simulatedTotal:'Incomplet - cote neconfigurate pentru toate vânzările'],[]] as (string|number)[][];
  const lines=kind==='details'?[['Document','Data','Medic','SKU','Mărime / parte','Cantitate','Preț unitar (MDL)','Valoare (MDL)','Cotă (%)','Componentă variabilă brută (MDL)','Filială'],...filtered.map(s=>[s.receiptId??s.id,s.at,doctors.find(d=>d.id===s.doctorId)?.name??s.doctorName??'',s.sku,s.size,s.qty,s.unitPrice,lineValue(s),simById.get(s.id)?.rate??'—',simById.get(s.id)?.estimate??'—',s.warehouseId])]:[['SKU','Mărime / parte','Cantitate','Valoare (MDL)'],...summary.map(s=>[s.sku,s.variant,s.qty,s.amount])];
  downloadCsv(`ORTOMED_raport_medic_${doctorId||'admin'}_${period}.csv`,[...heading,...lines]);
  onAudit('MEDICAL_REPORT_EXPORT',doctorId||'all',`${actor} a exportat raportul demonstrativ de vânzări asociate medicilor (${kind}), perioada ${periodText}, ${documents} documente. Date salariale DEMO; nu generează un stat fiscal de plată.`)
 };
 const printReport=()=>{
  const popup=window.open('','_blank','width=1000,height=760');
  if(!popup){window.alert('Browserul a blocat fereastra de imprimare. Permiteți ferestrele pop-up pentru acest site.');return;}
  popup.opener=null;
  const doctor=selectedDoctor?`${selectedDoctor.name}${selectedDoctor.institution?' — '+selectedDoctor.institution:''}`:'Toți medicii — raport administrator';
  const summaryHtml=summary.map(x=>`<tr><td>${safeHtml(x.sku)}</td><td>${safeHtml(x.variant)}</td><td class="num">${x.qty}</td><td class="num">${safeHtml(money(x.amount))}</td></tr>`).join('');
  const detailsHtml=showDetails?`<h2>Detalierea documentelor</h2><table><thead><tr><th>Document / data</th><th>Medic</th><th>Produs / variantă</th><th>Cantitate</th><th>Valoare</th></tr></thead><tbody>${filtered.map(s=>`<tr><td>${safeHtml(s.receiptId??s.id)}<small>${safeHtml(s.at.slice(0,10))}</small></td><td>${safeHtml(doctors.find(d=>d.id===s.doctorId)?.name??s.doctorName??'')}</td><td>${safeHtml(s.sku)} / ${safeHtml(s.size)}</td><td class="num">${s.qty}</td><td class="num">${safeHtml(money(lineValue(s)))}</td></tr>`).join('')}</tbody></table>`:'';
  const html=`<!DOCTYPE html><html lang="ro"><head><meta charset="utf-8"/><title>ORTOMED — Raport vânzări medicale</title><style>@page{size:A4 portrait;margin:17mm}body{font:12px Arial,sans-serif;color:#12385a;margin:0}header{border-bottom:2px solid #1092af;padding-bottom:12px}h1{font-size:22px;margin:6px 0}h2{font-size:15px;margin:23px 0 9px}.note{color:#596f82;line-height:1.5}.metrics{display:flex;gap:30px;margin:20px 0}.metric strong{display:block;font-size:19px}.metric span{font-size:11px;color:#58758c}table{border-collapse:collapse;width:100%;font-size:10px}th{text-align:left;background:#e9f3fa}th,td{padding:8px;border-bottom:1px solid #d9e5ec;vertical-align:top}.num{text-align:right}small{display:block;color:#75899b;margin-top:3px}footer{margin-top:26px;border-top:1px solid #cbdce7;padding-top:10px;color:#6c8193;font-size:10px}@media print{button{display:none}}</style></head><body><header><strong>ORTO<span style="color:#1092af">MED</span></strong><h1>Raport de vânzări asociate medicului</h1><div>${safeHtml(doctor)}</div><div class="note">Perioadă: ${safeHtml(periodText)}</div></header><div class="metrics"><div class="metric"><strong>${documents}</strong><span>Documente</span></div><div class="metric"><strong>${quantity}</strong><span>Produse</span></div><div class="metric"><strong>${safeHtml(money(total))}</strong><span>Valoare vânzări</span></div><div class="metric"><strong>${hasFullScenario?safeHtml(money(simulatedTotal)):'—'}</strong><span>Simulare neaprobată / neplătibilă</span></div></div><h2>Sumar pe produse și variante</h2><table><thead><tr><th>SKU</th><th>Mărime / parte</th><th>Cantitate</th><th>Valoare</th></tr></thead><tbody>${summaryHtml}</tbody></table>${detailsHtml}<footer>Raport DEMO din evidența locală; nu este stat oficial de salarii. Sumele sunt BRUTE, înaintea reținerilor și cu retururi de la ghișeu corelate prin documentul inițial. Nu reprezintă dovadă de plată.</footer><script>window.addEventListener('load',()=>{window.focus();window.print()});<\/script></body></html>`;
  popup.document.open();popup.document.write(html);popup.document.close();
  onAudit('MEDICAL_REPORT_PRINT',doctorId||'all',`${actor} a pregătit pentru imprimare raportul demonstrativ de vânzări asociate medicilor, perioada ${periodText}.`)
 };
 return <div className="omdr-root">
   <div className="omdr-title"><div><h3>Cabinetul medicului — rapoarte (previzualizare administrator)</h3><p>Acest ecran nu este un portal public și nu autentifică medicii. Datele provin din vânzările înregistrate în filiale.</p></div><span className="omdr-demo">DEMO · doar administrator</span></div>
   <div className="omdr-toolbar"><label>Medic<select value={doctorId} onChange={e=>setDoctorId(e.target.value)}><option value="">Toți medicii (administrator)</option>{doctors.map(d=><option key={d.id} value={d.id}>{d.name}{d.institution?' · '+d.institution:''}</option>)}</select></label><label>Perioada<select value={period} onChange={e=>setPeriod(e.target.value as Period)}><option value="thisMonth">Luna curentă</option><option value="lastMonth">Luna trecută</option><option value="quarter">Trimestrul curent</option><option value="all">Toate perioadele</option><option value="custom">Interval personalizat</option></select></label>{period==='custom'&&<><label>De la<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Până la<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></>}</div>
   <div className="omdr-period"><CalendarDays size={16}/><span>{periodText}</span>{invalidDates&&<strong className="omdr-error">Data „De la” este după „Până la”.</strong>}</div>
   <div className="omdr-metrics"><div><strong>{documents}</strong><span>Documente de vânzare</span></div><div><strong>{quantity}</strong><span>Produse vândute</span></div><div><strong>{money(total)}</strong><span>Vânzări asociate</span></div><div><strong>{hasFullScenario?money(simulatedTotal):'—'}</strong><span>Componentă variabilă brută · DEMO</span></div></div>
   <div className="omdr-warning">Raport DEMO. Componenta variabilă este BRUTĂ, calculată din vânzări asociate; retururile înregistrate în modulul de casă apar cu semn negativ în perioada returului; alte corecții fiscale necesită backend. Confirmarea salarială și reținerile necesită backend și contabilitate.</div>
   <div className="omdr-buttons"><button type="button" onClick={()=>exportData('summary')} disabled={invalidDates}><Download size={16}/> Export sumar CSV (Excel)</button><button type="button" onClick={()=>exportData('details')} disabled={invalidDates}><FileText size={16}/> Export detalii CSV (Excel)</button><button type="button" className="omdr-print" onClick={printReport} disabled={invalidDates}><Printer size={16}/> Imprimă / Salvează PDF</button><label className="omdr-check"><input type="checkbox" checked={showDetails} onChange={e=>setShowDetails(e.target.checked)}/> Include detaliile în PDF</label></div>
   <h4>Sumar pe produse</h4><div className="omdr-scroll"><table><thead><tr><th>SKU</th><th>Mărime / parte</th><th>Buc.</th><th>Valoare</th></tr></thead><tbody>{summary.map(s=><tr key={`${s.sku}-${s.variant}`}><td><b>{s.sku}</b></td><td>{s.variant}</td><td>{s.qty}</td><td>{money(s.amount)}</td></tr>)}{summary.length===0&&<tr><td colSpan={4}>Nu există vânzări pentru perioada și medicul selectat.</td></tr>}</tbody></table></div>
   <h4>Documente de vânzare</h4><div className="omdr-scroll"><table><thead><tr><th>Document / data</th><th>Medic</th><th>SKU / variantă</th><th>Buc.</th><th>Preț / buc.</th><th>Total</th><th>Cotă la vânzare</th><th>Variabil brut · DEMO</th></tr></thead><tbody>{filtered.map(s=><tr key={s.id}><td><b>{clean(s.receiptId??s.id)}</b><small>{new Date(s.at).toLocaleString('ro-MD')}</small></td><td>{doctors.find(d=>d.id===s.doctorId)?.name??s.doctorName??'—'}</td><td>{s.sku}<small>{s.size}</small></td><td>{s.qty}</td><td>{money(s.unitPrice)}</td><td><b>{money(lineValue(s))}</b></td><td>{simById.get(s.id)?.rate===undefined?'—':`${simById.get(s.id)?.rate?.toFixed(2)}%`}</td><td>{simById.get(s.id)?.estimate===null?'—':money(simById.get(s.id)?.estimate??0)}</td></tr>)}{filtered.length===0&&<tr><td colSpan={8}>Nu există documente în perioada selectată.</td></tr>}</tbody></table></div>
   <p className="omdr-footnote">Pentru accesul unui medic din afara administrației trebuie implementate autentificarea pe server, autorizarea pe doctorId, jurnalul accesărilor și sincronizarea bazei de date. Datele locale nu trebuie publicate printr-o rută /medic fără protecție.</p>
 </div>
}
