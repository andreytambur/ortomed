import {useCallback,useEffect,useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {AuthUser,BranchListResponse,Branch} from './api';

type Product={id:string;sku:string;name:string};
type Variant={id:string;productId:string;size:string;side:string;quantity:number;active:boolean};
type Catalog={branch:{id:string;name:string};products:Product[];variants:Variant[]};
type Transfer={id:string;sourceBranchId:string;sourceName:string;destinationBranchId:string;destinationName:string;variantId:string;quantity:number;status:'in_transit'|'received'|'cancelled';note:string;sku:string;productName:string;size:string;side:string;createdByName:string;receivedByName:string|null;dispatchedAt:string;receivedAt:string|null};
const statusLabel={in_transit:'În tranzit',received:'Recepționat',cancelled:'Anulat'};
export default function TransfersPanel({user}:{user:AuthUser}){
 const isAdmin=user.role==='admin';
 const [branches,setBranches]=useState<Branch[]>([]);
 const [source,setSource]=useState('central'),[destination,setDestination]=useState('');
 const [variantId,setVariantId]=useState(''),[qty,setQty]=useState('1'),[note,setNote]=useState('');
 const [catalog,setCatalog]=useState<Catalog|null>(null),[transfers,setTransfers]=useState<Transfer[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [filter,setFilter]=useState<'all'|'in_transit'|'received'|'cancelled'>('all');
 const loadTransfers=useCallback(async()=>{
  const result=await api<{transfers:Transfer[]}>('/api/transfers');setTransfers(result.transfers);
 },[]);
 useEffect(()=>{let active=true;Promise.all([api<BranchListResponse>('/api/branches'),loadTransfers()]).then(([b])=>{if(active)setBranches(b.branches)}).catch(e=>{if(active)setError(errorMessage(e))});return()=>{active=false}},[loadTransfers]);
 useEffect(()=>{if(!isAdmin)return;let active=true;api<Catalog>(`/api/inventory/catalog?branchId=${encodeURIComponent(source)}`).then(r=>{if(active){setCatalog(r);setVariantId('')}}).catch(e=>{if(active)setError(errorMessage(e))});return()=>{active=false}},[source,isAdmin]);
 const stock=(catalog?.variants||[]).filter(v=>v.active&&v.quantity>0);
 const available=stock.find(v=>v.id===variantId)?.quantity||0;
 const productLabel=(v:Variant)=>{const p=catalog?.products.find(p=>p.id===v.productId);return `${p?.sku||'SKU'} — ${p?.name||''} / ${v.size} / ${v.side} (${v.quantity} buc.)`};
 const refresh=async()=>{await loadTransfers();if(isAdmin){const c=await api<Catalog>(`/api/inventory/catalog?branchId=${encodeURIComponent(source)}`);setCatalog(c)}};
 const action=async(fn:()=>Promise<unknown>,msg:string)=>{setBusy(true);setError('');setNotice('');try{await fn();await refresh();setNotice(msg)}catch(e){setError(errorMessage(e))}finally{setBusy(false)}};
 const dispatch=(e:FormEvent)=>{e.preventDefault();const quantity=Number(qty);if(!Number.isSafeInteger(quantity)||quantity<=0||quantity>available){setError('Cantitatea depășește stocul disponibil.');return}if(source===destination){setError('Selectați altă filială de destinație.');return}
  void action(async()=>{await api('/api/transfers',{method:'POST',body:JSON.stringify({sourceBranchId:source,destinationBranchId:destination,variantId,quantity,note})});setNote('');setQty('1')},'Transfer expediat. Marfa este în tranzit până la recepția filialei.');
 };
 const visible=useMemo(()=>transfers.filter(t=>filter==='all'||t.status===filter),[transfers,filter]);
 return <section className="om-auth-panel"><h2>Transferuri între filiale · PostgreSQL</h2><p>Expedierea scade imediat stocul sursei și marchează cantitatea <strong>În tranzit</strong>. Numai recepția confirmată crește stocul destinației. Acest modul nu folosește stocul DEMO.</p>
 {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {isAdmin&&<><h3>Expediere nouă</h3><form className="om-auth-form-grid" onSubmit={dispatch}>
 <label>De la filială<select value={source} onChange={e=>setSource(e.target.value)}>{branches.filter(b=>b.active).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
 <label>Către filială<select required value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Selectați filiala</option>{branches.filter(b=>b.active&&b.id!==source).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
 <label>Produs / mărime / parte<select required value={variantId} onChange={e=>setVariantId(e.target.value)}><option value="">Selectați varianta</option>{stock.map(v=><option key={v.id} value={v.id}>{productLabel(v)}</option>)}</select></label>
 <label>Cantitate<input required type="number" min="1" max={available||undefined} step="1" value={qty} onChange={e=>setQty(e.target.value)}/></label>
 <label>Notă (opțional)<input maxLength={500} value={note} onChange={e=>setNote(e.target.value)} placeholder="Ex.: livrare către filială"/></label>
 <button type="submit" disabled={busy||!destination||!variantId||!available}>Expediază · În tranzit</button></form><p>Stoc disponibil la sursă pentru varianta aleasă: <strong>{available} buc.</strong></p></>}
 <div className="om-auth-form-grid"><label>Stare transfer<select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">Toate</option><option value="in_transit">În tranzit</option><option value="received">Recepționate</option><option value="cancelled">Anulate</option></select></label><button type="button" disabled={busy} onClick={()=>void action(async()=>{await refresh()},'Lista a fost actualizată.')}>Actualizează</button></div>
 <h3>Istoric și recepții</h3><div className="om-auth-table-wrap"><table><thead><tr><th>Data</th><th>De la → către</th><th>SKU / variantă</th><th>Cantitate</th><th>Stare</th><th>Operator</th><th>Acțiuni</th></tr></thead><tbody>{visible.map(t=><tr key={t.id}><td>{new Date(t.dispatchedAt).toLocaleString('ro-RO')}</td><td>{t.sourceName} → {t.destinationName}{t.note&&<small style={{display:'block'}}>{t.note}</small>}</td><td>{t.sku} · {t.size} · {t.side}</td><td>{t.quantity}</td><td>{statusLabel[t.status]}{t.receivedAt&&<small style={{display:'block'}}>Recepție: {new Date(t.receivedAt).toLocaleString('ro-RO')}</small>}</td><td>{t.createdByName}{t.receivedByName&&<small style={{display:'block'}}>Primit: {t.receivedByName}</small>}</td><td>{t.status==='in_transit'&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{(isAdmin||(user.role==='branch'&&user.branchId===t.destinationBranchId))&&<button type="button" disabled={busy} onClick={()=>void action(()=>api(`/api/transfers/${t.id}/receive`,{method:'POST'}),'Recepția a fost confirmată.')}>Confirmă recepția</button>}{isAdmin&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('Anulați transferul și restabiliți stocul sursei?'))void action(()=>api(`/api/transfers/${t.id}/cancel`,{method:'POST'}),'Transferul a fost anulat.') }}>Anulează</button>}</div>}</td></tr>)}{visible.length===0&&<tr><td colSpan={7}>Nu sunt transferuri pentru filtrul selectat.</td></tr>}</tbody></table></div>
 </section>
}
