import {useCallback,useEffect,useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {AuthUser,Branch,BranchListResponse} from './api';

type CashShift={id:string;branchId:string;branchName:string;openedBy:string;openerName:string;openedAt:string;openingCash:string;status:'open'|'closed';closedBy:string|null;closedAt:string|null;countedCash:string|null;expectedCash:string|null;differenceCash:string|null;closingNote:string;netMovements:string;cashSales:string;cardSales:string;bankSales:string;cashRefunds:string;cardRefunds:string;bankRefunds:string};
const money=(value:string|null)=>value==null?'—':`${Number(value).toFixed(2)} MDL`;
const date=(s:string|null)=>s?new Date(s).toLocaleString('ro-MD'):'—';
export default function CashShiftsPanel({user}:{user:AuthUser}){
 const [branches,setBranches]=useState<Branch[]>([]),[branchId,setBranchId]=useState(user.role==='admin'?'':user.branchId||'');
 const [shifts,setShifts]=useState<CashShift[]>([]),[opening,setOpening]=useState('0.00'),[counted,setCounted]=useState('0.00');
 const [closingNote,setClosingNote]=useState(''),[movementKind,setMovementKind]=useState<'deposit'|'withdrawal'>('deposit');
 const [amount,setAmount]=useState(''),[reason,setReason]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const fetchData=useCallback(async()=>{
  const [locations,result]=await Promise.all([api<BranchListResponse>('/api/branches'),api<{shifts:CashShift[]}>(`/api/cash/shifts${branchId?`?branchId=${encodeURIComponent(branchId)}`:''}`)]);
  setBranches(locations.branches);setShifts(result.shifts);
 },[branchId]);
 useEffect(()=>{let current=true;void fetchData().catch(e=>{if(current)setError(errorMessage(e))});return()=>{current=false}},[fetchData]);
 const filtered=useMemo(()=>shifts.filter(s=>!branchId||s.branchId===branchId),[shifts,branchId]);
 const active=filtered.find(s=>s.status==='open');
 const submit=async(path:string,body:Record<string,unknown>,success:string)=>{
  setBusy(true);setError('');setNotice('');try{await api(path,{method:'POST',body:JSON.stringify(body)});setNotice(success);await fetchData()}catch(err){setError(errorMessage(err))}finally{setBusy(false)}
 };
 const open=(e:FormEvent)=>{e.preventDefault();if(!branchId)return setError('Selectați filiala.');void submit('/api/cash/shifts/open',{branchId,openingCash:opening},'Tura a fost deschisă.');};
 const close=(e:FormEvent)=>{e.preventDefault();if(!active)return;void submit(`/api/cash/shifts/${active.id}/close`,{countedCash:counted,note:closingNote},'Tura a fost închisă.');};
 const movement=(e:FormEvent)=>{e.preventDefault();if(!active)return;void submit(`/api/cash/shifts/${active.id}/movements`,{kind:movementKind,amount,note:reason},'Operațiunea a fost înregistrată.');setAmount('');setReason('');};
 const expected=active?(Number(active.openingCash)+Number(active.netMovements)+Number(active.cashSales)-Number(active.cashRefunds||0)).toFixed(2):'0.00';
 return <section className="om-auth-panel"><h2>Casă și ture · PostgreSQL</h2>
  <p>O singură tură deschisă pe filială. Fiecare operațiune este asociată utilizatorului și locației. Vânzările și retururile prin API sunt incluse în calcul; tranzacțiile DEMO nu sunt incluse.</p>
  {user.role==='admin'?<label>Filiala<select value={branchId} onChange={e=>setBranchId(e.target.value)}><option value="">Toate filialele (istoric)</option>{branches.map(b=><option value={b.id} key={b.id}>{b.name}{!b.active?' (inactivă)':''}</option>)}</select></label>:<p><strong>Filială atribuită:</strong> {branches.find(b=>b.id===user.branchId)?.name||user.branchId||'Nicio filială'}</p>}
  {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!active&&branchId&&<form onSubmit={open} className="om-auth-edit"><h3>Deschide tură</h3><div className="om-auth-form-grid"><label>Numerar inițial (MDL)<input type="number" min="0" max="999999999999" step="0.01" value={opening} required onChange={e=>setOpening(e.target.value)}/></label><button type="submit" disabled={busy||!branches.some(b=>b.id===branchId&&b.active)}>Deschide tura de casă</button></div></form>}
  {active&&<><div className="om-auth-edit"><h3>Tură deschisă · {active.branchName}</h3><p>Operator: <strong>{active.openerName}</strong> · Deschisă: {date(active.openedAt)}</p><p>Numerar inițial: <strong>{money(active.openingCash)}</strong> · Ajustări nete: <strong>{money(active.netMovements)}</strong> · Vânzări numerar: <strong>{money(active.cashSales)}</strong> · Retururi numerar: <strong>{money(active.cashRefunds||'0')}</strong> · Numerar așteptat: <strong>{money(expected)}</strong></p><p className="om-auth-note">Numerarul așteptat include vânzările cash și scade retururile cash din PostgreSQL. Plățile card și bancă nu cresc numerarul fizic.</p></div>
   <p>Vânzări card: <strong>{money(active.cardSales)}</strong> · Transfer bancar: <strong>{money(active.bankSales)}</strong> · Retururi card: <strong>{money(active.cardRefunds||'0')}</strong> · Retururi transfer: <strong>{money(active.bankRefunds||'0')}</strong></p>
   <form onSubmit={movement} className="om-auth-edit"><h3>Mișcare de numerar</h3><div className="om-auth-form-grid"><label>Tip<select value={movementKind} onChange={e=>setMovementKind(e.target.value as 'deposit'|'withdrawal')}><option value="deposit">Depunere</option><option value="withdrawal">Retragere</option></select></label><label>Sumă (MDL)<input type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} required/></label><label>Motiv (minimum 3 caractere)<input minLength={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} required/></label><button type="submit" disabled={busy}>Înregistrează</button></div></form>
   {(user.role==='admin'||active.openedBy===user.id)&&<form onSubmit={close} className="om-auth-edit"><h3>Închide tură</h3><div className="om-auth-form-grid"><label>Numerar numărat (MDL)<input type="number" min="0" step="0.01" value={counted} required onChange={e=>setCounted(e.target.value)}/></label><label>Notă (opțional)<input maxLength={500} value={closingNote} onChange={e=>setClosingNote(e.target.value)}/></label><button disabled={busy} type="submit">Închide tura</button></div><p className="om-auth-note">Diferența va fi înregistrată în PostgreSQL. Doar operatorul care a deschis tura sau administratorul o poate închide.</p></form>}
  </>}
  <h3>Istoric ture</h3><div className="om-auth-table-wrap"><table><thead><tr><th>Filială</th><th>Operator</th><th>Deschidere</th><th>Închidere</th><th>Inițial</th><th>Așteptat</th><th>Numărat</th><th>Diferență</th><th>Stare</th></tr></thead><tbody>{filtered.map(s=><tr key={s.id}><td>{s.branchName}</td><td>{s.openerName}</td><td>{date(s.openedAt)}</td><td>{date(s.closedAt)}</td><td>{money(s.openingCash)}</td><td>{s.status==='open'?money((Number(s.openingCash)+Number(s.netMovements)+Number(s.cashSales)-Number(s.cashRefunds||0)).toFixed(2)):money(s.expectedCash)}</td><td>{money(s.countedCash)}</td><td>{money(s.differenceCash)}</td><td>{s.status==='open'?'Deschisă':'Închisă'}</td></tr>)}</tbody></table></div>
 </section>
}
