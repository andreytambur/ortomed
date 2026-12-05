import {useCallback,useEffect,useState} from 'react';
import {api,errorMessage} from './api';

type LinkState={linked:boolean;linkedAt:string|null};
export default function TelegramDoctorPanel(){
 const [status,setStatus]=useState<LinkState|null>(null);
 const [code,setCode]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const refresh=useCallback(async()=>{try{setStatus(await api<LinkState>('/api/telegram/link'))}catch(e){setError(errorMessage(e))}},[]);
 useEffect(()=>{void refresh()},[refresh]);
 const generate=async()=>{setBusy(true);setError('');setMessage('');try{const result=await api<{code:string;validMinutes:number}>('/api/telegram/link-code',{method:'POST'});setCode(result.code)}catch(e){setError(errorMessage(e))}finally{setBusy(false)}};
 const unlink=async()=>{if(!window.confirm('Doriți să dezactivați asocierea Telegram?'))return;setBusy(true);setError('');try{await api('/api/telegram/unlink',{method:'POST'});setCode('');setMessage('Asocierea a fost dezactivată.');await refresh()}catch(e){setError(errorMessage(e))}finally{setBusy(false)}};
 const deepLink=code?`https://t.me/OrtomedMedicalBot?start=${code}`:'';
 return <section className="om-auth-panel" style={{padding:24,background:'white',border:'1px solid #d1e1ee',borderRadius:12}}>
  <h2>Telegram ORTOMED — cabinet medic</h2>
  <p>Primiți notificări la vânzări din recomandările dvs., informări de la administrator și rapoarte săptămânale sau lunare. Nu trimiteți date despre pacienți în Telegram.</p>
  {error&&<p role="alert" className="om-auth-error">{error}</p>}
  {message&&<p role="status">{message}</p>}
  <p><strong>Stare:</strong> {status===null?'Se încarcă…':status.linked?'✅ Asociat':'Neasociat'}</p>
  {status?.linked&&<><p>Asociat la: {status.linkedAt?new Date(status.linkedAt).toLocaleString('ro-MD'):'—'}</p><button type="button" disabled={busy} onClick={()=>void unlink()}>Deconectează Telegram</button></>}
  {!status?.linked&&<><button type="button" disabled={busy} onClick={()=>void generate()}>{busy?'Se generează…':'Generează cod de asociere (10 minute)'}</button>
   {code&&<div style={{marginTop:16,padding:16,background:'#eef7fd',borderRadius:8}}>
    <p><strong>Cod de unică folosință (10 minute):</strong></p>
    <code style={{overflowWrap:'anywhere'}}>{code}</code>
    <p>Apăsați linkul de mai jos, apoi Start în Telegram. Nu distribuiți acest cod altor persoane.</p>
    <p><a href={deepLink} target="_blank" rel="noopener noreferrer">Deschide @OrtomedMedicalBot și asociază contul</a></p>
    <p>După confirmarea în Telegram, apăsați <strong>Verifică asocierea</strong>.</p>
   </div>}
  </>}
  <div style={{marginTop:16}}><button type="button" onClick={()=>void refresh()}>Verifică asocierea</button></div>
 </section>;
}
