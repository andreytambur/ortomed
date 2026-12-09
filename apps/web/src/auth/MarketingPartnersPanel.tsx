import {useCallback,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import './MarketingPartnersPanel.css';
import PartnerAnalytics from '../components/PartnerAnalytics';
import ReferralStats from '../components/ReferralStats';
type Partner={id:string;name:string;code:string;slug:string;promoCode:string;percent:number;phone:string;email:string;socialUrl:string;notes:string;active:boolean;createdAt:string};
type Attribution={orderId:string;orderNumber:string;orderStatus:string;partnerId:string;partnerName:string;promoCode:string;source:'link'|'promo';submittedCode:string;percentSnapshot:number;attributedTotal:number;createdAt:string};
type Commission={orderId:string;orderNumber:string;orderStatus:string;partnerId:string;partnerName:string;promoCode:string;percent:number;basisTotal:number;amount:number;state:"estimated"|"approved"|"paid"|"void";createdAt:string;note:string|null};
type OfflineSale={saleId:string;partnerId:string;partnerName:string;promoCode:string;percent:number;gross:number;refunded:number;net:number;commission:number;createdAt:string;branchId:string;paymentMethod:string;state:'estimated'|'approved'|'paid'|'void';approvedAmount:number;paidAmount:number;overpaidAmount:number;note:string|null};
type Form={name:string;percent:string;promoCode:string;phone:string;email:string;socialUrl:string;notes:string;active:boolean};
const blank:Form={name:'',percent:'5',promoCode:'',phone:'',email:'',socialUrl:'',notes:'',active:true};
const fromPartner=(p:Partner):Form=>({name:p.name,percent:String(p.percent),promoCode:p.promoCode,phone:p.phone,email:p.email,socialUrl:p.socialUrl,notes:p.notes,active:p.active});
const link=(slug:string)=>`https://ortomed.md/?ref=${encodeURIComponent(slug)}`;
export default function MarketingPartnersPanel(){
 const [items,setItems]=useState<Partner[]>([]);
 const [inviteUrl,setInviteUrl]=useState('');
 const [bulletinTitle,setBulletinTitle]=useState('');const [bulletinText,setBulletinText]=useState('');const [bulletinRecipient,setBulletinRecipient]=useState('all');const [sendingBulletin,setSendingBulletin]=useState(false);
 const createInvite=async(p:Partner)=>{if(!p.active)return;setInviteUrl('');setError('');try{const r=await api<{inviteToken:string;validHours:number}>(`/api/partners/${p.id}/cabinet-invite`,{method:'POST'});setInviteUrl(`${window.location.origin}/cabinet-blogger?invite=${encodeURIComponent(r.inviteToken)}`);setNotice(`Invitație privată pentru ${p.name}: valabilă 24 de ore. Copiați-o acum; nu va mai fi afișată.`)}catch(e){setError(errorMessage(e))}};
 const sendBulletin=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();setSendingBulletin(true);setError('');try{const r=await api<{count:number}>('/api/partners/bulletins',{method:'POST',body:JSON.stringify({title:bulletinTitle,message:bulletinText,partnerId:bulletinRecipient})});setBulletinTitle('');setBulletinText('');setNotice(`Informare transmisă către ${r.count} parteneri (în cabinet, apoi în Telegram pentru conturile conectate).`)}catch(e){setError(errorMessage(e))}finally{setSendingBulletin(false)}};

 const [attributions,setAttributions]=useState<Attribution[]>([]);
 const [reportError,setReportError]=useState('');
 const loadAttributions=useCallback(async()=>{try{const r=await api<{attributions:Attribution[]}>('/api/partners/online-attributions');setAttributions(r.attributions);setReportError('')}catch(e){setReportError(errorMessage(e))}},[]);
 const [offlineSales,setOfflineSales]=useState<OfflineSale[]>([]);
 const [offlineError,setOfflineError]=useState('');
 const [offlineBusy,setOfflineBusy]=useState(false);
 const [selectedOffline,setSelectedOffline]=useState<string[]>([]);
 const [offlineTotals,setOfflineTotals]=useState({estimated:0,approved:0,paid:0,overpaid:0});
 const loadOffline=useCallback(async()=>{try{const r=await api<{sales:OfflineSale[];totals:{estimated:number;approved:number;paid:number;overpaid:number}}>('/api/partners/offline-commissions');setOfflineSales(r.sales);setOfflineTotals(r.totals);setSelectedOffline(prev=>prev.filter(id=>r.sales.some(x=>x.saleId===id&&x.state==='estimated'&&x.commission>0)));setOfflineError('')}catch(e){setOfflineError(errorMessage(e))}},[]);
 const offlineAction=async(item:OfflineSale,action:'approve'|'paid'|'void')=>{
  let note='';
  if(action==='approve'){
   if(!window.confirm(`Aprobați comisionul de ${item.commission.toFixed(2)} MDL pentru ${item.partnerName}? Confirmați că vânzarea a fost încasată și retururile verificate.`))return;
  }else if(action==='paid'){
   if(!window.confirm(`Confirmați PLATA EFECTIVĂ către ${item.partnerName}: ${item.approvedAmount.toFixed(2)} MDL?`))return;
   note=window.prompt('Referință plată / notă (opțional):')||'';
  }else{
   const x=window.prompt('Motivul anulării (minimum 5 caractere):');if(x===null)return;note=x.trim();if(note.length<5){setOfflineError('Introduceți motivul (minimum 5 caractere).');return;}
  }
  setOfflineBusy(true);setOfflineError('');try{
   await api(`/api/partners/offline-commissions/${encodeURIComponent(item.saleId)}/action`,{method:'POST',body:JSON.stringify({action,paymentConfirmed:action==='approve',refundChecked:action==='approve',payoutConfirmed:action==='paid',note})});
   await loadOffline();
  }catch(e){setOfflineError(errorMessage(e))}finally{setOfflineBusy(false)}
 };
 const bulkApprove=async()=>{if(!selectedOffline.length)return;
  const selected=offlineSales.filter(x=>selectedOffline.includes(x.saleId));
  if(!window.confirm(`Confirmați încasarea și verificarea retururilor pentru ${selected.length} vânzări? Total estimat: ${selected.reduce((n,x)=>n+x.commission,0).toFixed(2)} MDL. Operațiunea aprobă toate sau niciuna.`))return;
  setOfflineBusy(true);setOfflineError('');try{
   await api('/api/partners/offline-commissions/bulk-approve',{method:'POST',body:JSON.stringify({saleIds:selectedOffline,paymentConfirmed:true,refundChecked:true})});
   setSelectedOffline([]);await loadOffline();
  }catch(e){setOfflineError(errorMessage(e))}finally{setOfflineBusy(false)}
 };
 const [commissions,setCommissions]=useState<Commission[]>([]);
 const [financeError,setFinanceError]=useState('');
 const [financeBusy,setFinanceBusy]=useState('');
 const [totals,setTotals]=useState({estimated:0,approved:0,paid:0,void:0});
 const loadFinance=useCallback(async()=>{try{const r=await api<{commissions:Commission[];totals:{estimated:number;approved:number;paid:number;void:number}}>('/api/partners/commissions');setCommissions(r.commissions);setTotals(r.totals);setFinanceError('')}catch(e){setFinanceError(errorMessage(e))}},[]);
 const financeAction=async(c:Commission,action:'approve'|'paid'|'void')=>{
  const promptText=action==='approve'?'Confirmați verificarea încasării și a eventualelor retururi?':action==='paid'?'Confirmați că plata către partener a fost efectuată efectiv?':'Motivul anulării comisionului (minimum 5 caractere):';
  let note='';
  if(action==='void'){const value=window.prompt(promptText);if(value===null)return;note=value.trim();if(note.length<5){setFinanceError('Motivul trebuie să aibă minimum 5 caractere.');return}}
  else if(!window.confirm(promptText))return;
  setFinanceBusy(c.orderId);setFinanceError('');
  try{await api(`/api/partners/commissions/${encodeURIComponent(c.orderId)}/action`,{method:'POST',body:JSON.stringify({action,paymentConfirmed:action!=='void',refundChecked:action==='approve',note})});await loadFinance()}
  catch(e){setFinanceError(errorMessage(e))}finally{setFinanceBusy('')}
 };
 const [form,setForm]=useState<Form>(blank);
 const [editing,setEditing]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const load=useCallback(async()=>{try{const result=await api<{partners:Partner[]}>('/api/partners');setItems(result.partners)}catch(e){setError(errorMessage(e))}},[]);
 useEffect(()=>{void load();void loadAttributions();void loadFinance();void loadOffline()},[load,loadAttributions,loadFinance,loadOffline]);
 const edit=(p:Partner)=>{setEditing(p.id);setForm(fromPartner(p));setError('');setNotice('')};
 const cancel=()=>{setEditing(null);setForm(blank);setError('')};
 const save=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();setBusy(true);setError('');setNotice('');
  try{
   await api<{partner:Partner}>(editing?`/api/partners/${editing}`:'/api/partners',{method:editing?'PATCH':'POST',body:JSON.stringify({...form,promoCode:form.promoCode.trim().toUpperCase()||undefined})});
   setNotice(editing?'Datele partenerului au fost actualizate.':'Partener înregistrat. Linkul și codul promoțional sunt afișate în registru.');
   if(!editing)setForm(blank);setEditing(null);await load();
  }catch(e){setError(errorMessage(e))}finally{setBusy(false)}
 };
 const toggle=async(p:Partner)=>{
  if(!window.confirm(`${p.active?'Dezactivați':'Activați'} partenerul ${p.name}?`))return;
  setBusy(true);setError('');setNotice('');
  try{await api(`/api/partners/${p.id}`,{method:'PATCH',body:JSON.stringify({active:!p.active})});setNotice('Starea partenerului a fost actualizată.');await load()}catch(e){setError(errorMessage(e))}finally{setBusy(false)}
 };
 const copy=async(value:string,kind:'link'|'promo')=>{
  try{await navigator.clipboard.writeText(value);setNotice(kind==='link'?'Linkul complet a fost copiat.':'Codul promoțional a fost copiat.')}catch{setError('Copierea nu este disponibilă în acest browser.')}
 };
 return <section className="om-auth-panel om-partners">
  <h2>Parteneri marketing / Bloggeri</h2>
  <p>Fiecare partener are două instrumente diferite: <strong>link referral complet</strong> pentru social media și <strong>cod promoțional</strong> pentru clienții care comandă mai târziu sau cumpără din magazin.</p>
  <p className="om-partners-warning"><strong>Etapa 08.61.6:</strong> codul promoțional poate fi folosit și la vânzările din magazin. Vânzătorii nu văd procentele. Retururile reduc calculul comisionului offline; acesta nu este automat o plată către partener.</p>
  <h3>{editing?'Editează partener':'Adaugă partener'}</h3>
  <form onSubmit={save} className="om-partner-form">
   <label>Nume / Brand<input required minLength={2} maxLength={160} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
   <label>Comision contractual (%)<input required type="number" min={0} max={100} step="0.01" value={form.percent} onChange={e=>setForm({...form,percent:e.target.value})}/></label>
   <label>Cod promoțional (4–24 litere sau cifre)<input maxLength={24} pattern="[A-Za-z0-9]{4,24}" placeholder="Automat, dacă lăsați gol" value={form.promoCode} onChange={e=>setForm({...form,promoCode:e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'')})}/><small>Exemplu: MARIA10. Este un identificator, nu acordă reducere automat.</small></label>
   <label>Telefon<input maxLength={50} value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
   <label>Email<input type="email" maxLength={254} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label>
   <label>Rețea socială (URL)<input type="url" maxLength={500} placeholder="https://..." value={form.socialUrl} onChange={e=>setForm({...form,socialUrl:e.target.value})}/></label>
   <label className="om-partner-full">Note administrative<textarea rows={2} maxLength={1000} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
   <label className="om-partner-check"><input type="checkbox" checked={form.active} onChange={e=>setForm({...form,active:e.target.checked})}/> Partener activ</label>
   <div className="om-partner-actions"><button type="submit" disabled={busy}>{busy?'Se salvează…':editing?'Salvează modificările':'Înregistrează partener'}</button>{editing&&<button type="button" disabled={busy} className="om-auth-light" onClick={cancel}>Anulează</button>}</div>
  </form>
  {error&&<p className="om-auth-error" role="alert">{error==='PROMO_CODE_ALREADY_USED'?'Acest cod promoțional este utilizat deja de alt partener.':error}</p>}{notice&&<p role="status">{notice}</p>}
  <h3>Acces privat blogger și informări</h3>
 <p>Administratorul emite un link de invitație pentru activarea parolei. După activare, partenerul intră pe <a href="/cabinet-blogger" target="_blank" rel="noreferrer">/cabinet-blogger</a>. Nu transmiteți invitația în public.</p>
 {inviteUrl&&<div className="om-partner-invite"><strong>Link de activare (24h, utilizare unică):</strong><p style={{overflowWrap:'anywhere'}}>{inviteUrl}</p><button type="button" onClick={()=>void navigator.clipboard.writeText(inviteUrl)}>Copiază invitația</button> <button type="button" onClick={()=>setInviteUrl('')}>Ascunde</button></div>}
 <form onSubmit={sendBulletin} className="om-partner-form"><h3 className="om-partner-full">Informare pentru bloggeri</h3><label>Destinatari<select value={bulletinRecipient} onChange={e=>setBulletinRecipient(e.target.value)}><option value="all">Toți partenerii activi</option>{items.filter(x=>x.active).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Titlu<input required maxLength={180} value={bulletinTitle} onChange={e=>setBulletinTitle(e.target.value)}/></label><label className="om-partner-full">Mesaj<textarea required rows={3} maxLength={3000} value={bulletinText} onChange={e=>setBulletinText(e.target.value)}/></label><div className="om-partner-full"><button type="submit" disabled={sendingBulletin}>{sendingBulletin?'Se transmite...':'Trimite informarea către parteneri'}</button></div></form>
 <h3>Registrul partenerilor ({items.length})</h3>
  <div className="om-partner-table"><table><thead><tr><th>Partener</th><th>Link referral complet</th><th>Cod promoțional</th><th>Procent</th><th>Stare</th><th>Acțiuni</th></tr></thead><tbody>
   {items.map(p=><tr key={p.id}>
    <td><strong>{p.name}</strong><small>{p.phone||p.email||'—'}</small></td>
    <td><a href={link(p.slug)} target="_blank" rel="noopener noreferrer" className="om-partner-url">{link(p.slug)}</a><div><button type="button" className="om-auth-light" onClick={()=>void copy(link(p.slug),'link')}>Copiază linkul</button></div></td>
    <td><code className="om-partner-promo">{p.promoCode}</code><div><button type="button" className="om-auth-light" onClick={()=>void copy(p.promoCode,'promo')}>Copiază codul</button></div></td>
    <td>{p.percent.toLocaleString('ro-RO',{maximumFractionDigits:2})}%</td><td>{p.active?'Activ':'Inactiv'}</td>
    <td><div className="om-partner-actions"><button type="button" className="om-auth-light" disabled={busy||!p.active} onClick={()=>void createInvite(p)}>Acces cabinet</button><button type="button" className="om-auth-light" disabled={busy} onClick={()=>edit(p)}>Editează</button><button type="button" className="om-auth-light" disabled={busy} onClick={()=>void toggle(p)}>{p.active?'Dezactivează':'Activează'}</button></div></td>
   </tr>)}
   {!items.length&&<tr><td colSpan={6}>Nu există parteneri înregistrați.</td></tr>}
  </tbody></table></div>
  <h3>Comenzi online atribuite ({attributions.length})</h3>
  <p>Acestea sunt <strong>atribuiri preliminare</strong>, nu comisioane de plată. Comenzile anulate, neachitate sau returnate nu constituie bază de remunerare.</p>
  <button type="button" className="om-auth-light" onClick={()=>void loadAttributions()}>Actualizează raportul</button>
  {reportError&&<p role="alert" className="om-auth-error">{reportError}</p>}
  <div className="om-partner-table"><table><thead><tr><th>Comandă</th><th>Partener</th><th>Sursă</th><th>Total comandă</th><th>Rată contractuală</th><th>Stare</th></tr></thead><tbody>
   {attributions.map(a=><tr key={a.orderId}><td>#{a.orderNumber}</td><td>{a.partnerName}</td><td>{a.source==='promo'?`Cod: ${a.submittedCode}`:`Link: ${a.submittedCode}`}</td><td>{a.attributedTotal.toFixed(2)} MDL</td><td>{a.percentSnapshot}%</td><td>{a.orderStatus}</td></tr>)}
   {!attributions.length&&<tr><td colSpan={6}>Nu există încă comenzi atribuite.</td></tr>}
  </tbody></table></div>

  <h3>Comisioane bloggeri — comenzi finalizate ({commissions.length})</h3>
  <p className="om-partners-warning"><strong>Separăm trei situații:</strong> „Calculat” = estimare după finalizarea comenzii; „Aprobat” = administratorul a verificat încasarea și retururile; „Plătit” = transferul către partener a fost confirmat. Statutul „Finalizată” singur NU dovedește plata. Retururile offline reduc automat baza calculată. Confirmarea și înregistrarea plăților POS sunt disponibile în registrul de mai jos.</p>
  <div className="om-partner-finance-kpis"><div><strong>{totals.estimated.toFixed(2)} MDL</strong><span>Calculat, nevalidat</span></div><div><strong>{totals.approved.toFixed(2)} MDL</strong><span>De plată</span></div><div><strong>{totals.paid.toFixed(2)} MDL</strong><span>Plătit</span></div></div>
  <button type="button" className="om-auth-light" onClick={()=>void loadFinance()}>Actualizează comisioanele</button>
  {financeError&&<p role="alert" className="om-auth-error">{financeError}</p>}
  <div className="om-partner-table"><table><thead><tr><th>Comandă</th><th>Partener</th><th>Baza de calcul</th><th>Rată</th><th>Comision</th><th>Stare</th><th>Acțiune</th></tr></thead><tbody>
  {commissions.map(c=><tr key={c.orderId}><td>#{c.orderNumber}</td><td>{c.partnerName}</td><td>{c.basisTotal.toFixed(2)} MDL</td><td>{c.percent}%</td><td><strong>{c.amount.toFixed(2)} MDL</strong></td><td>{({estimated:'Calculat',approved:'Aprobat',paid:'Plătit',void:'Anulat'})[c.state]}</td><td>{c.state==='estimated'?<><button type="button" disabled={!!financeBusy} onClick={()=>void financeAction(c,'approve')}>Confirmă încasarea</button> <button type="button" disabled={!!financeBusy} onClick={()=>void financeAction(c,'void')}>Anulează</button></>:c.state==='approved'?<button type="button" disabled={!!financeBusy} onClick={()=>void financeAction(c,'paid')}>Marchează plătit</button>:'—'}</td></tr>)}
  {!commissions.length&&<tr><td colSpan={7}>Nu există comisioane calculate încă.</td></tr>}
  </tbody></table></div>
  <h3>Comisioane POS / vânzări în magazin ({offlineSales.length})</h3>
  <p>„Calculat” nu înseamnă plată. „Aprobat” confirmă verificarea încasării și retururilor. „Plătit” se înregistrează numai după transferul efectiv. Returul după aprobare retrimite comisionul la verificare. Returul după plată creează o diferență de reconciliat.</p>
  <div className="om-partner-summary" style={{display:'flex',gap:16,flexWrap:'wrap',marginBottom:12}}>
   <strong>Calculat: {offlineTotals.estimated.toFixed(2)} MDL</strong>
   <strong>Aprobat: {offlineTotals.approved.toFixed(2)} MDL</strong>
   <strong>Plătit: {offlineTotals.paid.toFixed(2)} MDL</strong>
   {offlineTotals.overpaid>0&&<strong style={{color:'#a14c00'}}>Ajustare retur după plată: {offlineTotals.overpaid.toFixed(2)} MDL</strong>}
  </div>
  <button type="button" className="om-auth-light" disabled={offlineBusy} onClick={()=>void loadOffline()}>Actualizează vânzările din magazin</button>{' '}
  <button type="button" disabled={offlineBusy||!selectedOffline.length} onClick={()=>void bulkApprove()}>Aprobă selectate ({selectedOffline.length})</button>
  {offlineError&&<p className="om-auth-error" role="alert">{offlineError}</p>}
  <div className="om-partner-table"><table><thead><tr><th>Selectează</th><th>Vânzare POS</th><th>Data</th><th>Partener</th><th>Filială</th><th>Cod</th><th>Vânzare</th><th>Retur</th><th>Baza netă</th><th>Rată</th><th>Comision</th><th>Stare</th><th>Acțiuni</th></tr></thead><tbody>
  {offlineSales.map(r=><tr key={r.saleId}>
   <td><input aria-label={`Selectează vânzarea ${r.saleId.slice(0,8)}`} type="checkbox" disabled={offlineBusy||r.state!=='estimated'||r.commission<=0} checked={selectedOffline.includes(r.saleId)} onChange={e=>setSelectedOffline(prev=>e.target.checked?[...prev,r.saleId]:prev.filter(id=>id!==r.saleId))}/></td>
   <td><small>{r.saleId.slice(0,8)}</small></td><td>{new Date(r.createdAt).toLocaleDateString('ro-MD')}</td><td>{r.partnerName}</td><td>{r.branchId}</td><td>{r.promoCode}</td><td>{r.gross.toFixed(2)} MDL</td><td>{r.refunded.toFixed(2)} MDL</td><td>{r.net.toFixed(2)} MDL</td><td>{r.percent}%</td>
   <td><strong>{(r.state==='paid'?r.paidAmount:r.state==='approved'?r.approvedAmount:r.commission).toFixed(2)} MDL</strong>{r.overpaidAmount>0&&<div style={{color:'#a14c00'}}>De reconciliat: {r.overpaidAmount.toFixed(2)} MDL</div>}</td>
   <td>{({estimated:'Calculat',approved:'Aprobat',paid:'Plătit',void:'Anulat'})[r.state]}</td>
   <td>{r.state==='estimated'?<><button type="button" disabled={offlineBusy||r.commission<=0} onClick={()=>void offlineAction(r,'approve')}>Aprobă</button>{' '}<button type="button" className="om-auth-light" disabled={offlineBusy} onClick={()=>void offlineAction(r,'void')}>Anulează</button></>:r.state==='approved'?<button type="button" disabled={offlineBusy} onClick={()=>void offlineAction(r,'paid')}>Marchează plătit</button>:'—'}</td>
  </tr>)}
  {!offlineSales.length&&<tr><td colSpan={13}>Nu există vânzări la casă atribuite bloggerilor.</td></tr>}
  </tbody></table></div>
  <PartnerAnalytics admin partners={items.map(p=>({id:p.id,name:p.name}))}/>
  <ReferralStats admin partners={items.map(p=>({id:p.id,name:p.name}))}/>
  <p className="om-auth-note">Doar administratorul vede procentul contractual. Codul promo poate fi schimbat de administrator; linkul unui partener rămâne stabil. Codul intern {<code>OM…</code>} nu este destinat publicității.</p>
 </section>;
}
