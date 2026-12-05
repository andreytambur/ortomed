import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {AuthUser} from './api';

type Doctor={id:string;name:string;active:boolean};
type Variant={id:string;size:string;side:string};
type Product={id:string;sku:string;name:string;variants:Variant[]};
type Bulletin={id:string;productId:string;variantId:string|null;sku:string;productName:string;size:string|null;side:string|null;title:string;message:string;reason:string;priority:string;expiresAt:string|null;createdAt:string;archivedAt:string|null;recipients:{id:string;name:string;readAt:string|null;telegramLinked?:boolean;telegramState?:string|null;telegramSentAt?:string|null;telegramAttempts?:number}[];readAt:string|null};
const labels:Record<string,string>={availability:'Disponibilitate',new_product:'Produs nou',low_stock:'Stoc redus',other:'Altele',normal:'Normal',important:'Important',urgent:'Urgent'};
export default function MedicalBulletinsPanel({user}:{user:AuthUser}){
 const admin=user.role==='admin';
 const [items,setItems]=useState<Bulletin[]>([]);
 const [doctors,setDoctors]=useState<Doctor[]>([]),[products,setProducts]=useState<Product[]>([]);
 const [productId,setProductId]=useState(''),[variantId,setVariantId]=useState('');
 const [reason,setReason]=useState('availability'),[priority,setPriority]=useState('normal');
 const [title,setTitle]=useState(''),[message,setMessage]=useState(''),[expiresAt,setExpiresAt]=useState('');
 const [recipients,setRecipients]=useState<string[]>([]),[showArchived,setShowArchived]=useState(false);
 const formRef=useRef<HTMLFormElement>(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const refresh=useCallback(async()=>{const r=await api<{bulletins:Bulletin[]}>('/api/medical/bulletins');setItems(r.bulletins);window.dispatchEvent(new Event('om-bulletins-updated'))},[]);
 async function markRead(id:string){setBusy(true);setError('');try{
   await api(`/api/medical/bulletins/${id}/read`,{method:'POST'});await refresh();
 }catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 useEffect(()=>{let mounted=true;Promise.all([api<{bulletins:Bulletin[]}>('/api/medical/bulletins'),...(admin?[api<{doctors:Doctor[]}>('/api/medical/consultants'),api<{products:Product[]}>('/api/medical/bulletins/products')]:[])]).then(result=>{if(!mounted)return;setItems(result[0].bulletins);if(admin){setDoctors((result[1] as {doctors:Doctor[]}).doctors);setProducts((result[2] as {products:Product[]}).products)}}).catch(e=>{if(mounted)setError(errorMessage(e))});return()=>{mounted=false}},[admin]);
 const selected=products.find(p=>p.id===productId);
 const selectedIds=useMemo(()=>new Set(recipients),[recipients]);
 const activeDoctors=doctors.filter(d=>d.active);
 const toggle=(id:string,checked:boolean)=>setRecipients(previous=>checked?[...previous.filter(v=>v!==id),id]:previous.filter(v=>v!==id));
 async function publishBulletin(urgentBroadcast=false){
  if(busy)return;
  const ids=urgentBroadcast?activeDoctors.map(d=>d.id):recipients;
  if(!ids.length){setError('Nu există medici activi selectați.');return}
  if(urgentBroadcast&&!window.confirm(`Trimiteți informarea URGENTĂ către toți cei ${ids.length} medici activi?`))return;
  setBusy(true);setError('');setNotice('');try{
   await api('/api/medical/bulletins',{method:'POST',body:JSON.stringify({productId,variantId:variantId||null,reason,priority:urgentBroadcast?'urgent':priority,title,message,expiresAt:expiresAt||null,doctorIds:ids})});
   setTitle('');setMessage('');setExpiresAt('');setRecipients([]);setPriority('normal');
   setNotice(urgentBroadcast?'Informarea urgentă a fost publicată și pusă în coada Telegram.':'Informarea a fost publicată pentru medicii selectați.');await refresh();
  }catch(e){setError(errorMessage(e))}finally{setBusy(false)}
 }
 function publish(e:FormEvent<HTMLFormElement>){e.preventDefault();void publishBulletin()}
 function urgentPublish(){
  if(!formRef.current?.reportValidity())return;
  void publishBulletin(true);
 }
 async function archive(id:string){if(!window.confirm('Arhivați această informare? Nu va mai fi vizibilă medicilor.'))return;setBusy(true);setError('');setNotice('');try{await api(`/api/medical/bulletins/${id}/archive`,{method:'POST'});setNotice('Informarea a fost arhivată.');await refresh()}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 const filtered=items.filter(i=>showArchived||(!i.archivedAt&&(!i.expiresAt||i.expiresAt>=new Date().toLocaleDateString('en-CA'))));
 return <section className="om-auth-panel"><h2>{admin?'Informări către medici':'Informări ORTOMED'}</h2>
 <p>Comunicări despre produse, disponibilitate și noutăți. Informațiile sunt orientative; recomandarea către pacient trebuie să respecte indicațiile medicale și verificarea mărimii și stocului la vânzare. <strong>Nu introduceți date despre pacienți.</strong> Mesajele sunt expediate automat în Telegram medicilor care și-au asociat contul.</p>
 {error&&<p role="alert" className="om-auth-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {admin&&<><h3>Informare nouă</h3><form ref={formRef} onSubmit={publish}>
 <div className="om-auth-form-grid">
 <label>Produs (SKU) *<select required value={productId} onChange={e=>{setProductId(e.target.value);setVariantId('')}}><option value="">Selectați produsul</option>{products.map(p=><option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}</select></label>
 <label>Mărime / parte (opțional)<select value={variantId} onChange={e=>setVariantId(e.target.value)} disabled={!selected}><option value="">Toate variantele</option>{selected?.variants.map(v=><option key={v.id} value={v.id}>{v.size} / {v.side}</option>)}</select></label>
 <label>Motiv<select value={reason} onChange={e=>setReason(e.target.value)}>{['availability','new_product','low_stock','other'].map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label>
 <label>Prioritate<select value={priority} onChange={e=>setPriority(e.target.value)}>{['normal','important','urgent'].map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label>
 <label>Valabil până la (opțional)<input type="date" min={new Date().toLocaleDateString('en-CA')} value={expiresAt} onChange={e=>setExpiresAt(e.target.value)}/></label>
 <label>Titlu *<input required minLength={3} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Ex.: Model nou disponibil"/></label>
 </div>
 <label>Mesaj pentru medici *<textarea required minLength={5} maxLength={2000} rows={4} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Descriere, specificații, disponibilitate și informații utile…"/></label>
 <div style={{margin:'14px 0',padding:14,border:'2px solid #c91f35',background:'#fff3f4',borderRadius:10}}>
 <strong style={{color:'#ad1427'}}>🚨 Difuzare urgentă către toți medicii</strong>
 <p style={{margin:'7px 0'}}>Un singur pas: completați câmpurile obligatorii, apoi confirmați trimiterea. Informarea va fi publicată pentru toți medicii activi și expediată automat în Telegram celor asociați.</p>
 <button type="button" style={{background:'#b91c32',color:'#fff',border:'none',padding:'11px 16px',borderRadius:8,fontWeight:700,cursor:'pointer'}} disabled={busy||activeDoctors.length===0} onClick={urgentPublish}>{busy?'Se trimite…':`🚨 Trimite urgent tuturor medicilor (${activeDoctors.length})`}</button>
 </div>
 <fieldset style={{border:'1px solid #d1e3f3',borderRadius:8,margin:'14px 0',padding:12}}><legend>Destinatari *</legend><label style={{display:'block',marginBottom:8}}><input type="checkbox" checked={activeDoctors.length>0&&recipients.length===activeDoctors.length} onChange={e=>setRecipients(e.target.checked?activeDoctors.map(d=>d.id):[])}/> Toți medicii activi ({activeDoctors.length})</label>{activeDoctors.map(d=><label key={d.id} style={{display:'block',marginBottom:6}}><input type="checkbox" checked={selectedIds.has(d.id)} onChange={e=>toggle(d.id,e.target.checked)}/> {d.name}</label>)}{!activeDoctors.length&&<p>Înregistrați mai întâi un medic activ în «Medici și recomandări».</p>}</fieldset>
 <button type="submit" disabled={busy||recipients.length===0||!productId}>{busy?'Se publică…':'Publică informarea'}</button>
 </form></>}
 <h3>{admin?'Informări publicate':'Mesaje pentru mine'}</h3>
 {admin&&<label style={{display:'block',marginBottom:12}}><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/> Arată și informările arhivate / expirate</label>}
 {!filtered.length&&<p>Nu există informări pentru selecția curentă.</p>}
 {filtered.map(item=><article key={item.id} className={`om-auth-edit om-bulletin-card ${!admin&&!item.readAt?"om-bulletin-unread":""} ${item.priority==="urgent"?"om-bulletin-urgent":""}`} style={{marginBottom:12}}><div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'baseline',flexWrap:'wrap'}}><h3>{item.title}</h3><span className={item.priority==='urgent'?'om-bulletin-priority-urgent':item.priority==='important'?'om-bulletin-priority-important':''}>{labels[item.priority]||item.priority}{item.archivedAt?' · Arhivat':''}</span></div>
 <p><strong>{item.sku} — {item.productName}</strong>{item.size?` · ${item.size} / ${item.side}`:''} · {labels[item.reason]||item.reason}</p><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{item.message}</p>
 <small>Publicat: {new Date(item.createdAt).toLocaleString('ro-MD')}{item.expiresAt?` · Valabil până la: ${item.expiresAt.slice(0,10)}`:''}</small>
 {admin&&<><p className="om-auth-note">Confirmări: {item.recipients.filter(d=>d.readAt).length} / {item.recipients.length} · Necitite: {item.recipients.filter(d=>!d.readAt).length}</p>
 <p className="om-auth-note">Telegram: acceptate de API {item.recipients.filter(d=>d.telegramState==='sent').length} · în așteptare {item.recipients.filter(d=>d.telegramState==='pending').length} · fără asociere {item.recipients.filter(d=>!d.telegramLinked).length}. Acceptarea de Telegram nu garantează citirea.</p>
 <div className="om-bulletin-recipient-list">{item.recipients.map(d=><div key={d.id} style={{padding:'6px 0',borderBottom:'1px solid #e4eaf0'}}><strong>{d.name}</strong> — {d.readAt?`Citit: ${new Date(d.readAt).toLocaleString('ro-MD')}`:'Necitit'} · Telegram: {!d.telegramLinked?'Neasociat':d.telegramState==='sent'?`Acceptat ${d.telegramSentAt?new Date(d.telegramSentAt).toLocaleString('ro-MD'):''}`:d.telegramState==='pending'?`În așteptare${d.telegramAttempts?` (încercări: ${d.telegramAttempts})`:''}`:'În curs de pregătire'}</div>)}</div>
 {!item.archivedAt&&<button type="button" className="om-auth-light" disabled={busy} onClick={()=>void archive(item.id)}>Arhivează</button>}</>}
 {!admin&&<div className="om-bulletin-read-action">{item.readAt?<span className="om-bulletin-read-ok">✓ Citit: {new Date(item.readAt).toLocaleString('ro-MD')}</span>:<button type="button" disabled={busy} onClick={()=>void markRead(item.id)}>✓ Marchează ca citit</button>}</div>}
 </article>)}
 </section>
}
