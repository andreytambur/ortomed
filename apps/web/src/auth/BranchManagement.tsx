import {useCallback,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {Branch,BranchListResponse} from './api';

export default function BranchManagement(){
 const [branches,setBranches]=useState<Branch[]>([]),[editing,setEditing]=useState<Branch|null>(null);
 const [form,setForm]=useState({name:'',city:'',address:''});
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const reload=useCallback(async()=>{try{setBranches((await api<BranchListResponse>('/api/branches')).branches)}catch(err){setError(errorMessage(err))}},[]);
 useEffect(()=>{void reload()},[reload]);
 const create=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();setBusy(true);setError('');setNotice('');try{
  await api('/api/branches',{method:'POST',body:JSON.stringify(form)});setForm({name:'',city:'',address:''});setNotice('Filiala a fost creată. Este disponibilă pentru atribuirea angajaților.');await reload();
 }catch(err){setError(errorMessage(err))}finally{setBusy(false)}};
 const save=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(!editing)return;setBusy(true);setError('');setNotice('');try{
  await api(`/api/branches/${encodeURIComponent(editing.id)}`,{method:'PATCH',body:JSON.stringify({name:editing.name,city:editing.city,address:editing.address,active:editing.active})});setEditing(null);setNotice('Filiala a fost actualizată.');await reload();
 }catch(err){setError(errorMessage(err))}finally{setBusy(false)}};
 return <section className="om-auth-panel"><h2>Filiale și locații</h2><p>Mai întâi creați filiala aici. Ulterior o puteți selecta din lista angajaților. ID-ul este generat automat și nu se modifică atunci când redenumiți locația.</p>
 <form className="om-auth-form-grid" onSubmit={create}>
  <label>Denumire filială<input required minLength={2} maxLength={160} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Ex.: ORTOMED Sîngerei"/></label>
  <label>Oraș<input maxLength={120} value={form.city} onChange={e=>setForm({...form,city:e.target.value})} placeholder="Bălți"/></label>
  <label>Adresă<input maxLength={240} value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/></label>
  <button type="submit" disabled={busy}>{busy?'Se salvează…':'Creează filiala'}</button>
 </form>
 {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <div className="om-auth-table-wrap"><table><thead><tr><th>Locație</th><th>Oraș și adresă</th><th>ID sistem</th><th>Angajați activi</th><th>Stare</th><th>Acțiuni</th></tr></thead><tbody>
 {branches.map(b=><tr key={b.id}><td><strong>{b.name}</strong>{b.id==='central'&&<small>Depozit central / magazin principal</small>}</td><td>{[b.city,b.address].filter(Boolean).join(', ')||'—'}</td><td><code>{b.id}</code></td><td>{b.activeStaff}</td><td>{b.active?'Activă':'Inactivă'}</td><td><button className="om-auth-light" type="button" onClick={()=>setEditing({...b})}>Editează</button></td></tr>)}
 </tbody></table></div>
 {editing&&<form className="om-auth-edit" onSubmit={save}><h3>Editare: {editing.name}</h3><div className="om-auth-form-grid">
 <label>Denumire<input required minLength={2} maxLength={160} value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/></label>
 <label>Oraș<input maxLength={120} value={editing.city} onChange={e=>setEditing({...editing,city:e.target.value})}/></label>
 <label>Adresă<input maxLength={240} value={editing.address} onChange={e=>setEditing({...editing,address:e.target.value})}/></label>
 <label>Stare<select value={editing.active?'active':'inactive'} disabled={editing.id==='central'} onChange={e=>setEditing({...editing,active:e.target.value==='active'})}><option value="active">Activă</option><option value="inactive">Inactivă</option></select></label>
 <button type="submit" disabled={busy}>Salvează modificările</button><button type="button" className="om-auth-cancel" onClick={()=>setEditing(null)}>Anulează</button></div><p className="om-auth-note">Locația centrală nu poate fi dezactivată. O filială cu angajați activi nu poate fi dezactivată.</p></form>}
 </section>
}
