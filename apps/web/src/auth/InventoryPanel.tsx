import {useCallback,useEffect,useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {AuthUser,BranchListResponse,Branch} from './api';

type Product={id:string;sku:string;name:string;category:string;purchasePrice?:string;retailPrice:string;active:boolean};
type Variant={id:string;productId:string;size:string;side:'L'|'R'|'Universal';active:boolean;quantity:number};
type Catalog={branch:{id:string;name:string};products:Product[];variants:Variant[]};
type Movement={id:string;sku:string;name:string;size:string;side:string;delta:number;beforeQuantity:number;afterQuantity:number;reason:string;operator:string;createdAt:string};
export default function InventoryPanel({user}:{user:AuthUser}){
 const admin=user.role==='admin';
 const [branches,setBranches]=useState<Branch[]>([]),[branchId,setBranchId]=useState(user.branchId||'central');
 const [catalog,setCatalog]=useState<Catalog|null>(null),[moves,setMoves]=useState<Movement[]>([]);
 const [product,setProduct]=useState({sku:'',name:'',category:'',purchasePrice:'0',retailPrice:'0'});
 const [variant,setVariant]=useState({productId:'',size:'Universal',side:'Universal' as Variant['side']});
 const [adjust,setAdjust]=useState({variantId:'',delta:'',reason:''});
 const [filter,setFilter]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const reload=useCallback(async()=>{
  try{const [c,m]=await Promise.all([
   api<Catalog>(`/api/inventory/catalog?branchId=${encodeURIComponent(branchId)}`),
   api<{adjustments:Movement[]}>(`/api/inventory/adjustments?branchId=${encodeURIComponent(branchId)}`)
  ]);setCatalog(c);setMoves(m.adjustments);setError('')}
  catch(err){setError(errorMessage(err))}
 },[branchId]);
 useEffect(()=>{if(admin)api<BranchListResponse>('/api/branches').then(r=>setBranches(r.branches)).catch(err=>setError(errorMessage(err)))},[admin]);
 useEffect(()=>{void reload()},[reload]);
 const action=async(fn:()=>Promise<unknown>,success:string)=>{setBusy(true);setError('');setNotice('');try{await fn();setNotice(success);await reload()}catch(err){setError(errorMessage(err))}finally{setBusy(false)}};
 const createProduct=(e:FormEvent)=>{e.preventDefault();void action(async()=>{await api('/api/inventory/products',{method:'POST',body:JSON.stringify(product)});setProduct({sku:'',name:'',category:'',purchasePrice:'0',retailPrice:'0'})},'Produsul a fost înregistrat. Adăugați variantele de mărime și parte.')};
 const createVariant=(e:FormEvent)=>{e.preventDefault();void action(async()=>{await api(`/api/inventory/products/${encodeURIComponent(variant.productId)}/variants`,{method:'POST',body:JSON.stringify({size:variant.size,side:variant.side})});setVariant(x=>({...x,size:'Universal',side:'Universal'}))},'Varianta a fost creată.')};
 const createAdjustment=(e:FormEvent)=>{e.preventDefault();const delta=Number(adjust.delta);if(!Number.isSafeInteger(delta)||delta===0){setError('Introduceți o cantitate întreagă diferită de zero.');return}void action(async()=>{await api('/api/inventory/adjustments',{method:'POST',body:JSON.stringify({branchId,variantId:adjust.variantId,delta,reason:adjust.reason})});setAdjust({variantId:'',delta:'',reason:''})},'Stocul a fost actualizat și operațiunea a fost înregistrată în jurnal.')};
 const filtered=useMemo(()=>catalog?.products.filter(p=>(p.sku+' '+p.name).toLowerCase().includes(filter.toLowerCase()))||[],[catalog,filter]);
 return <section className="om-auth-panel"><h2>Catalog și stocuri · PostgreSQL</h2><p>Produse, mărimi, partea L/R/Universal și cantități separate pe fiecare filială. Datele DEMO nu sunt importate automat. Doar administratorul poate modifica stocul în această etapă.</p>
 <div className="om-auth-form-grid"><label>Filială<select value={branchId} disabled={!admin} onChange={e=>setBranchId(e.target.value)}>{admin?branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>):<option value={branchId}>{catalog?.branch?.name||branchId}</option>}</select></label><label>Căutare SKU sau denumire<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="SKU / produs"/></label><button type="button" onClick={()=>void reload()} disabled={busy}>Actualizează datele</button></div>
 {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {admin&&<>
 <h3>Produs nou</h3><form className="om-auth-form-grid" onSubmit={createProduct}><label>SKU<input required maxLength={64} value={product.sku} onChange={e=>setProduct({...product,sku:e.target.value})}/></label><label>Denumire<input required minLength={2} maxLength={240} value={product.name} onChange={e=>setProduct({...product,name:e.target.value})}/></label><label>Categorie<input maxLength={100} value={product.category} onChange={e=>setProduct({...product,category:e.target.value})}/></label><label>Preț achiziție (MDL)<input required value={product.purchasePrice} onChange={e=>setProduct({...product,purchasePrice:e.target.value})}/></label><label>Preț retail (MDL)<input required value={product.retailPrice} onChange={e=>setProduct({...product,retailPrice:e.target.value})}/></label><button type="submit" disabled={busy}>Adaugă produs</button></form>
 <h3>Variantă nouă</h3><form className="om-auth-form-grid" onSubmit={createVariant}><label>Produs<select required value={variant.productId} onChange={e=>setVariant({...variant,productId:e.target.value})}><option value="">Selectați produsul</option>{catalog?.products.map(p=><option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}</select></label><label>Mărime<input required maxLength={60} value={variant.size} onChange={e=>setVariant({...variant,size:e.target.value})}/></label><label>Parte<select value={variant.side} onChange={e=>setVariant({...variant,side:e.target.value as Variant['side']})}><option value="Universal">Universal</option><option value="L">L</option><option value="R">R</option></select></label><button type="submit" disabled={busy||!variant.productId}>Adaugă varianta</button></form>
 <h3>Corecție stoc · {catalog?.branch.name||branchId}</h3><form className="om-auth-form-grid" onSubmit={createAdjustment}><label>Variantă<select required value={adjust.variantId} onChange={e=>setAdjust({...adjust,variantId:e.target.value})}><option value="">Selectați SKU / mărime / parte</option>{catalog?.variants.filter(v=>v.active).map(v=>{const p=catalog.products.find(p=>p.id===v.productId);return <option key={v.id} value={v.id}>{p?.sku||'SKU'} · {v.size} · {v.side} · {v.quantity} buc.</option>})}</select></label><label>Modificare cantitate (+ / -)<input required type="number" step="1" value={adjust.delta} onChange={e=>setAdjust({...adjust,delta:e.target.value})} placeholder="Ex.: 10 sau -2"/></label><label>Motivul operațiunii<input required minLength={3} maxLength={500} value={adjust.reason} onChange={e=>setAdjust({...adjust,reason:e.target.value})} placeholder="Inventariere, recepție verificată etc."/></label><button type="submit" disabled={busy||!adjust.variantId}>Salvează corecția</button></form>
 </>}
 <h3>Stoc disponibil · {catalog?.branch.name||branchId}</h3><div className="om-auth-table-wrap"><table><thead><tr><th>SKU</th><th>Produs</th><th>Mărime</th><th>Parte</th><th>Disponibil</th><th>Retail MDL</th></tr></thead><tbody>{filtered.flatMap(p=>(catalog?.variants||[]).filter(v=>v.productId===p.id&&v.active).map(v=><tr key={v.id}><td><strong>{p.sku}</strong></td><td>{p.name}</td><td>{v.size}</td><td>{v.side}</td><td>{v.quantity}</td><td>{p.retailPrice}</td></tr>))}{filtered.length===0&&<tr><td colSpan={6}>Nu există produse în catalogul serverului.</td></tr>}</tbody></table></div>
 <h3>Jurnalul ultimelor corecții</h3><div className="om-auth-table-wrap"><table><thead><tr><th>Data</th><th>Produs</th><th>Schimbare</th><th>Stoc</th><th>Motiv</th><th>Operator</th></tr></thead><tbody>{moves.map(m=><tr key={m.id}><td>{new Date(m.createdAt).toLocaleString('ro-RO')}</td><td>{m.sku} · {m.size} · {m.side}</td><td>{m.delta>0?'+':''}{m.delta}</td><td>{m.beforeQuantity} → {m.afterQuantity}</td><td>{m.reason}</td><td>{m.operator}</td></tr>)}</tbody></table></div>
 </section>;
}
