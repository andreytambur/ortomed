import {useCallback,useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {AuthUser,Branch,BranchListResponse} from './api';
type Sale={id:string;branchId:string;branchName:string;sellerName:string;paymentMethod:'cash'|'card'|'bank';total:string;createdAt:string};
type ReturnItem={saleItemId:string;variantId:string;sku:string;productName:string;size:string;side:string;quantity:number;returnedQuantity:number;unitPrice:string;subtotal:string};
type SaleDetail={sale:{id:string;paymentMethod:'cash'|'card'|'bank';total:string};items:ReturnItem[]};
type ReturnRow={id:string;saleId:string;amount:string;refundMethod:string;reason:string;operatorName:string;createdAt:string};
type Shift={id:string;branchId:string;status:'open'|'closed'};
const labels={cash:'Numerar',card:'Card',bank:'Transfer bancar'};
export default function ReturnsPanel({user}:{user:AuthUser}){
 const isAdmin=user.role==='admin';const [branches,setBranches]=useState<Branch[]>([]);const [branchId,setBranchId]=useState(isAdmin?'central':user.branchId||'');
 const [sales,setSales]=useState<Sale[]>([]),[returns,setReturns]=useState<ReturnRow[]>([]),[shifts,setShifts]=useState<Shift[]>([]);
 const [saleId,setSaleId]=useState(''),[detail,setDetail]=useState<SaleDetail|null>(null),[quantities,setQuantities]=useState<Record<string,string>>({});
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const requestId=useRef(crypto.randomUUID());
 const refresh=useCallback(async()=>{
  if(!branchId)return;
  const query=`?branchId=${encodeURIComponent(branchId)}`;
  const [s,r,sh]=await Promise.all([api<{sales:Sale[]}>('/api/sales'+query),api<{returns:ReturnRow[]}>('/api/returns'+query),api<{shifts:Shift[]}>('/api/cash/shifts'+query)]);
  setSales(s.sales);setReturns(r.returns);setShifts(sh.shifts);
 },[branchId]);
 useEffect(()=>{let live=true;api<BranchListResponse>('/api/branches').then(x=>{if(live)setBranches(x.branches)}).catch(e=>{if(live)setError(errorMessage(e))});return()=>{live=false}},[]);
 useEffect(()=>{setSaleId('');setDetail(null);setQuantities({});setReason('');requestId.current=crypto.randomUUID();void refresh().catch(e=>setError(errorMessage(e)))},[refresh]);
 const loadSale=async(id:string)=>{setSaleId(id);setDetail(null);setQuantities({});requestId.current=crypto.randomUUID();setNotice('');setError('');if(!id)return;
  try{const d=await api<SaleDetail>(`/api/returns/sales/${encodeURIComponent(id)}?branchId=${encodeURIComponent(branchId)}`);setDetail(d)}catch(e){setError(errorMessage(e))}
 };
 const selected=detail?.items.map(i=>({...i,quantityToReturn:Number(quantities[i.saleItemId]||0)})).filter(i=>i.quantityToReturn>0)||[];
 const amount=selected.reduce((sum,i)=>{const cents=Math.round(Number(i.subtotal)*100),q=i.quantity;const cumulative=(units:number)=>Math.floor((cents*units+Math.floor(q/2))/q);return sum+cumulative(i.returnedQuantity+i.quantityToReturn)-cumulative(i.returnedQuantity)},0)/100;
 const open=shifts.some(s=>s.branchId===branchId&&s.status==='open');
 const valid=selected.length>0&&selected.every(i=>Number.isSafeInteger(i.quantityToReturn)&&i.quantityToReturn<=i.quantity-i.returnedQuantity)&&reason.trim().length>=3&&reason.trim().length<=500;
 const submit=async(e:FormEvent)=>{e.preventDefault();if(!detail||!open||!valid||busy)return;setBusy(true);setError('');setNotice('');
  try{const result=await api<{id:string;amount:string;replayed?:boolean}>('/api/returns',{method:'POST',body:JSON.stringify({requestId:requestId.current,branchId,saleId:detail.sale.id,items:selected.map(i=>({saleItemId:i.saleItemId,quantity:i.quantityToReturn})),reason:reason.trim()})});setNotice(`Retur înregistrat: ${result.amount} MDL · ${result.id}`);requestId.current=crypto.randomUUID();setQuantities({});setReason('');await refresh();await loadSale(detail.sale.id);setNotice(`Retur înregistrat: ${result.amount} MDL · ${result.id}`)}
  catch(e){setError(errorMessage(e));await refresh().catch(()=>{})}finally{setBusy(false)}
 };
 return <section className="om-auth-panel"><h2>Retururi · PostgreSQL</h2><p>Retur parțial sau integral numai după vânzarea inițială, în aceeași filială și cu tura de casă deschisă. Înregistrare internă: <strong>nu execută rambursarea bancară și nu emite document fiscal.</strong></p>
 {isAdmin?<label>Filială<select value={branchId} onChange={e=>setBranchId(e.target.value)}>{branches.filter(b=>b.active).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>:<p>Filiala atribuită: <strong>{branches.find(b=>b.id===branchId)?.name||branchId}</strong></p>}
 <p><strong>Tură de casă:</strong> {open?'Deschisă':'Închisă — deschideți o tură înainte de retur.'}</p>
 {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <form onSubmit={submit}><label>Vânzarea inițială<select value={saleId} onChange={e=>void loadSale(e.target.value)} required><option value="">Selectați bonul din lista de vânzări</option>{sales.map(s=><option key={s.id} value={s.id}>{new Date(s.createdAt).toLocaleString('ro-MD')} · {s.total} MDL · {labels[s.paymentMethod]} · {s.id.slice(0,8)}</option>)}</select></label>
 {detail&&<><p><strong>Vânzare:</strong> {detail.sale.id} · {detail.sale.total} MDL · <strong>Rambursare: {labels[detail.sale.paymentMethod]}</strong> (metoda originală)</p>
 <div className="om-auth-table-wrap"><table><thead><tr><th>Produs</th><th>Vândut</th><th>Returnat</th><th>Disponibil pentru retur</th><th>Retur acum</th></tr></thead><tbody>{detail.items.map(i=>{const left=i.quantity-i.returnedQuantity;return <tr key={i.saleItemId}><td>{i.sku} — {i.productName} · {i.size} / {i.side}</td><td>{i.quantity}</td><td>{i.returnedQuantity}</td><td>{left}</td><td><input type="number" min="0" max={left} step="1" disabled={!left||busy} value={quantities[i.saleItemId]??'0'} onChange={e=>{requestId.current=crypto.randomUUID();setQuantities(old=>({...old,[i.saleItemId]:e.target.value}))}}/></td></tr>})}</tbody></table></div>
 <div className="om-auth-form-grid"><label>Motivul returului (obligatoriu)<input minLength={3} maxLength={500} required value={reason} onChange={e=>{requestId.current=crypto.randomUUID();setReason(e.target.value)}} placeholder="Ex.: mărimea nu corespunde"/></label><p><strong>Total rambursare: {amount.toFixed(2)} MDL</strong></p><button type="submit" disabled={!open||!valid||busy}>{busy?'Se salvează…':'Confirmă returul'}</button></div></>}</form>
 <h3>Istoric retururi</h3><div className="om-auth-table-wrap"><table><thead><tr><th>Data</th><th>Vânzare</th><th>Operator</th><th>Rambursare</th><th>Sumă</th><th>Motiv</th></tr></thead><tbody>{returns.map(r=><tr key={r.id}><td>{new Date(r.createdAt).toLocaleString('ro-MD')}</td><td><small>{r.saleId}</small></td><td>{r.operatorName}</td><td>{labels[r.refundMethod as keyof typeof labels]||r.refundMethod}</td><td>{r.amount} MDL</td><td>{r.reason}</td></tr>)}{!returns.length&&<tr><td colSpan={6}>Nu există retururi în filiala selectată.</td></tr>}</tbody></table></div>
 <p className="om-auth-note">Stocul este repus automat în filiala vânzării. Pentru bunuri deteriorate sau care nu pot fi revândute, este necesar un flux separat de carantină — nu folosiți acest modul pentru ele.</p>
 </section>;
}
