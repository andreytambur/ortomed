import {useCallback,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {Link,Navigate,useNavigate} from 'react-router-dom';
import {api,errorMessage} from './api';
import type {AuthResponse,AuthRole,AuthUser,UserListResponse,Branch,BranchListResponse} from './api';
import './SecureWorkspace.css';
import RoleWorkspace from './RoleWorkspace';
import AdminOverviewPanel from './AdminOverviewPanel';
import AdminReportsPanel from './AdminReportsPanel';
import BranchManagement from './BranchManagement';
import CashShiftsPanel from './CashShiftsPanel';
import InventoryPanel from './InventoryPanel';
import TransfersPanel from './TransfersPanel';
import SalesPanel from './SalesPanel';
import ReturnsPanel from './ReturnsPanel';
import MedicalPanel from './MedicalPanel';
import MedicalBulletinsPanel from './MedicalBulletinsPanel';
import TelegramDoctorPanel from './TelegramDoctorPanel';
import AdminTelegramPanel from './AdminTelegramPanel';
import OnlineOrdersPanel from './OnlineOrdersPanel';
import MarketingPartnersPanel from './MarketingPartnersPanel';

const labels:Record<AuthRole,string>={admin:'Administrator',sales:'Manager vânzări',branch:'Vânzător filială',doctor:'Medic consultant'};
const initialForm={name:'',email:'',password:'',role:'branch' as AuthRole,branchId:'',doctorId:''};

export function SecureLogin(){
 const navigate=useNavigate();const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
 useEffect(()=>{let mounted=true;api<AuthResponse>('/api/auth/me').then(()=>{if(mounted)navigate('/workspace',{replace:true})}).catch(()=>{}).finally(()=>{if(mounted)setLoading(false)});return()=>{mounted=false}},[navigate]);
 const login=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();setBusy(true);setError('');try{await api<AuthResponse>('/api/auth/login',{method:'POST',body:JSON.stringify({email,password})});setPassword('');navigate('/workspace',{replace:true})}catch(err){setError(errorMessage(err))}finally{setBusy(false)}};
 if(loading)return <div className="om-auth-loading">Se verifică sesiunea…</div>;
 return <main className="om-auth-page"><section className="om-auth-card"><div className="om-auth-brand">ORTOMED <span>PLUS S.R.L.</span></div><h1>Autentificare personal</h1><p>Acces securizat pentru administratori, angajați și medici consultanți.</p><form onSubmit={login}><label htmlFor="om-email">Email</label><input id="om-email" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="nume@exemplu.md"/><label htmlFor="om-password">Parolă</label><input id="om-password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/>{error&&<p className="om-auth-error" role="alert">{error}</p>}<button type="submit" disabled={busy}>{busy?'Se verifică…':'Autentificare'}</button></form><p className="om-auth-note">Această pagină verifică datele prin API și PostgreSQL. Modul demonstrativ este separat și nu reprezintă acces securizat la operațiunile comerciale.</p><Link to="/">Înapoi la magazin</Link></section></main>
}

function PasswordPanel(){const [oldPassword,setOld]=useState('');const [newPassword,setNew]=useState('');const [again,setAgain]=useState('');const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');const change=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(newPassword!==again){setNotice('Parolele noi nu coincid.');return}setBusy(true);setNotice('');try{await api<{ok:boolean}>('/api/auth/change-password',{method:'POST',body:JSON.stringify({oldPassword,newPassword})});setOld('');setNew('');setAgain('');setNotice('Parola a fost schimbată. Celelalte sesiuni au fost revocate.')}catch(err){setNotice(errorMessage(err))}finally{setBusy(false)}};return <section className="om-auth-panel"><h2>Schimbă parola</h2><form onSubmit={change} className="om-auth-form-grid"><label>Parola curentă<input type="password" autoComplete="current-password" value={oldPassword} required onChange={e=>setOld(e.target.value)}/></label><label>Parola nouă (minimum 12 caractere)<input type="password" autoComplete="new-password" minLength={12} value={newPassword} required onChange={e=>setNew(e.target.value)}/></label><label>Confirmă parola nouă<input type="password" autoComplete="new-password" minLength={12} value={again} required onChange={e=>setAgain(e.target.value)}/></label><button disabled={busy} type="submit">{busy?'Se salvează…':'Actualizează parola'}</button></form>{notice&&<p role="status">{notice}</p>}</section>}

function UserManagement({selfId}:{selfId:string}){
 const [users,setUsers]=useState<AuthUser[]>([]);
 const [branches,setBranches]=useState<Branch[]>([]);
 const [doctors,setDoctors]=useState<{id:string;name:string;active:boolean}[]>([]);
 const [form,setForm]=useState(initialForm);
 const [editing,setEditing]=useState<AuthUser|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const reload=useCallback(async()=>{try{const [result,locations,medics]=await Promise.all([api<UserListResponse>('/api/users'),api<BranchListResponse>('/api/branches'),api<{doctors:{id:string;name:string;active:boolean}[]}>('/api/medical/consultants')]);setUsers(result.users);setBranches(locations.branches);setDoctors(medics.doctors)}catch(err){setError(errorMessage(err))}},[]);
 const medicOptions=(selected:string|null)=><><option value="">Selectați medicul</option>{doctors.filter(d=>d.active||d.id===selected).map(d=><option key={d.id} value={d.id}>{d.name}{!d.active?' (inactiv)':''}</option>)}</>;
 const locationName=(id:string|null)=>branches.find(b=>b.id===id)?.name||id||'—';
 const locationOptions=(selected:string|null)=><><option value="">Selectați filiala</option>{branches.filter(b=>b.active||b.id===selected).map(b=><option key={b.id} value={b.id}>{b.name}{!b.active?' (inactivă)':''}</option>)}</>;
 useEffect(()=>{void reload()},[reload]);
 const add=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();setError('');setNotice('');setBusy(true);
  try{await api('/api/users',{method:'POST',body:JSON.stringify({name:form.name,email:form.email,password:form.password,role:form.role,branchId:form.role==='branch'||form.role==='sales'?form.branchId||null:null,doctorId:form.role==='doctor'?form.doctorId||null:null})});setForm(initialForm);setNotice('Utilizator creat.');await reload()}
  catch(err){setError(errorMessage(err))}finally{setBusy(false)}
 };
 const toggle=async(user:AuthUser)=>{if(user.id===selfId)return;setError('');setNotice('');try{await api(`/api/users/${encodeURIComponent(user.id)}`,{method:'PATCH',body:JSON.stringify({active:!user.active})});setNotice(`Cont ${user.active?'dezactivat':'activat'}: ${user.name}`);await reload()}catch(err){setError(errorMessage(err))}};
 const save=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(!editing)return;setError('');setNotice('');setBusy(true);
  try{await api(`/api/users/${encodeURIComponent(editing.id)}`,{method:'PATCH',body:JSON.stringify({name:editing.name,role:editing.role,branchId:editing.role==='branch'||editing.role==='sales'?editing.branchId||null:null,doctorId:editing.role==='doctor'?editing.doctorId||null:null})});setNotice(`Cont actualizat: ${editing.name}`);setEditing(null);await reload()}
  catch(err){setError(errorMessage(err))}finally{setBusy(false)}
 };
 return <section className="om-auth-panel"><h2>Utilizatori și roluri</h2><p>Rolurile și asocierile se salvează în PostgreSQL. Doar administratorul are dreptul de a le modifica.</p>
 <form className="om-auth-form-grid" onSubmit={add}>
 <label>Nume<input value={form.name} required minLength={2} onChange={e=>setForm({...form,name:e.target.value})}/></label>
 <label>Email<input type="email" value={form.email} required onChange={e=>setForm({...form,email:e.target.value})}/></label>
 <label>Parolă inițială (minimum 12 caractere)<input type="password" value={form.password} minLength={12} required autoComplete="new-password" onChange={e=>setForm({...form,password:e.target.value})}/></label>
 <label>Rol<select value={form.role} onChange={e=>setForm({...form,role:e.target.value as AuthRole,branchId:'',doctorId:''})}>{Object.entries(labels).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
 {(form.role==='branch'||form.role==='sales')&&<label>Filiala atribuită {form.role==='branch'?'(obligatoriu)':'(opțional)'}<select value={form.branchId} required={form.role==='branch'} onChange={e=>setForm({...form,branchId:e.target.value})}>{locationOptions(form.branchId)}</select></label>}
 {form.role==='doctor'&&<label>Medic asociat (obligatoriu)<select required value={form.doctorId} onChange={e=>setForm({...form,doctorId:e.target.value})}>{medicOptions(form.doctorId)}</select></label>}
 <button type="submit" disabled={busy}>{busy?'Se salvează…':'Adaugă utilizator'}</button></form>
 <p className="om-auth-note">Filialele se creează în secțiunea «Filiale și locații», apoi se aleg din listă. Verificarea existenței și a stării active este realizată de API. Medicii se creează în «Medici și recomandări», apoi se aleg din listă.</p>
 {error&&<p role="alert" className="om-auth-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <div className="om-auth-table-wrap"><table><thead><tr><th>Angajat</th><th>Rol</th><th>Asociere</th><th>Stare</th><th>Acțiuni</th></tr></thead><tbody>{users.map(u=><tr key={u.id}><td><strong>{u.name}</strong><small>{u.email}</small></td><td>{labels[u.role]}</td><td>{u.branchId?locationName(u.branchId):doctors.find(d=>d.id===u.doctorId)?.name||u.doctorId||'—'}</td><td>{u.active?'Activ':'Blocat'}</td><td><div className="om-auth-actions"><button type="button" disabled={busy} className="om-auth-light" onClick={()=>setEditing({...u})}>Editează</button><button type="button" disabled={busy||u.id===selfId} className="om-auth-light" onClick={()=>void toggle(u)}>{u.id===selfId?'Contul propriu':u.active?'Blochează':'Activează'}</button></div></td></tr>)}</tbody></table></div>
 {editing&&<form className="om-auth-edit" onSubmit={save}><h3>Editare cont: {editing.email}</h3>
 <div className="om-auth-form-grid"><label>Nume<input required minLength={2} value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/></label>
 <label>Rol<select value={editing.role} disabled={editing.id===selfId} onChange={e=>setEditing({...editing,role:e.target.value as AuthRole,branchId:null,doctorId:null})}>{Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
 {(editing.role==='branch'||editing.role==='sales')&&<label>Filiala atribuită {editing.role==='branch'?'(obligatoriu)':'(opțional)'}<select required={editing.role==='branch'} value={editing.branchId||''} onChange={e=>setEditing({...editing,branchId:e.target.value||null})}>{locationOptions(editing.branchId)}</select></label>}
 {editing.role==='doctor'&&<label>Medic asociat (obligatoriu)<select required value={editing.doctorId||''} onChange={e=>setEditing({...editing,doctorId:e.target.value||null})}>{medicOptions(editing.doctorId)}</select></label>}
 <button type="submit" disabled={busy}>Salvează modificările</button><button type="button" className="om-auth-cancel" onClick={()=>setEditing(null)}>Anulează</button></div>
 <p className="om-auth-note">Schimbarea rolului sau asocierii revocă sesiunile active ale utilizatorului. Schimbarea propriei poziții de administrator este blocată.</p></form>}
 </section>
}

export function SecureWorkspace(){
 const navigate=useNavigate();const [session,setSession]=useState<AuthResponse|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [section,setSection]=useState<'overview'|'reports'|'users'|'branches'|'cash'|'inventory'|'transfers'|'sales'|'returns'|'medical'|'bulletins'|'telegram'|'online-orders'|'partners'|'admin-telegram'|'password'>(()=>new URLSearchParams(window.location.search).get('section')==='online-orders'?'online-orders':'overview');const [signingOut,setSigningOut]=useState(false);const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
 const [bulletinCount,setBulletinCount]=useState(0);
 const [urgentBulletins,setUrgentBulletins]=useState(0);
 useEffect(()=>{
  if(session?.user.role!=='doctor')return;
  let active=true;
  const refreshBulletins=()=>{void api<{unread:number;urgent:number}>('/api/medical/bulletins/unread-count').then(data=>{
   if(active){setBulletinCount(data.unread);setUrgentBulletins(data.urgent)}
  }).catch(()=>{})};
  refreshBulletins();
  const interval=window.setInterval(refreshBulletins,45000);
  window.addEventListener('focus',refreshBulletins);
  window.addEventListener('om-bulletins-updated',refreshBulletins);
  return()=>{active=false;window.clearInterval(interval);window.removeEventListener('focus',refreshBulletins);window.removeEventListener('om-bulletins-updated',refreshBulletins)};
 },[session?.user.role]);
 useEffect(()=>{let mounted=true;api<AuthResponse>('/api/auth/me').then(s=>{if(mounted)setSession(s)}).catch(err=>{if(mounted){if((err as {status?:number}).status===401)navigate('/login',{replace:true});else setError(errorMessage(err))}}).finally(()=>{if(mounted)setLoading(false)});return()=>{mounted=false}},[navigate]);
 const logout=async()=>{setSigningOut(true);try{await api('/api/auth/logout',{method:'POST'});navigate('/login',{replace:true})}catch(err){setError(errorMessage(err));setSigningOut(false)}};
 if(loading)return <div className="om-auth-loading">Se încarcă spațiul securizat…</div>;
 if(!session)return <div className="om-auth-loading">{error||'Nu există o sesiune activă.'} <Link to="/login">Autentificare</Link></div>;
 const {user,permissions}=session;
 const navigateTo=(target:typeof section)=>{setSection(target);setMobileMenuOpen(false);window.scrollTo({top:0,behavior:'smooth'})};
 const navButton=(target:typeof section,label:string,icon:string,alert=false)=><button key={target} type="button" className={`om-side-link${section===target?' selected':''}${alert?' om-bulletin-nav-alert':''}`} aria-current={section===target?'page':undefined} onClick={()=>navigateTo(target)}><span className="om-side-icon" aria-hidden="true">{icon}</span><span>{label}</span>{alert&&bulletinCount>0&&<span className="om-bulletin-count">{bulletinCount>99?'99+':bulletinCount}</span>}{alert&&urgentBulletins>0&&<span className="om-bulletin-urgent-label">Urgent</span>}</button>;
 const navigationGroups=[
  {label:'GENERAL',items:[navButton('overview','Panou general','⌂'),...(permissions.includes('users:manage')?[navButton('reports','Rapoarte','▤'),navButton('users','Utilizatori și roluri','♙'),navButton('branches','Filiale și locații','⌖')]:[])]},
  {label:'OPERAȚIUNI',items:[...(permissions.includes('cash:write')?[navButton('cash','Casă și ture','▣')]:[]),...((user.role==='admin'||user.role==='sales')?[navButton('online-orders','Comenzi online','▤')]:[]),...(permissions.includes('sales:write')?[navButton('sales','Vânzări','🛒'),navButton('returns','Retururi','↶')]:[]),...(user.role!=='doctor'?[navButton('transfers','Transferuri','⇄')]:[])]},
  {label:'CATALOG',items:[...(user.role!=='doctor'?[navButton('inventory','Catalog și stocuri','▧')]:[]),<Link key="shop" className="om-side-link" to="/"><span className="om-side-icon" aria-hidden="true">▱</span><span>Magazin</span></Link>]},
  {label:'PARTENERI',items:[...(user.role==='admin'?[navButton('partners','Parteneri / Bloggeri','♧')]:[]),...((user.role==='admin'||user.role==='doctor')?[navButton('medical','Medici și recomandări','♡'),navButton('bulletins','Informări către medici','✉',user.role==='doctor'&&bulletinCount>0)]:[]),...(user.role==='doctor'?[navButton('telegram','Telegram','✈')]:[])]},
  {label:'CONT',items:[...(user.role==='admin'?[navButton('admin-telegram','Notificări Telegram','✈')]:[]),navButton('password','Schimbă parola','⚿')]}
 ].filter(group=>group.items.length>0);
 return <main className="om-auth-workspace om-admin-v2">
  <button className="om-admin-mobile-toggle" type="button" onClick={()=>setMobileMenuOpen(v=>!v)} aria-expanded={mobileMenuOpen} aria-label="Deschide meniul de navigare">☰ Meniu</button>
  {mobileMenuOpen&&<button className="om-admin-mobile-overlay" aria-label="Închide meniul" onClick={()=>setMobileMenuOpen(false)}/>}
  <aside className={`om-admin-sidebar${mobileMenuOpen?' is-open':''}`} aria-label="Meniu ORTOMED">
   <div className="om-admin-sidebar-brand"><img src="/ortomed-admin-logo.png" alt="Emblema rotundă ORTOMED"/><strong>ORTOMED</strong><small>ADMINISTRATION</small></div>
   <nav className="om-admin-side-nav" aria-label="Navigare administrativă">{navigationGroups.map(group=><div className="om-side-group" key={group.label}><p className="om-side-group-title">{group.label}</p>{group.items}</div>)}</nav>
  </aside>
  <div className="om-admin-main">
   <header className="om-auth-top"><div className="om-admin-heading"><h1>Spațiu securizat</h1><span>ORTOMED <b>ADMINISTRATION</b></span></div><div className="om-auth-profile"><div className="om-admin-profile-details"><strong>{user.name}</strong><span>{labels[user.role]} · {user.email}</span></div><button type="button" onClick={()=>void logout()} disabled={signingOut}>Deconectare</button></div></header>
   <div className="om-admin-content">
{error&&<p className="om-auth-error" role="alert">{error}</p>}{section==='reports'&&user.role==='admin'&&<AdminReportsPanel/>}{section==='overview'&&user.role==='admin'&&<AdminOverviewPanel onSales={()=>navigateTo('sales')} onOrders={()=>navigateTo('online-orders')} onInventory={()=>navigateTo('inventory')}/>}
{section==='overview'&&user.role!=='admin'&&<RoleWorkspace session={session} onUsers={()=>setSection('users')} onBranches={()=>setSection('branches')} onCash={()=>setSection('cash')} onInventory={()=>setSection('inventory')} onTransfers={()=>setSection('transfers')} onSales={()=>setSection('sales')} onMedical={()=>setSection('medical')} onBulletins={()=>setSection('bulletins')}/>}{section==='users'&&permissions.includes('users:manage')&&<UserManagement selfId={user.id}/>}{section==='branches'&&permissions.includes('users:manage')&&<BranchManagement/>}{section==='cash'&&permissions.includes('cash:write')&&<CashShiftsPanel user={user}/>} {section==='sales'&&permissions.includes('sales:write')&&<SalesPanel user={user}/>} {section==='returns'&&permissions.includes('sales:write')&&<ReturnsPanel user={user}/>} {section==='inventory'&&user.role!=='doctor'&&<InventoryPanel user={user}/>} {section==='transfers'&&user.role!=='doctor'&&<TransfersPanel user={user}/>} {section==='medical'&&(user.role==='admin'||user.role==='doctor')&&<MedicalPanel user={user}/>} {section==='bulletins'&&(user.role==='admin'||user.role==='doctor')&&<MedicalBulletinsPanel user={user}/>} {section==='telegram'&&user.role==='doctor'&&<TelegramDoctorPanel/>}{section==='online-orders'&&(user.role==='admin'||user.role==='sales')&&<OnlineOrdersPanel canEdit={user.role==='admin'}/>}{section==='partners'&&user.role==='admin'&&<MarketingPartnersPanel/>}{section==='admin-telegram'&&user.role==='admin'&&<AdminTelegramPanel/>}{section==='password'&&<PasswordPanel/>}</div></div></main>;
}

export function LegacyAdminRedirect(){return <Navigate to="/login" replace/>}
