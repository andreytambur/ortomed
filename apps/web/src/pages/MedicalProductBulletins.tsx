import {useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {products} from '../data/products';
import './MedicalProductBulletins.css';

/** Administrative notices, not prescriptions or patient-specific medical advice.
 * Local DEMO storage only. The delivery schema uses stable doctor IDs, ready for a future backend.
 */
export type MedicalBulletin={
 id:string;sku:string;doctorIds:string[];title:string;body:string;
 priority:'high'|'normal'|'info';reason:'new'|'limited'|'availability'|'other';
 size:string;expiresOn:string;createdAt:string;updatedAt:string;
 createdBy:string;status:'published'|'archived';
};
type Doctor={id:string;name:string;status:'active'|'inactive'};
type Stock={id:string;stock:number;stockBySize?:Record<string,number>};
type Props={mode:'admin'|'preview';doctors:Doctor[];items:Stock[];actor?:string;onAudit?:(action:string,target:string,details:string)=>void};
export const MEDICAL_BULLETINS_KEY='ortomed_medical_product_bulletins_demo_v1';
export const MEDICAL_BULLETINS_EVENT='ortomed-medical-bulletins-changed';
export function readMedicalBulletins():MedicalBulletin[]{
 try{const raw=JSON.parse(localStorage.getItem(MEDICAL_BULLETINS_KEY)||'[]');return Array.isArray(raw)?raw.filter((x):x is MedicalBulletin=>!!x&&typeof x.id==='string'&&Array.isArray(x.doctorIds)&&typeof x.sku==='string'&&typeof x.status==='string'):[]}catch{return []}
}
const localDay=()=>{const n=new Date();return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`};
const initial=()=>({sku:'',doctorIds:[] as string[],title:'',body:'',priority:'normal' as MedicalBulletin['priority'],reason:'availability' as MedicalBulletin['reason'],size:'',expiresOn:''});
const reasonNames:Record<MedicalBulletin['reason'],string>={new:'Produs nou',limited:'Stoc limitat',availability:'Disponibilitate',other:'Informație'};
const priorityNames:Record<MedicalBulletin['priority'],string>={high:'Important',normal:'Normal',info:'Informativ'};
export default function MedicalProductBulletins({mode,doctors,items,actor='Administrator',onAudit}:Props){
 const [rows,setRows]=useState<MedicalBulletin[]>(readMedicalBulletins);
 const [draft,setDraft]=useState(initial);
 const [editing,setEditing]=useState<string|null>(null);
 const [feedback,setFeedback]=useState('');
 const [previewDoctor,setPreviewDoctor]=useState('');
 const [showArchived,setShowArchived]=useState(false);
 const activeDoctors=doctors.filter(d=>d.status==='active');
 const product=products.find(p=>p.id===draft.sku);
 const item=items.find(i=>i.id===draft.sku);
 const stockFor=(sku:string,size:string)=>{const it=items.find(i=>i.id===sku);if(!it)return null;if(size)return it.stockBySize?.[size]??null;return it.stockBySize?Object.values(it.stockBySize).reduce((a,b)=>a+b,0):it.stock??null};
 const save=(next:MedicalBulletin[])=>{try{localStorage.setItem(MEDICAL_BULLETINS_KEY,JSON.stringify(next));setRows(next);window.dispatchEvent(new Event(MEDICAL_BULLETINS_EVENT));return true}catch{setFeedback('Nu s-au putut salva notificările în acest browser.');return false}};
 const publish=(e:FormEvent)=>{
  e.preventDefault();
  if(mode!=='admin')return;
  if(!product||!draft.title.trim()||!draft.body.trim()){setFeedback('Completați produsul, titlul și mesajul.');return}
  if(!draft.doctorIds.length||draft.doctorIds.some(id=>!activeDoctors.some(d=>d.id===id))){setFeedback('Alegeți cel puțin un medic activ.');return}
  if(draft.size&&!product.sizes.includes(draft.size)){setFeedback('Mărimea selectată nu corespunde produsului.');return}
  if(draft.expiresOn&&draft.expiresOn<localDay()){setFeedback('Data expirării nu poate fi în trecut.');return}
  const old=rows.find(x=>x.id===editing);
  const now=new Date().toISOString();
  const updated:MedicalBulletin={id:old?.id??`mb-${Date.now()}-${Math.random().toString(36).slice(2,9)}`,sku:draft.sku,doctorIds:[...draft.doctorIds],title:draft.title.trim(),body:draft.body.trim(),priority:draft.priority,reason:draft.reason,size:draft.size,expiresOn:draft.expiresOn,createdAt:old?.createdAt??now,updatedAt:now,createdBy:old?.createdBy??actor,status:'published'};
  if(save(old?rows.map(x=>x.id===old.id?updated:x):[updated,...rows])){onAudit?.(old?'MEDICAL_BULLETIN_EDIT':'MEDICAL_BULLETIN_PUBLISH',updated.id,`${actor}: ${updated.title}; SKU ${updated.sku}; destinatari ${updated.doctorIds.length}.`);setFeedback(old?'Informare actualizată.':'Informare publicată pentru medici (DEMO).');setDraft(initial());setEditing(null)}
 };
 const changeStatus=(row:MedicalBulletin)=>{if(mode!=='admin')return;const next=row.status==='published'?'archived':'published';if(next==='published'&&row.expiresOn&&row.expiresOn<localDay()){setFeedback('Informarea a expirat. Editați data înainte de republicare.');return}if(save(rows.map(x=>x.id===row.id?{...x,status:next,updatedAt:new Date().toISOString()}:x))){onAudit?.('MEDICAL_BULLETIN_STATUS',row.id,`${actor}: ${row.title} → ${next}.`);setFeedback(next==='archived'?'Informare arhivată.':'Informare republicată.')}};
 const edit=(row:MedicalBulletin)=>{if(mode!=='admin')return;setEditing(row.id);setDraft({sku:row.sku,doctorIds:row.doctorIds,title:row.title,body:row.body,priority:row.priority,reason:row.reason,size:row.size,expiresOn:row.expiresOn});setFeedback('Editați informarea selectată.')};
 const visible=useMemo(()=>rows.filter(r=>mode==='admin'?(showArchived||r.status==='published'):(!!previewDoctor&&r.status==='published'&&(!r.expiresOn||r.expiresOn>=localDay())&&r.doctorIds.includes(previewDoctor))).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)),[rows,mode,showArchived,previewDoctor]);
 return <div className="ompb-root">
  <div className="ompb-head"><div><h3>{mode==='admin'?'Informări către medici':'Informații ORTOMED pentru medic'}</h3><p>{mode==='admin'?'Publicare unidirecțională: produse, stocuri și noutăți pentru medicii selectați.':'Previzualizare administrativă a informărilor vizibile medicului selectat.'}</p></div><span className="ompb-demo">DEMO · local</span></div>
  <p className="ompb-notice">Informațiile despre produse sunt orientative; recomandarea către pacient se bazează exclusiv pe indicațiile medicale, mărimea corectă și disponibilitatea verificată la momentul vânzării. Nu introduceți date despre pacienți. Telegram nu este conectat.</p>
  {feedback&&<p className="ompb-feedback" role="status">{feedback}</p>}
  {mode==='admin'&&<form className="ompb-form" onSubmit={publish}>
   <h4>{editing?'Modifică informarea':'Informare nouă'}</h4>
   <div className="ompb-fields">
    <label>Produs (SKU) *<select required value={draft.sku} onChange={e=>setDraft(x=>({...x,sku:e.target.value,size:''}))}><option value="">Selectați produsul</option>{products.map(p=><option key={p.id} value={p.id}>{p.id} — {p.nameRo}</option>)}</select></label>
    <label>Mărime (opțional)<select value={draft.size} disabled={!product} onChange={e=>setDraft(x=>({...x,size:e.target.value}))}><option value="">Toate mărimile</option>{product?.sizes.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
    <label>Motiv<select value={draft.reason} onChange={e=>setDraft(x=>({...x,reason:e.target.value as MedicalBulletin['reason']}))}>{Object.entries(reasonNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label>Prioritate<select value={draft.priority} onChange={e=>setDraft(x=>({...x,priority:e.target.value as MedicalBulletin['priority']}))}>{Object.entries(priorityNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label>Valabil până la (opțional)<input type="date" min={localDay()} value={draft.expiresOn} onChange={e=>setDraft(x=>({...x,expiresOn:e.target.value}))}/></label>
    <label>Titlu *<input required maxLength={140} value={draft.title} onChange={e=>setDraft(x=>({...x,title:e.target.value}))} placeholder="Ex.: Model nou disponibil"/></label>
   </div>
   {product&&<p className="ompb-stock">Depozit central · {draft.size?`mărimea ${draft.size}`:'total'}: <b>{stockFor(draft.sku,draft.size)??'neconfigurat'} buc.</b>{!item?.stockBySize&&' · verificați stocul pe mărimi înainte de informare'}</p>}
   <label className="ompb-label">Mesaj pentru medici *<textarea required maxLength={1200} rows={3} value={draft.body} onChange={e=>setDraft(x=>({...x,body:e.target.value}))} placeholder="Descriere, indicații din fișa produsului, informații despre disponibilitate..."/></label>
   <fieldset className="ompb-doctors"><legend>Destinatari *</legend><label><input type="checkbox" checked={activeDoctors.length>0&&activeDoctors.every(d=>draft.doctorIds.includes(d.id))} onChange={e=>setDraft(x=>({...x,doctorIds:e.target.checked?activeDoctors.map(d=>d.id):[]}))}/> Toți medicii activi ({activeDoctors.length})</label><div>{activeDoctors.map(d=><label key={d.id}><input type="checkbox" checked={draft.doctorIds.includes(d.id)} onChange={e=>setDraft(x=>({...x,doctorIds:e.target.checked?[...x.doctorIds,d.id]:x.doctorIds.filter(id=>id!==d.id)}))}/>{d.name}</label>)}</div>{!activeDoctors.length&&<small>Mai întâi înregistrați un medic activ.</small>}</fieldset>
   <div className="ompb-actions"><button type="submit" disabled={!activeDoctors.length}>{editing?'Salvează modificările':'Publică informarea'}</button>{editing&&<button type="button" className="ompb-quiet" onClick={()=>{setEditing(null);setDraft(initial())}}>Renunță</button>}</div>
  </form>}
  {mode==='preview'&&<label className="ompb-select">Previzualizare pentru medic<select value={previewDoctor} onChange={e=>setPreviewDoctor(e.target.value)}><option value="">Selectați medicul</option>{doctors.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
  {mode==='admin'&&<label className="ompb-archive"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/> Arată și informările arhivate</label>}
  <div className="ompb-list">{visible.map(r=>{const p=products.find(p=>p.id===r.sku);const qty=stockFor(r.sku,r.size);return <article key={r.id} className={`ompb-card ompb-${r.priority}`}><header><div><span className="ompb-tag">{priorityNames[r.priority]}</span><span className="ompb-reason">{reasonNames[r.reason]}</span><h4>{r.title}</h4><small>{r.sku} · {p?.nameRo??'Produs indisponibil'}{r.size?` · ${r.size}`:''}</small></div>{p?.image&&<img src={p.image} alt=""/>}</header><p>{r.body}</p><div className="ompb-meta"><span>Stoc central actual: {qty===null?'neconfigurat':`${qty} buc.`}</span><span>Actualizat: {new Date(r.updatedAt).toLocaleDateString('ro-MD')}</span>{r.expiresOn&&<span>Valabil până la: {r.expiresOn}</span>}{mode==='admin'&&<span>Destinatari: {r.doctorIds.map(id=>doctors.find(d=>d.id===id)?.name??'Medic inactiv').join(', ')}</span>}{mode==='admin'&&<span>{r.status==='archived'?'Arhivat':'Publicat'}</span>}</div>{mode==='admin'&&<div className="ompb-actions"><button type="button" className="ompb-quiet" onClick={()=>edit(r)}>Editează</button><button type="button" className="ompb-quiet" onClick={()=>changeStatus(r)}>{r.status==='published'?'Arhivează':'Republică'}</button></div>}</article>})}{!visible.length&&<p className="ompb-empty">{mode==='preview'&&!previewDoctor?'Selectați un medic pentru a vedea informările.':'Nu există informări pentru selecția curentă.'}</p>}</div>
 </div>;
}
