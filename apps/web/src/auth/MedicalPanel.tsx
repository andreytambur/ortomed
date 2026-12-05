import {useCallback,useEffect,useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {AuthUser} from './api';

type Doctor={id:string;name:string;specialization:string;percent:string;active:boolean};
type ReportRow={saleId:string;createdAt:string;doctorId:string;doctorName:string;branchName:string;saleTotal:string;returnedTotal:string;netTotal:string;percent:string;estimatedVariableSalary:string};
const money=(v:string|number)=>`${Number(v).toFixed(2)} MDL`;
export default function MedicalPanel({user}:{user:AuthUser}){
 const admin=user.role==='admin';
 const [doctors,setDoctors]=useState<Doctor[]>([]),[report,setReport]=useState<ReportRow[]>([]);
 const [selected,setSelected]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
 const [name,setName]=useState(''),[specialization,setSpecialization]=useState(''),[percent,setPercent]=useState('0');
 const [editing,setEditing]=useState<Doctor|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const loadDoctors=useCallback(async()=>{if(!admin)return;const r=await api<{doctors:Doctor[]}>('/api/medical/consultants');setDoctors(r.doctors)},[admin]);
 const loadReport=useCallback(async()=>{
  const params=new URLSearchParams();if(admin&&selected)params.set('doctorId',selected);if(from)params.set('from',from);if(to)params.set('to',to);
  const r=await api<{rows:ReportRow[]}>('/api/medical/report'+(params.size?'?'+params:''));setReport(r.rows);
 },[admin,selected,from,to]);
 useEffect(()=>{void Promise.all([loadDoctors(),loadReport()]).catch(e=>setError(errorMessage(e)))},[loadDoctors,loadReport]);
 const totals=useMemo(()=>report.reduce((a,r)=>({sales:a.sales+Number(r.saleTotal),returns:a.returns+Number(r.returnedTotal),net:a.net+Number(r.netTotal),estimated:a.estimated+Number(r.estimatedVariableSalary)}),{sales:0,returns:0,net:0,estimated:0}),[report]);
 async function create(e:FormEvent){e.preventDefault();if(!admin)return;setBusy(true);setError('');setNotice('');try{await api('/api/medical/consultants',{method:'POST',body:JSON.stringify({name,specialization,percent})});setName('');setSpecialization('');setPercent('0');setNotice('Medicul a fost înregistrat.');await loadDoctors()}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 async function save(e:FormEvent){e.preventDefault();if(!admin||!editing)return;setBusy(true);setError('');try{await api(`/api/medical/consultants/${editing.id}`,{method:'PATCH',body:JSON.stringify({name:editing.name,specialization:editing.specialization,percent:editing.percent,active:editing.active})});setEditing(null);setNotice('Datele medicului au fost actualizate.');await loadDoctors()}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 return <section className="om-auth-panel"><h2>{admin?'Colaboratori medicali și estimări salariale':'Raportul meu de recomandări'}</h2>
 <p>Recomandările se înregistrează numai la vânzarea efectuată prin API. Procentul este memorat la data vânzării. Retururile scad valoarea netă. <strong>Estimare a componentei variabile de salariu — nu este stat de plată, calcul fiscal sau dovadă de achitare.</strong></p>
 {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {admin&&<><h3>Înregistrează medic consultant</h3><form className="om-auth-form-grid" onSubmit={e=>void create(e)}><label>Nume medic<input required minLength={2} maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label><label>Specializare<input maxLength={160} value={specialization} onChange={e=>setSpecialization(e.target.value)}/></label><label>Procent variabil (%)<input required type="number" min="0" max="100" step="0.01" value={percent} onChange={e=>setPercent(e.target.value)}/></label><button disabled={busy} type="submit">Adaugă medic</button></form>
 <h3>Medici înregistrați</h3><div className="om-auth-table-wrap"><table><thead><tr><th>Nume</th><th>Specializare</th><th>Procent</th><th>Stare</th><th>Acțiune</th></tr></thead><tbody>{doctors.map(d=><tr key={d.id}><td>{d.name}<small>{d.id}</small></td><td>{d.specialization||'—'}</td><td>{d.percent}%</td><td>{d.active?'Activ':'Inactiv'}</td><td><button type="button" className="om-auth-light" onClick={()=>setEditing({...d})}>Editează</button></td></tr>)}</tbody></table></div>
 {editing&&<form className="om-auth-edit" onSubmit={e=>void save(e)}><h3>Editează {editing.name}</h3><div className="om-auth-form-grid"><label>Nume<input required minLength={2} value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/></label><label>Specializare<input value={editing.specialization} onChange={e=>setEditing({...editing,specialization:e.target.value})}/></label><label>Procent (%)<input required type="number" min="0" max="100" step="0.01" value={editing.percent} onChange={e=>setEditing({...editing,percent:e.target.value})}/></label><label>Stare<select value={editing.active?'yes':'no'} onChange={e=>setEditing({...editing,active:e.target.value==='yes'})}><option value="yes">Activ</option><option value="no">Inactiv</option></select></label><button type="submit" disabled={busy}>Salvează</button><button type="button" className="om-auth-light" onClick={()=>setEditing(null)}>Anulează</button></div></form>}
 </>}
 <h3>Raport recomandări</h3><div className="om-auth-form-grid">{admin&&<label>Medic<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Toți medicii</option>{doctors.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>}<label>De la<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Până la<input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label><button type="button" onClick={()=>void loadReport().catch(e=>setError(errorMessage(e)))}>Actualizează</button></div>
 <p><strong>Vânzări: {money(totals.sales)} · Retururi: {money(totals.returns)} · Net: {money(totals.net)} · Estimare salariu variabil: {money(totals.estimated)}</strong></p>
 <div className="om-auth-table-wrap"><table><thead><tr><th>Dată</th>{admin&&<th>Medic</th>}<th>Filială</th><th>Vânzare</th><th>Retururi</th><th>Net</th><th>Procent aplicat</th><th>Estimare</th></tr></thead><tbody>{report.map(r=><tr key={r.saleId}><td>{new Date(r.createdAt).toLocaleString('ro-MD')}<small>{r.saleId}</small></td>{admin&&<td>{r.doctorName}</td>}<td>{r.branchName}</td><td>{money(r.saleTotal)}</td><td>{money(r.returnedTotal)}</td><td>{money(r.netTotal)}</td><td>{r.percent}%</td><td>{money(r.estimatedVariableSalary)}</td></tr>)}{!report.length&&<tr><td colSpan={admin?8:7}>Nu există vânzări asociate perioadei selectate.</td></tr>}</tbody></table></div>
 <p className="om-auth-note">Rapoartele afișează maximum 500 de vânzări și nu conțin date despre pacienți. Pentru state de plată oficiale trebuie validate separat condițiile contractuale, taxele și eventualele ajustări. Telegram nu este conectat.</p>
 </section>
}
