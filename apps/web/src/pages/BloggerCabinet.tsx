import {useCallback,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import './BloggerCabinet.css';
import PartnerAnalytics from '../components/PartnerAnalytics';
import ReferralStats from '../components/ReferralStats';
const base=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');
async function request<T>(path:string,method='GET',body?:unknown):Promise<T>{
 const res=await fetch(base+'/api/partner-portal'+path,{method,credentials:'include',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
 const json=await res.json().catch(()=>({}));if(!res.ok)throw Error(json.error||'REQUEST_FAILED');return json;
}
type Partner={name:string;slug:string;promoCode:string;percent:number};
type Ledger={order_id:string;number:string;total:number;percent:number;amount:number;state:'estimated'|'approved'|'paid'|'void';created_at:string;order_status:string;channel?:'online'|'offline';overpaid_amount?:number;calculated_amount?:number};
type Message={id:string;title:string;message:string;created_at:string;read_at:string|null};
type View={partner:Partner;commissions:Ledger[];attributions:{number:string;total:number;source:string;status:string}[];totals:{estimated:number;approved:number;paid:number;void:number};telegram:{linked:boolean;linkedAt:string|null};messages:Message[]};
const money=(n:number)=>new Intl.NumberFormat('ro-MD',{style:'currency',currency:'MDL'}).format(Number(n)||0);
const date=(s:string)=>new Date(s).toLocaleDateString('ro-MD');
const labels={estimated:'Calculat',approved:'Aprobat pentru plată',paid:'Plătit',void:'Anulat'};
export default function BloggerCabinet(){
 const params=new URLSearchParams(location.search);const invite=params.get('invite')||'';
 const [data,setData]=useState<View|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [message,setMessage]=useState('');
 const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [again,setAgain]=useState('');const [busy,setBusy]=useState(false);const [linkCode,setLinkCode]=useState('');
 const refresh=useCallback(async()=>{try{setData(await request<View>('/me'));setError('')}catch(e){setData(null);if((e as Error).message!=='UNAUTHENTICATED')setError((e as Error).message)}finally{setLoading(false)}},[]);
 useEffect(()=>{void refresh()},[refresh]);
 const submit=async(e:FormEvent)=>{e.preventDefault();setError('');setBusy(true);try{
  if(invite){if(password!==again)throw Error('Parolele nu coincid.');await request('/activate','POST',{token:invite,password});history.replaceState(null,'','/cabinet-blogger')}
  else await request('/login','POST',{email,password});
  setPassword('');setAgain('');await refresh();
 }catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 const copy=async(v:string)=>{try{await navigator.clipboard.writeText(v);setMessage('Copiat în clipboard.')}catch{setMessage('Selectați textul și copiați manual.')}};
 const createCode=async()=>{setBusy(true);setError('');try{const r=await request<{code:string;validMinutes:number}>('/telegram-code','POST');setLinkCode(r.code)}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 const logout=async()=>{await request('/logout','POST');setData(null);setLinkCode('')};
 if(loading)return <main className="bp-wrap"><p>Se verifică accesul...</p></main>;
 return <main className="bp-wrap"><div className="bp-head"><div><div className="bp-logo">ORTO<span>MED</span> <small>PARTNERS</small></div><h1>Cabinet partener</h1><p>Acces privat pentru partenerii de marketing ORTOMED.</p></div><div>{data&&<button onClick={()=>void logout()}>Deconectare</button>} <a href="/">Magazin ORTOMED</a></div></div>
 {error&&<p className="bp-error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 {!data?<section className="bp-card bp-login"><h2>{invite?'Activează cabinetul':'Autentificare blogger'}</h2><p>{invite?'Alegeți o parolă de minimum 12 caractere pentru accesul la rapoarte.':'Autentificați-vă cu emailul înregistrat de administrator.'}</p><form onSubmit={submit}>
 {!invite&&<label>Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label>}
 <label>Parolă<input required type="password" minLength={invite?12:1} autoComplete={invite?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 {invite&&<label>Confirmați parola<input required type="password" minLength={12} autoComplete="new-password" value={again} onChange={e=>setAgain(e.target.value)}/></label>}
 <button type="submit" disabled={busy}>{busy?'Se procesează...':invite?'Activează contul':'Intră în cabinet'}</button></form></section>:<>
 <section className="bp-card"><h2>Bun venit, {data.partner.name}</h2><div className="bp-link"><div><small>Linkul dvs. referral</small><strong>{`https://ortomed.md/?ref=${data.partner.slug}`}</strong></div><button onClick={()=>void copy(`https://ortomed.md/?ref=${data.partner.slug}`)}>Copiază linkul</button></div><div className="bp-link"><div><small>Cod promoțional / pentru magazine</small><strong>{data.partner.promoCode}</strong></div><button onClick={()=>void copy(data.partner.promoCode)}>Copiază codul</button></div><p>Rată contractuală: <strong>{data.partner.percent}%</strong>. Codul promoțional nu oferă automat reducere clientului.</p></section>
 <div className="bp-grid">{([{key:'estimated',title:'Calculat, nevalidat'},{key:'approved',title:'Aprobat pentru plată'},{key:'paid',title:'Plătit'}] as const).map(k=><div key={k.key} className="bp-card bp-stat"><small>{k.title}</small><strong>{money(data.totals[k.key])}</strong></div>)}</div>
 <section className="bp-card"><h2>Vânzări și comisioane</h2><p>Comisioanele din magazine se calculează din vânzările înregistrate și se reduc automat cu retururile. Calculat nu înseamnă încasat sau achitat. Doar administratorul poate confirma plata și remunerația.</p><div className="bp-scroll"><table><thead><tr><th>Origine</th><th>Comandă / vânzare</th><th>Data</th><th>Vânzare</th><th>Rată</th><th>Comision</th><th>Stare</th></tr></thead><tbody>{data.commissions.map(c=><tr key={c.order_id}><td>{c.channel==='offline'?'Magazin':'Online'}</td><td>{c.channel==='offline'?`POS ${c.number}`:`#${c.number}`}</td><td>{date(c.created_at)}</td><td>{money(c.total)}</td><td>{c.percent}%</td><td>{money(c.amount)}</td><td>{labels[c.state]}{(c.overpaid_amount||0)>0&&<div style={{color:'#a14c00'}}>Ajustare după retur: {money(c.overpaid_amount||0)}</div>}</td></tr>)}{!data.commissions.length&&<tr><td colSpan={7}>Nu există comisioane înregistrate încă.</td></tr>}</tbody></table></div></section>
 <PartnerAnalytics/>
  <ReferralStats/>
 <section className="bp-card"><h2>Conectare Telegram</h2><p>Același bot ORTOMED pentru medici și bloggeri, dar rapoartele sunt separate. Conectați un cont Telegram personal printr-un cod de unică folosință.</p><p>Stare: <strong>{data.telegram.linked?'Conectat':'Neconectat'}</strong></p>{!data.telegram.linked?<><button disabled={busy} onClick={()=>void createCode()}>Generează cod Telegram (10 min)</button>{linkCode&&<div className="bp-link"><div><small>Cod privat, valabil 10 minute — nu îl distribuiți</small><strong>{linkCode}</strong><small>Deschideți botul și trimiteți: /start {linkCode}</small></div><button onClick={()=>void copy(`/start ${linkCode}`)}>Copiază comanda</button></div>}<p><a href="https://t.me/OrtomedMedicalBot" target="_blank" rel="noreferrer">Deschide @OrtomedMedicalBot</a></p></>:<button onClick={async()=>{if(!confirm('Deconectați Telegram?'))return;await request('/telegram-unlink','POST');await refresh()}}>Deconectează Telegram</button>}</section>
 <section className="bp-card"><h2>Informări importante de la ORTOMED</h2>{!data.messages.length&&<p>Nu există mesaje.</p>}{data.messages.map(b=><article className="bp-message" key={b.id}><div><strong>{b.title}</strong><small>{date(b.created_at)} · {b.read_at?'Citit':'Necitit'}</small></div><p>{b.message}</p>{!b.read_at&&<button onClick={async()=>{await request(`/messages/${b.id}/read`,'POST');await refresh()}}>Am citit</button>}</article>)}</section>
 <button onClick={()=>void refresh()}>Actualizează datele</button>
 </>}
 </main>
}
