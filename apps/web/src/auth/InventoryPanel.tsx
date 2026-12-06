import {useCallback,useEffect,useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {AuthUser,BranchListResponse,Branch} from './api';

type Product={id:string;sku:string;name:string;category:string;purchasePrice?:string;retailPrice:string;active:boolean;hasPhoto:boolean};
type Variant={id:string;productId:string;size:string;side:'L'|'R'|'Universal';active:boolean;quantity:number};
type Catalog={branch:{id:string;name:string};products:Product[];variants:Variant[]};
type GalleryPhoto={id:string;sortOrder:number};
type Movement={id:string;sku:string;name:string;size:string;side:string;delta:number;beforeQuantity:number;afterQuantity:number;reason:string;operator:string;createdAt:string};
export default function InventoryPanel({user}:{user:AuthUser}){
 const admin=user.role==='admin';
 const [branches,setBranches]=useState<Branch[]>([]),[branchId,setBranchId]=useState(user.branchId||'central');
 const [catalog,setCatalog]=useState<Catalog|null>(null),[moves,setMoves]=useState<Movement[]>([]);
 const [product,setProduct]=useState({sku:'',name:'',category:'',purchasePrice:'0',retailPrice:'0'});
 const [editId,setEditId]=useState('');
 const [edit,setEdit]=useState({name:'',category:'',purchasePrice:'0',retailPrice:'0',active:true});
 const [variant,setVariant]=useState({productId:'',size:'Universal',side:'Universal' as Variant['side']});
 const [adjust,setAdjust]=useState({variantId:'',delta:'',reason:''});
 const [photoProductId,setPhotoProductId]=useState(''),[photoFile,setPhotoFile]=useState<File|null>(null),[photoVersion,setPhotoVersion]=useState(0);
 const [gallery,setGallery]=useState<GalleryPhoto[]>([]),[galleryFile,setGalleryFile]=useState<File|null>(null),[galleryVersion,setGalleryVersion]=useState(0);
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
 const startEdit=(id:string)=>{
  setEditId(id);setError('');setNotice('');
  const p=catalog?.products.find(p=>p.id===id);
  setEdit(p?{name:p.name,category:p.category||'',purchasePrice:String(p.purchasePrice??'0'),retailPrice:String(p.retailPrice),active:p.active}:{name:'',category:'',purchasePrice:'0',retailPrice:'0',active:true});
 };
 const categories=useMemo(()=>[...new Set((catalog?.products||[]).map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ro')),[catalog]);
 const saveEdit=(e:FormEvent)=>{e.preventDefault();if(!editId)return;
  void action(async()=>{await api(`/api/inventory/products/${encodeURIComponent(editId)}`,{method:'PATCH',body:JSON.stringify(edit)})},'Produsul a fost actualizat. Catalogul public și Telegram vor folosi noile date.');
 };
 const createVariant=(e:FormEvent)=>{e.preventDefault();void action(async()=>{await api(`/api/inventory/products/${encodeURIComponent(variant.productId)}/variants`,{method:'POST',body:JSON.stringify({size:variant.size,side:variant.side})});setVariant(x=>({...x,size:'Universal',side:'Universal'}))},'Varianta a fost creată.')};
 const createAdjustment=(e:FormEvent)=>{e.preventDefault();const delta=Number(adjust.delta);if(!Number.isSafeInteger(delta)||delta===0){setError('Introduceți o cantitate întreagă diferită de zero.');return}void action(async()=>{await api('/api/inventory/adjustments',{method:'POST',body:JSON.stringify({branchId,variantId:adjust.variantId,delta,reason:adjust.reason})});setAdjust({variantId:'',delta:'',reason:''})},'Stocul a fost actualizat și operațiunea a fost înregistrată în jurnal.')};
 const uploadPhoto=async(e:FormEvent)=>{
  e.preventDefault();
  if(!photoProductId||!photoFile)return;
  if(!['image/jpeg','image/png','image/webp'].includes(photoFile.type)||photoFile.size>2*1024*1024||photoFile.size===0){
   setError('Fotografia trebuie să fie JPG, PNG sau WebP, maximum 2 MB.');return;
  }
  setBusy(true);setError('');setNotice('');
  try{
   const base=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');
   const response=await fetch(`${base}/api/inventory/products/${encodeURIComponent(photoProductId)}/photo`,{
    method:'PUT',credentials:'include',headers:{'Content-Type':photoFile.type},body:photoFile
   });
   if(!response.ok){const result=await response.json().catch(()=>({error:'UPLOAD_FAILED'}));throw new Error(result.error||'UPLOAD_FAILED')}
   setPhotoFile(null);setPhotoVersion(x=>x+1);setNotice('Fotografia a fost salvată în PostgreSQL.');await reload();
  }catch(err){setError(err instanceof Error?err.message:String(err))}finally{setBusy(false)}
 };
 const removePhoto=async()=>{
  if(!photoProductId)return;
  if(!window.confirm('Eliminați fotografia acestui produs?'))return;
  void action(async()=>{
   await api(`/api/inventory/products/${encodeURIComponent(photoProductId)}/photo/remove`,{method:'POST',body:'{}'});
   setPhotoVersion(x=>x+1);
  },'Fotografia a fost eliminată.');
 };
 const photoBase=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');
 const reloadGallery=useCallback(async(id:string)=>{
  if(!id){setGallery([]);return}
  try{const r=await api<{photos:GalleryPhoto[]}>(`/api/inventory/products/${encodeURIComponent(id)}/gallery`);setGallery(r.photos)}
  catch(err){setGallery([]);setError(errorMessage(err))}
 },[]);
 useEffect(()=>{void reloadGallery(photoProductId)},[photoProductId,reloadGallery]);
 const uploadGallery=async(e:FormEvent)=>{
  e.preventDefault();if(!photoProductId||!galleryFile)return;
  if(!['image/jpeg','image/png','image/webp'].includes(galleryFile.type)||!galleryFile.size||galleryFile.size>2*1024*1024){setError('Imagine invalidă: JPG/PNG/WebP, max. 2 MB.');return}
  setBusy(true);setError('');setNotice('');
  try{
   const response=await fetch(`${photoBase}/api/inventory/products/${encodeURIComponent(photoProductId)}/gallery`,{
    method:'PUT',credentials:'include',headers:{'Content-Type':galleryFile.type},body:galleryFile
   });
   if(!response.ok){const j=await response.json().catch(()=>({error:'UPLOAD_FAILED'}));throw new Error(j.error||'UPLOAD_FAILED')}
   setGalleryFile(null);setGalleryVersion(v=>v+1);await reloadGallery(photoProductId);
   setNotice('Fotografia suplimentară a fost adăugată.');
  }catch(err){setError(err instanceof Error?err.message:String(err))}finally{setBusy(false)}
 };
 const removeGallery=async(id:string)=>{
  if(!window.confirm('Ștergeți această fotografie suplimentară?'))return;
  void action(async()=>{await api(`/api/inventory/products/${photoProductId}/gallery/${id}/remove`,{method:'POST',body:'{}'});await reloadGallery(photoProductId);setGalleryVersion(v=>v+1)},'Fotografia a fost eliminată.');
 };
 const moveGallery=async(index:number,delta:number)=>{
  const reordered=gallery.map(g=>g.id),target=index+delta;
  if(target<0||target>=reordered.length)return;
  [reordered[index],reordered[target]]=[reordered[target],reordered[index]];
  void action(async()=>{await api(`/api/inventory/products/${photoProductId}/gallery/order`,{method:'POST',body:JSON.stringify({ids:reordered})});await reloadGallery(photoProductId)},'Ordinea fotografiilor a fost salvată.');
 };
 const filtered=useMemo(()=>catalog?.products.filter(p=>(p.sku+' '+p.name).toLowerCase().includes(filter.toLowerCase()))||[],[catalog,filter]);
 return <section className="om-auth-panel"><h2>Catalog și stocuri · PostgreSQL</h2><p>Produse, mărimi, partea L/R/Universal și cantități separate pe fiecare filială. Datele DEMO nu sunt importate automat. Doar administratorul poate modifica stocul în această etapă.</p>
 <div className="om-auth-form-grid"><label>Filială<select value={branchId} disabled={!admin} onChange={e=>setBranchId(e.target.value)}>{admin?branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>):<option value={branchId}>{catalog?.branch?.name||branchId}</option>}</select></label><label>Căutare SKU sau denumire<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="SKU / produs"/></label><button type="button" onClick={()=>void reload()} disabled={busy}>Actualizează datele</button></div>
 {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {admin&&<>
 <h3>Produs nou</h3><form className="om-auth-form-grid" onSubmit={createProduct}><label>SKU<input required maxLength={64} value={product.sku} onChange={e=>setProduct({...product,sku:e.target.value})}/></label><label>Denumire<input required minLength={2} maxLength={240} value={product.name} onChange={e=>setProduct({...product,name:e.target.value})}/></label><label>Categorie<input maxLength={100} value={product.category} onChange={e=>setProduct({...product,category:e.target.value})}/></label><label>Preț achiziție (MDL)<input required value={product.purchasePrice} onChange={e=>setProduct({...product,purchasePrice:e.target.value})}/></label><label>Preț retail (MDL)<input required value={product.retailPrice} onChange={e=>setProduct({...product,retailPrice:e.target.value})}/></label><button type="submit" disabled={busy}>Adaugă produs</button></form>
 <h3>Gestionează produse existente</h3>
 <p>Corectați denumirea, categoria, prețurile și vizibilitatea produsului. SKU rămâne neschimbat pentru integritatea comenzilor și a vânzărilor. Dezactivarea ascunde produsul din catalogul public, fără a șterge istoricul.</p>
 <div className="om-auth-form-grid"><label>Produs de editat (SKU)<select value={editId} onChange={e=>startEdit(e.target.value)}>
 <option value="">Selectați un produs</option>{catalog?.products.map(p=><option value={p.id} key={p.id}>{p.sku} — {p.name}{p.active?'':' · INACTIV'}</option>)}
 </select></label></div>
 {editId&&<form className="om-auth-form-grid" onSubmit={saveEdit}>
 <label>Denumire<input required minLength={2} maxLength={240} value={edit.name} onChange={e=>setEdit(x=>({...x,name:e.target.value}))}/></label>
 <label>Categorie<input list="om-existing-categories" maxLength={100} value={edit.category} onChange={e=>setEdit(x=>({...x,category:e.target.value}))}/><datalist id="om-existing-categories">{categories.map(c=><option value={c} key={c}/>)}</datalist></label>
 <label>Preț achiziție (MDL)<input required type="number" min="0" max="999999999999" step="0.01" value={edit.purchasePrice} onChange={e=>setEdit(x=>({...x,purchasePrice:e.target.value}))}/></label>
 <label>Preț retail (MDL)<input required type="number" min="0" max="999999999999" step="0.01" value={edit.retailPrice} onChange={e=>setEdit(x=>({...x,retailPrice:e.target.value}))}/></label>
 <label>Vizibilitate<select value={edit.active?'active':'inactive'} onChange={e=>setEdit(x=>({...x,active:e.target.value==='active'}))}><option value="active">Activ · vizibil pe site și în Telegram</option><option value="inactive">Inactiv · ascuns din catalogul public</option></select></label>
 <button type="submit" disabled={busy||!edit.name.trim()}>Salvează modificările</button>
 </form>}
 <h3>Fotografie produs · PostgreSQL / Telegram</h3>
 <form className="om-auth-form-grid" onSubmit={uploadPhoto}>
 <label>Produs (SKU)<select required value={photoProductId} onChange={e=>{setPhotoProductId(e.target.value);setPhotoFile(null);setGalleryFile(null)}}>
 <option value="">Selectați produsul</option>{catalog?.products.map(p=><option value={p.id} key={p.id}>{p.sku} — {p.name}{p.hasPhoto?' · 📷':''}</option>)}
 </select></label>
 <label>Fotografie JPG / PNG / WebP (max. 2 MB)<input key={photoProductId+photoVersion} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPhotoFile(e.target.files?.[0]||null)}/></label>
 <button disabled={busy||!photoProductId||!photoFile} type="submit">Salvează fotografia</button>
 <button disabled={busy||!photoProductId||!catalog?.products.find(p=>p.id===photoProductId)?.hasPhoto} type="button" onClick={()=>void removePhoto()}>Șterge fotografia</button>
 </form>
 {photoProductId&&catalog?.products.find(p=>p.id===photoProductId)?.hasPhoto&&<div style={{margin:'12px 0'}}>
 <img key={photoVersion} src={`${(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'')}/api/inventory/products/${photoProductId}/photo?v=${photoVersion}`} alt="Fotografie produs" style={{maxWidth:200,maxHeight:180,objectFit:'contain'}} />
 </div>}
 <p>Fotografia se salvează în PostgreSQL, separat de catalogul DEMO din browser. Va apărea și în bot pentru acest SKU.</p>
 {photoProductId&&<section style={{margin:'18px 0',padding:'14px',border:'1px solid #cbddeb',borderRadius:12}}>
 <h3>Galerie foto suplimentară · maximum 5 imagini</h3>
 <p>Imaginea principală de mai sus rămâne neschimbată și este folosită în Telegram. Imaginile de mai jos apar în galeria paginii produsului.</p>
 <form className="om-auth-form-grid" onSubmit={uploadGallery}>
 <label>Fotografie suplimentară<input type="file" key={photoProductId+galleryVersion} accept="image/jpeg,image/png,image/webp" onChange={e=>setGalleryFile(e.target.files?.[0]||null)}/></label>
 <button type="submit" disabled={busy||gallery.length>=5||!galleryFile}>Adaugă fotografie ({gallery.length}/5)</button>
 </form>
 <div style={{display:'flex',flexWrap:'wrap',gap:12,marginTop:12}}>
 {gallery.map((g,i)=><div key={g.id} style={{width:152,border:'1px solid #d4e4ee',padding:8,borderRadius:10}}>
 <img alt={`Fotografie ${i+2}`} src={`${photoBase}/api/inventory/gallery/${g.id}/image?v=${galleryVersion}`} style={{width:'100%',height:116,objectFit:'contain'}}/>
 <div style={{display:'flex',gap:5,marginTop:8}}>
 <button type="button" disabled={busy||i===0} title="Mută la stânga" onClick={()=>void moveGallery(i,-1)}>◀</button>
 <button type="button" disabled={busy||i===gallery.length-1} title="Mută la dreapta" onClick={()=>void moveGallery(i,1)}>▶</button>
 <button type="button" disabled={busy} onClick={()=>void removeGallery(g.id)}>Șterge</button>
 </div></div>)}
 {gallery.length===0&&<p>Nu există încă fotografii suplimentare.</p>}
 </div></section>}
 <h3>Variantă nouă</h3><form className="om-auth-form-grid" onSubmit={createVariant}><label>Produs<select required value={variant.productId} onChange={e=>setVariant({...variant,productId:e.target.value})}><option value="">Selectați produsul</option>{catalog?.products.map(p=><option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}</select></label><label>Mărime<input required maxLength={60} value={variant.size} onChange={e=>setVariant({...variant,size:e.target.value})}/></label><label>Parte<select value={variant.side} onChange={e=>setVariant({...variant,side:e.target.value as Variant['side']})}><option value="Universal">Universal</option><option value="L">L</option><option value="R">R</option></select></label><button type="submit" disabled={busy||!variant.productId}>Adaugă varianta</button></form>
 <h3>Corecție stoc · {catalog?.branch.name||branchId}</h3><form className="om-auth-form-grid" onSubmit={createAdjustment}><label>Variantă<select required value={adjust.variantId} onChange={e=>setAdjust({...adjust,variantId:e.target.value})}><option value="">Selectați SKU / mărime / parte</option>{catalog?.variants.filter(v=>v.active).map(v=>{const p=catalog.products.find(p=>p.id===v.productId);return <option key={v.id} value={v.id}>{p?.sku||'SKU'} · {v.size} · {v.side} · {v.quantity} buc.</option>})}</select></label><label>Modificare cantitate (+ / -)<input required type="number" step="1" value={adjust.delta} onChange={e=>setAdjust({...adjust,delta:e.target.value})} placeholder="Ex.: 10 sau -2"/></label><label>Motivul operațiunii<input required minLength={3} maxLength={500} value={adjust.reason} onChange={e=>setAdjust({...adjust,reason:e.target.value})} placeholder="Inventariere, recepție verificată etc."/></label><button type="submit" disabled={busy||!adjust.variantId}>Salvează corecția</button></form>
 </>}
 <h3>Stoc disponibil · {catalog?.branch.name||branchId}</h3><div className="om-auth-table-wrap"><table><thead><tr><th>SKU</th><th>Produs</th><th>Mărime</th><th>Parte</th><th>Disponibil</th><th>Retail MDL</th></tr></thead><tbody>{filtered.flatMap(p=>(catalog?.variants||[]).filter(v=>v.productId===p.id&&v.active).map(v=><tr key={v.id}><td><strong>{p.sku}</strong></td><td>{p.name}</td><td>{v.size}</td><td>{v.side}</td><td>{v.quantity}</td><td>{p.retailPrice}</td></tr>))}{filtered.length===0&&<tr><td colSpan={6}>Nu există produse în catalogul serverului.</td></tr>}</tbody></table></div>
 <h3>Jurnalul ultimelor corecții</h3><div className="om-auth-table-wrap"><table><thead><tr><th>Data</th><th>Produs</th><th>Schimbare</th><th>Stoc</th><th>Motiv</th><th>Operator</th></tr></thead><tbody>{moves.map(m=><tr key={m.id}><td>{new Date(m.createdAt).toLocaleString('ro-RO')}</td><td>{m.sku} · {m.size} · {m.side}</td><td>{m.delta>0?'+':''}{m.delta}</td><td>{m.beforeQuantity} → {m.afterQuantity}</td><td>{m.reason}</td><td>{m.operator}</td></tr>)}</tbody></table></div>
 </section>;
}
