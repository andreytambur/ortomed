import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {AuthUser,Branch,BranchListResponse} from './api';
type Product={id:string;sku:string;name:string;retailPrice:string};
type Variant={id:string;productId:string;size:string;side:string;quantity:number;active:boolean};
type Catalog={products:Product[];variants:Variant[]};
type Sale={id:string;branchName:string;sellerName:string;paymentMethod:'cash'|'card'|'bank';total:string;createdAt:string;note:string;doctorName:string|null};
type DoctorChoice={id:string;name:string;specialization:string};
type Shift={id:string;branchId:string;status:'open'|'closed'};
type CartLine={variantId:string;quantity:number};
const money=(n:number)=>`${n.toFixed(2)} MDL`;
const paymentLabels={cash:'Numerar',card:'Card',bank:'Transfer bancar'};
export default function SalesPanel({user}:{user:AuthUser}){
 const requestId=useRef<string>(crypto.randomUUID());
 const admin=user.role==='admin';const [branches,setBranches]=useState<Branch[]>([]);
 const [branchId,setBranchId]=useState(admin?'central':user.branchId||'');
 const [catalog,setCatalog]=useState<Catalog|null>(null),[shifts,setShifts]=useState<Shift[]>([]),[sales,setSales]=useState<Sale[]>([]);
 const [doctors,setDoctors]=useState<DoctorChoice[]>([]),[doctorId,setDoctorId]=useState('');
 const [promoCode,setPromoCode]=useState('');
 const [partnerName,setPartnerName]=useState('');
 const [checkingPromo,setCheckingPromo]=useState(false);
 const [variantId,setVariantId]=useState(''),[quantity,setQuantity]=useState('1'),[cart,setCart]=useState<CartLine[]>([]);
 const [method,setMethod]=useState<'cash'|'card'|'bank'>('cash'),[note,setNote]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const refresh=useCallback(async()=>{
  if(!branchId)return;
  const query=`?branchId=${encodeURIComponent(branchId)}`;
  const [c,sh,sa]=await Promise.all([api<Catalog>('/api/inventory/catalog'+query),api<{shifts:Shift[]}>('/api/cash/shifts'+query),api<{sales:Sale[]}>('/api/sales'+query)]);
  setCatalog(c);setShifts(sh.shifts);setSales(sa.sales);
 },[branchId]);
 useEffect(()=>{let live=true;api<{doctors:DoctorChoice[]}>('/api/medical/choices').then(r=>{if(live)setDoctors(r.doctors)}).catch(e=>{if(live)setError(errorMessage(e))});return()=>{live=false}},[]);
 useEffect(()=>{let live=true;api<BranchListResponse>('/api/branches').then(r=>{if(live)setBranches(r.branches)}).catch(e=>{if(live)setError(errorMessage(e))});return()=>{live=false}},[]);
 useEffect(()=>{setCart([]);setVariantId('');void refresh().catch(e=>setError(errorMessage(e)))},[refresh]);
 const enriched=useMemo(()=>cart.map(item=>{const variant=catalog?.variants.find(v=>v.id===item.variantId);const product=catalog?.products.find(p=>p.id===variant?.productId);return {...item,variant,product,subtotal:Number(product?.retailPrice||0)*item.quantity}}),[cart,catalog]);
 const total=enriched.reduce((sum,line)=>sum+line.subtotal,0);
 const available=(catalog?.variants||[]).filter(v=>v.active&&v.quantity>0).map(v=>({v,product:catalog?.products.find(p=>p.id===v.productId)})).filter(x=>x.product&&Number(x.product.retailPrice)>0);
 const selected=available.find(x=>x.v.id===variantId);
 const open=shifts.some(s=>s.branchId===branchId&&s.status==='open');
 const add=(e:FormEvent)=>{e.preventDefault();const qty=Number(quantity);const already=cart.find(i=>i.variantId===variantId)?.quantity||0;
  if(!selected||!Number.isSafeInteger(qty)||qty<=0||qty+already>selected.v.quantity){setError('Cantitatea depășește stocul disponibil.');return}
  requestId.current=crypto.randomUUID();setCart(old=>old.some(i=>i.variantId===variantId)?old.map(i=>i.variantId===variantId?{...i,quantity:i.quantity+qty}:i):[...old,{variantId,quantity:qty}]);setVariantId('');setQuantity('1');setError('');};
 const submit=async()=>{if(!open||busy||!cart.length)return;setBusy(true);setError('');setNotice('');
  try{const result=await api<{id:string;total:string}>('/api/sales',{method:'POST',body:JSON.stringify({requestId:requestId.current,branchId,items:cart,paymentMethod:method,note,doctorId:doctorId||null,promoCode:promoCode||null})});setNotice(`Vânzarea a fost înregistrată: ${result.total} MDL · ${result.id}`);setCart([]);requestId.current=crypto.randomUUID();setNote('');setDoctorId('');setPromoCode('');setPartnerName('');await refresh()}
  catch(e){setError(errorMessage(e));await refresh().catch(()=>{})}finally{setBusy(false)}
 };
 return <section className="om-auth-panel"><h2>Vânzări la tejghea · PostgreSQL</h2>
 <p>Înregistrare tranzacțională: tură deschisă obligatorie, stoc din filiala atribuită și prețul retail din catalog. Acesta este un registru intern, <strong>nu un bon fiscal</strong>.</p>
 {admin?<label>Filiala<select value={branchId} onChange={e=>{requestId.current=crypto.randomUUID();setBranchId(e.target.value)}}>{branches.filter(b=>b.active).map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select></label>:<p>Filiala atribuită: <strong>{branches.find(b=>b.id===branchId)?.name||branchId}</strong></p>}
 <p><strong>Tură de casă:</strong> {open?'Deschisă':'Închisă — deschideți-o în «Casă și ture» înainte de vânzare.'}</p>
 {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <form className="om-auth-form-grid" onSubmit={add}><label>SKU / mărime / parte<select value={variantId} required onChange={e=>setVariantId(e.target.value)}><option value="">Selectați produsul</option>{available.map(({v,product})=><option value={v.id} key={v.id}>{product?.sku} — {product?.name} · {v.size} / {v.side} · {v.quantity} buc. · {product?.retailPrice} MDL</option>)}</select></label><label>Cantitate<input type="number" min="1" step="1" required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><button type="submit" disabled={!open||busy||!selected}>Adaugă în bon</button><button type="button" disabled={busy} onClick={()=>void refresh().catch(e=>setError(errorMessage(e)))}>Actualizează</button></form>
 <h3>Produse în bon</h3><div className="om-auth-table-wrap"><table><thead><tr><th>Produs</th><th>Cantitate</th><th>Preț</th><th>Subtotal</th><th></th></tr></thead><tbody>{enriched.map(line=><tr key={line.variantId}><td>{line.product?.sku} · {line.product?.name} · {line.variant?.size} / {line.variant?.side}</td><td>{line.quantity}</td><td>{money(Number(line.product?.retailPrice||0))}</td><td>{money(line.subtotal)}</td><td><button type="button" className="om-auth-light" disabled={busy} onClick={()=>{requestId.current=crypto.randomUUID();setCart(old=>old.filter(i=>i.variantId!==line.variantId))}}>Șterge</button></td></tr>)}{!cart.length&&<tr><td colSpan={5}>Nu sunt produse adăugate.</td></tr>}</tbody></table></div>
 <p><strong>Total de plată: {money(total)}</strong></p>
 <div className="om-auth-form-grid"><label>Recomandare medic (opțional)<select value={doctorId} onChange={e=>{requestId.current=crypto.randomUUID();setDoctorId(e.target.value);if(e.target.value){setPromoCode('');setPartnerName('')}}}><option value="">Fără recomandare</option>{doctors.map(d=><option key={d.id} value={d.id}>{d.name}{d.specialization?` — ${d.specialization}`:''}</option>)}</select></label><label>Cod partener blogger (opțional)<input maxLength={24} value={promoCode} disabled={!!doctorId} placeholder="Ex.: ORTOM" onChange={e=>{requestId.current=crypto.randomUUID();setPromoCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''));setPartnerName('')}}/><button type="button" className="om-auth-light" disabled={busy||checkingPromo||promoCode.length<4||!!doctorId} onClick={async()=>{setCheckingPromo(true);setError('');try{const r=await api<{valid:boolean;name:string}>(`/api/sales/partner-code?code=${encodeURIComponent(promoCode)}`);setPartnerName(r.name)}catch(e){setPartnerName('');setError(errorMessage(e))}finally{setCheckingPromo(false)}}}>Verifică codul</button>{partnerName&&<small role="status">✓ Partener: {partnerName}</small>}<small>Doar identitatea partenerului; comisionul nu este afișat vânzătorului.</small></label><label>Metoda de plată<select value={method} onChange={e=>{requestId.current=crypto.randomUUID();setMethod(e.target.value as typeof method)}}><option value="cash">Numerar</option><option value="card">Card</option><option value="bank">Transfer bancar</option></select></label><label>Notă (opțional)<input maxLength={500} value={note} onChange={e=>{requestId.current=crypto.randomUUID();setNote(e.target.value)}}/></label><button type="button" disabled={busy||!open||cart.length===0||total<=0} onClick={()=>void submit()}>{busy?'Se salvează…':'Confirmă vânzarea'}</button></div>
 <h3>Ultimele vânzări</h3><div className="om-auth-table-wrap"><table><thead><tr><th>Dată</th><th>Filială</th><th>Vânzător</th><th>Plată</th><th>Total</th><th>Medic</th><th>ID</th></tr></thead><tbody>{sales.map(s=><tr key={s.id}><td>{new Date(s.createdAt).toLocaleString('ro-MD')}</td><td>{s.branchName}</td><td>{s.sellerName}</td><td>{paymentLabels[s.paymentMethod]}</td><td>{s.total} MDL</td><td>{s.doctorName||'—'}</td><td><small>{s.id}</small></td></tr>)}</tbody></table></div>
 <p className="om-auth-note">Recomandările medicilor și codurile bloggerilor sunt alternative, nu cumulative. Codul partenerului se validează pe server. Recomandările medicilor sunt înregistrate la vânzare. Calculul componentei salariale variabile este vizibil doar administratorului și medicului asociat. Facturile și fiscalizarea se vor conecta separat. Nu folosiți acest modul drept substitut pentru echipamentul fiscal.</p>
 </section>;
}
