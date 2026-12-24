import {useCallback,useEffect,useState} from 'react';
import {api,errorMessage} from './api';

type LinkState={linked:boolean;linkedAt:string|null};
export default function AdminTelegramPanel(){
 const [link,setLink]=useState<LinkState|null>(null);
 const [code,setCode]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const refresh=useCallback(async()=>{
  try{setLink(await api<LinkState>('/api/admin/telegram/link'));setError('')}
  catch(e){setError(errorMessage(e))}
 },[]);
 useEffect(()=>{void refresh()},[refresh]);
 const generate=async()=>{
  setBusy(true);setError('');setNotice('');
  try{const r=await api<{code:string;validMinutes:number}>('/api/admin/telegram/link-code',{method:'POST'});setCode(r.code)}
  catch(e){setError(errorMessage(e))}finally{setBusy(false)}
 };
 const unlink=async()=>{
  if(!window.confirm('Deconectați notificările Telegram pentru acest administrator?'))return;
  setBusy(true);setError('');
  try{await api('/api/admin/telegram/unlink',{method:'POST'});setCode('');setNotice('Telegram a fost deconectat.');await refresh()}
  catch(e){setError(errorMessage(e))}finally{setBusy(false)}
 };
 return <section className="om-auth-panel om-admin-telegram-panel">
  <h2>Notificări Telegram · Comenzi online</h2>
  <p>Conectați contul dvs. personal la botul ORTOMED deja existent. La fiecare comandă online nouă veți primi produsele, datele de contact și o verificare informativă a stocurilor.</p>
  <p>Acest modul este disponibil numai administratorului. Notificările medicilor și partenerilor rămân separate.</p>
  {error&&<p className="om-auth-error" role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  <p><strong>Stare:</strong> {link===null?'Se verifică…':link.linked?'✅ Telegram asociat':'Neasociat'}</p>
  {link?.linked?<>
   <p>Asociat la: {link.linkedAt?new Date(link.linkedAt).toLocaleString('ro-MD'):'—'}</p>
   <button type="button" disabled={busy} onClick={()=>void unlink()}>Deconectează Telegram</button>
  </>:<>
   <button type="button" disabled={busy} onClick={()=>void generate()}>{busy?'Se generează…':'Generează cod de asociere (10 minute)'}</button>
   {code&&<div className="om-admin-telegram-code">
    <p>Cod unic valabil 10 minute:</p><code>{code}</code>
    <p>Deschideți botul ORTOMED, apăsați Start și reveniți aici pentru verificare. Nu transmiteți codul altor persoane.</p>
    <a href={`https://t.me/OrtomedMedicalBot?start=adm_${code}`} target="_blank" rel="noopener noreferrer">Deschide @OrtomedMedicalBot</a>
   </div>}
  </>}
  <div style={{marginTop:16}}><button type="button" className="om-auth-light" onClick={()=>void refresh()}>Verifică asocierea</button></div>
  <p className="om-auth-note">Stocul nu se rezervă la primirea comenzii. Verificați disponibilitatea în „Comenzi online” înainte de confirmare. În cazul indisponibilității Telegram, evenimentele rămân în coada de livrare.</p>
 </section>;
}
