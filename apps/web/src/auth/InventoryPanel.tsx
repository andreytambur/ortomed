import {useCallback,useEffect,useMemo,useState} from 'react';
import type {FormEvent} from 'react';
import {api,errorMessage} from './api';
import type {AuthUser,BranchListResponse,Branch} from './api';

type Product={id:string;sku:string;name:string;category:string;purchasePrice?:string;retailPrice:string;active:boolean;hasPhoto:boolean};
type Variant={id:string;productId:string;size:string;side:'L'|'R'|'Universal';active:boolean;quantity:number};
type Catalog={branch:{id:string;name:string};products:Product[];variants:Variant[]};
type GalleryPhoto={id:string;sortOrder:number};
type Movement={id:string;sku:string;name:string;size:string;side:string;delta:number;beforeQuantity:number;afterQuantity:number;reason:string;operator:string;createdAt:string};
const emptyProduct=()=>({sku:'',name:'',category:'',purchasePrice:'0',retailPrice:'0'});
const emptyEdit=()=>({sku:'',name:'',category:'',purchasePrice:'0',retailPrice:'0',active:true});
const categoryKey=(value:string)=>value.trim().replace(/\s+/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('ro');
const pickerStyle={border:'1px solid #d0e2ed',borderRadius:12,padding:18,margin:'16px 0',background:'#f6fafc'} as const;

function CategoryPicker({label,value,onChange,categories,disabled=false}:{label:string;value:string;onChange:(value:string)=>void;categories:string[];disabled?:boolean}){
 const exact=categories.find(c=>categoryKey(c)===categoryKey(value));
 const custom=Boolean(value.trim()&&!exact);
 const [adding,setAdding]=useState(false);
 const newMode=adding||custom;
 return <label>{label}
  <select disabled={disabled} value={newMode?'__new__':exact||''} onChange={e=>{
   if(e.target.value==='__new__'){setAdding(true);onChange('');return}
   setAdding(false);onChange(e.target.value);
  }}>
   <option value="">Selectați categoria</option>
   {categories.map(c=><option key={c} value={c}>{c}</option>)}
   <option value="__new__">+ Categorie nouă…</option>
  </select>
  {newMode&&<input disabled={disabled} required maxLength={100} style={{marginTop:7}} value={value} onChange={e=>onChange(e.target.value)} placeholder="Denumirea noii categorii" />}
  {newMode&&<small style={{display:'block',marginTop:4}}>O categorie nouă va fi folosită doar după salvarea produsului.</small>}
 </label>;
}

type PagerProps={page:number;pageSize:number;total:number;sizes:number[];onPage:(page:number)=>void;onSize:(size:number)=>void};
const pagerWrapStyle={display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',margin:'12px 0 22px',padding:'12px 14px',border:'1px solid #dbe8f0',borderRadius:12,background:'#f7fafc'} as const;
const compactButtonStyle={border:'1px solid #c4d8e6',borderRadius:8,padding:'8px 12px',background:'#fff',color:'#143a55',cursor:'pointer'} as const;
function InventoryPager({page,pageSize,total,sizes,onPage,onSize}:PagerProps){
 const pages=Math.max(1,Math.ceil(total/pageSize));
 const active=Math.min(page,pages);
 const from=total===0?0:(active-1)*pageSize+1;
 const to=Math.min(active*pageSize,total);
 const first=Math.max(1,Math.min(active-2,pages-4));
 const visible=Array.from({length:Math.min(5,pages-first+1)},(_,i)=>first+i);
 return <nav aria-label="Paginare tabel" style={pagerWrapStyle}>
  <span style={{color:'#456176',fontSize:13}}>Afișare <strong>{from}–{to}</strong> din <strong>{total}</strong></span>
  <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
   <label style={{display:'inline-flex',alignItems:'center',gap:7,fontSize:13}}>Rânduri / pagină
    <select aria-label="Rânduri pe pagină" value={pageSize} onChange={e=>onSize(Number(e.target.value))} style={{border:'1px solid #c4d8e6',borderRadius:8,padding:'7px 9px',background:'#fff',width:'auto'}}>
     {sizes.map(size=><option key={size} value={size}>{size}</option>)}
    </select>
   </label>
   <button type="button" style={compactButtonStyle} disabled={active===1} onClick={()=>onPage(active-1)}>Înapoi</button>
   {first>1&&<span aria-hidden="true">…</span>}
   {visible.map(n=><button type="button" key={n} aria-current={n===active?'page':undefined} onClick={()=>onPage(n)} style={{...compactButtonStyle,minWidth:35,background:n===active?'#086eaa':'#fff',color:n===active?'#fff':'#143a55',borderColor:n===active?'#086eaa':'#c4d8e6'}}>{n}</button>)}
   {visible[visible.length-1]<pages&&<span aria-hidden="true">…</span>}
   <button type="button" style={compactButtonStyle} disabled={active===pages} onClick={()=>onPage(active+1)}>Înainte</button>
  </div>
 </nav>;
}
const tableHeaderStyle={position:'sticky',top:0,background:'#f7fafc',zIndex:1} as const;
export default function InventoryPanel({user}:{user:AuthUser}){
 const admin=user.role==='admin';
 const [branches,setBranches]=useState<Branch[]>([]),[branchId,setBranchId]=useState(user.branchId||'central');
 const [catalog,setCatalog]=useState<Catalog|null>(null),[moves,setMoves]=useState<Movement[]>([]);
 const [product,setProduct]=useState(emptyProduct);
 const [categoryCycle,setCategoryCycle]=useState(0);
 const [currentId,setCurrentId]=useState(''),[searchProduct,setSearchProduct]=useState(''),[searchOpen,setSearchOpen]=useState(false);
 const [edit,setEdit]=useState(emptyEdit);
 const [variant,setVariant]=useState({size:'Universal',side:'Universal' as Variant['side']});
 const [adjust,setAdjust]=useState({variantId:'',delta:'',reason:''});
 const [photoFile,setPhotoFile]=useState<File|null>(null),[photoVersion,setPhotoVersion]=useState(0);
 const [gallery,setGallery]=useState<GalleryPhoto[]>([]),[galleryFile,setGalleryFile]=useState<File|null>(null),[galleryVersion,setGalleryVersion]=useState(0);
 const [filter,setFilter]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [stockPage,setStockPage]=useState(1),[stockPageSize,setStockPageSize]=useState(20);
 const [stockSort,setStockSort]=useState<'sku'|'name'|'quantity'|'price'>('sku');
 const [stockSortDirection,setStockSortDirection]=useState<'asc'|'desc'>('asc');
 const [logPage,setLogPage]=useState(1),[logPageSize,setLogPageSize]=useState(15);
 const [logSearch,setLogSearch]=useState(''),[logOperator,setLogOperator]=useState('');
 const [logDateFrom,setLogDateFrom]=useState(''),[logDateTo,setLogDateTo]=useState('');
 const reload=useCallback(async()=>{
  try{const [c,m]=await Promise.all([
   api<Catalog>(`/api/inventory/catalog?branchId=${encodeURIComponent(branchId)}`),
   api<{adjustments:Movement[]}>(`/api/inventory/adjustments?branchId=${encodeURIComponent(branchId)}`)
  ]);setCatalog(c);setMoves(m.adjustments);setError('');return c}
  catch(err){setError(errorMessage(err));return null}
 },[branchId]);
 useEffect(()=>{if(admin)api<BranchListResponse>('/api/branches').then(r=>setBranches(r.branches)).catch(err=>setError(errorMessage(err)))},[admin]);
 useEffect(()=>{void reload()},[reload]);
 const products=catalog?.products||[];
 const current=products.find(p=>p.id===currentId);
 const categories=useMemo(()=>{
  const result=new Map<string,string>();
  for(const p of catalog?.products||[]){const c=p.category?.trim().replace(/\s+/g,' ');if(c&&!result.has(categoryKey(c)))result.set(categoryKey(c),c)}
  return [...result.values()].sort((a,b)=>a.localeCompare(b,'ro'));
 },[catalog]);
 const normalizeCategory=(value:string)=>{
  const cleaned=value.trim().replace(/\s+/g,' ');
  return categories.find(c=>categoryKey(c)===categoryKey(cleaned))||cleaned;
 };
 const chooseProduct=(p:Product)=>{
  setCurrentId(p.id);setSearchProduct(p.sku);setSearchOpen(false);
  setEdit({sku:p.sku,name:p.name,category:p.category||'',purchasePrice:String(p.purchasePrice??'0'),retailPrice:String(p.retailPrice),active:p.active});
  setVariant({size:'Universal',side:'Universal'});setAdjust({variantId:'',delta:'',reason:''});
  setPhotoFile(null);setGalleryFile(null);setGallery([]);setError('');setNotice('');
 };
 const resetWorkspace=()=>{
  setCurrentId('');setSearchProduct('');setSearchOpen(false);setEdit(emptyEdit());
  setVariant({size:'Universal',side:'Universal'});setAdjust({variantId:'',delta:'',reason:''});
  setPhotoFile(null);setGalleryFile(null);setGallery([]);setProduct(emptyProduct());setCategoryCycle(x=>x+1);
  setPhotoVersion(v=>v+1);setGalleryVersion(v=>v+1);setError('');
  setNotice('Produs finalizat. Formularele sunt pregătite pentru următorul produs.');
 };
 const searchMatches=useMemo(()=>{
  const q=searchProduct.trim().toLocaleLowerCase('ro');
  if(!q)return [];
  return (catalog?.products||[]).filter(p=>(p.sku+' '+p.name).toLocaleLowerCase('ro').includes(q)).slice(0,12);
 },[catalog,searchProduct]);
 const currentVariants=(catalog?.variants||[]).filter(v=>v.active&&v.productId===currentId);
 const action=async(fn:()=>Promise<unknown>,success:string)=>{
  setBusy(true);setError('');setNotice('');
  try{await fn();const c=await reload();if(c)setNotice(success)}catch(err){setError(errorMessage(err))}finally{setBusy(false)}
 };
 const createProduct=(e:FormEvent)=>{e.preventDefault();
  const payload={...product,sku:product.sku.trim(),name:product.name.trim(),category:normalizeCategory(product.category)};
  if(!payload.category){setError('Selectați o categorie existentă sau creați una nouă.');return}
  void action(async()=>{
   await api('/api/inventory/products',{method:'POST',body:JSON.stringify(payload)});
   const c=await api<Catalog>(`/api/inventory/catalog?branchId=${encodeURIComponent(branchId)}`);
   setCatalog(c);
   const created=c.products.find(p=>p.sku.toLocaleLowerCase('ro')===payload.sku.toLocaleLowerCase('ro'));
   if(created)chooseProduct(created);
   setProduct(emptyProduct());setCategoryCycle(x=>x+1);
  },'Produs înregistrat. Continuați cu fotografiile, variantele și stocul.');
 };
 const saveEdit=(e:FormEvent)=>{e.preventDefault();if(!currentId)return;
  if(!edit.category.trim()){setError('Categoria este obligatorie.');return}
  const payload={...edit,sku:edit.sku.trim().toUpperCase(),name:edit.name.trim(),category:normalizeCategory(edit.category)};
  if(!/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(payload.sku)){setError('SKU invalid. Folosiți 1–64 caractere: litere, cifre, -, _ sau .');return}
  if(payload.sku!==current?.sku && !window.confirm(`Schimbați SKU din ${current?.sku} în ${payload.sku}? Identitatea produsului și stocurile rămân neschimbate.`))return;
  void action(async()=>{
   await api(`/api/inventory/products/${encodeURIComponent(currentId)}`,{method:'PATCH',body:JSON.stringify(payload)});
   setEdit(payload);setSearchProduct(payload.sku);
  },payload.sku!==current?.sku?'SKU actualizat. Stocurile și istoricul produsului au fost păstrate.':'Produsul a fost actualizat.');
 };
 const createVariant=(e:FormEvent)=>{e.preventDefault();if(!currentId)return;
  void action(async()=>{
   await api(`/api/inventory/products/${encodeURIComponent(currentId)}/variants`,{method:'POST',body:JSON.stringify({size:variant.size.trim(),side:variant.side})});
   setVariant({size:'Universal',side:'Universal'});
  },'Varianta a fost creată. Selectați-o mai jos pentru corecția de stoc.');
 };
 const createAdjustment=(e:FormEvent)=>{e.preventDefault();const delta=Number(adjust.delta);
  if(!Number.isSafeInteger(delta)||delta===0){setError('Introduceți o cantitate întreagă diferită de zero.');return}
  if(!currentVariants.some(v=>v.id===adjust.variantId)){setError('Selectați o variantă a produsului curent.');return}
  void action(async()=>{
   await api('/api/inventory/adjustments',{method:'POST',body:JSON.stringify({branchId,variantId:adjust.variantId,delta,reason:adjust.reason})});
   setAdjust({variantId:'',delta:'',reason:''});
  },'Stoc actualizat și operațiune înregistrată în jurnal.');
 };
 const photoBase=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');
 const uploadPhoto=async(e:FormEvent)=>{
  e.preventDefault();if(!currentId||!photoFile)return;
  if(!['image/jpeg','image/png','image/webp'].includes(photoFile.type)||photoFile.size>2*1024*1024||!photoFile.size){setError('Fotografia trebuie să fie JPG, PNG sau WebP, maximum 2 MB.');return}
  setBusy(true);setError('');setNotice('');
  try{
   const response=await fetch(`${photoBase}/api/inventory/products/${encodeURIComponent(currentId)}/photo`,{method:'PUT',credentials:'include',headers:{'Content-Type':photoFile.type},body:photoFile});
   if(!response.ok){const result=await response.json().catch(()=>({error:'UPLOAD_FAILED'}));throw new Error(result.error||'UPLOAD_FAILED')}
   setPhotoFile(null);setPhotoVersion(x=>x+1);await reload();setNotice('Fotografia principală a fost salvată în PostgreSQL.');
  }catch(err){setError(err instanceof Error?err.message:String(err))}finally{setBusy(false)}
 };
 const removePhoto=async()=>{
  if(!currentId||!window.confirm('Eliminați fotografia acestui produs?'))return;
  void action(async()=>{await api(`/api/inventory/products/${encodeURIComponent(currentId)}/photo/remove`,{method:'POST',body:'{}'});setPhotoVersion(x=>x+1)},'Fotografia a fost eliminată.');
 };
 const reloadGallery=useCallback(async(id:string)=>{
  if(!id){setGallery([]);return}
  try{const r=await api<{photos:GalleryPhoto[]}>(`/api/inventory/products/${encodeURIComponent(id)}/gallery`);setGallery(r.photos)}
  catch(err){setGallery([]);setError(errorMessage(err))}
 },[]);
 useEffect(()=>{void reloadGallery(currentId)},[currentId,reloadGallery]);
 const uploadGallery=async(e:FormEvent)=>{
  e.preventDefault();if(!currentId||!galleryFile)return;
  if(!['image/jpeg','image/png','image/webp'].includes(galleryFile.type)||!galleryFile.size||galleryFile.size>2*1024*1024){setError('Imagine invalidă: JPG/PNG/WebP, max. 2 MB.');return}
  setBusy(true);setError('');setNotice('');
  try{
   const response=await fetch(`${photoBase}/api/inventory/products/${encodeURIComponent(currentId)}/gallery`,{method:'PUT',credentials:'include',headers:{'Content-Type':galleryFile.type},body:galleryFile});
   if(!response.ok){const j=await response.json().catch(()=>({error:'UPLOAD_FAILED'}));throw new Error(j.error||'UPLOAD_FAILED')}
   setGalleryFile(null);setGalleryVersion(v=>v+1);await reloadGallery(currentId);setNotice('Fotografia suplimentară a fost adăugată.');
  }catch(err){setError(err instanceof Error?err.message:String(err))}finally{setBusy(false)}
 };
 const removeGallery=async(id:string)=>{
  if(!currentId||!window.confirm('Ștergeți această fotografie suplimentară?'))return;
  void action(async()=>{await api(`/api/inventory/products/${encodeURIComponent(currentId)}/gallery/${id}/remove`,{method:'POST',body:'{}'});await reloadGallery(currentId);setGalleryVersion(v=>v+1)},'Fotografia a fost eliminată.');
 };
 const moveGallery=async(index:number,delta:number)=>{
  if(!currentId)return;
  const reordered=gallery.map(g=>g.id),target=index+delta;
  if(target<0||target>=reordered.length)return;
  [reordered[index],reordered[target]]=[reordered[target],reordered[index]];
  void action(async()=>{await api(`/api/inventory/products/${encodeURIComponent(currentId)}/gallery/order`,{method:'POST',body:JSON.stringify({ids:reordered})});await reloadGallery(currentId)},'Ordinea fotografiilor a fost salvată.');
 };
 const filtered=useMemo(()=>catalog?.products.filter(p=>(p.sku+' '+p.name).toLowerCase().includes(filter.toLowerCase()))||[],[catalog,filter]);
 const stockRows=useMemo(()=>{
  const variants=catalog?.variants||[];
  const selectedIds=new Set(filtered.map(p=>p.id));
  const byId=new Map(filtered.map(p=>[p.id,p]));
  const rows=variants.filter(v=>v.active&&selectedIds.has(v.productId)).map(v=>({variant:v,product:byId.get(v.productId)!}));
  const factor=stockSortDirection==='asc'?1:-1;
  rows.sort((a,b)=>{
   let diff=0;
   if(stockSort==='quantity')diff=a.variant.quantity-b.variant.quantity;
   else if(stockSort==='price')diff=Number(a.product.retailPrice)-Number(b.product.retailPrice);
   else if(stockSort==='name')diff=a.product.name.localeCompare(b.product.name,'ro',{numeric:true});
   else diff=a.product.sku.localeCompare(b.product.sku,'ro',{numeric:true});
   return factor*(diff||a.product.sku.localeCompare(b.product.sku,'ro',{numeric:true})||a.variant.size.localeCompare(b.variant.size,'ro',{numeric:true})||a.variant.side.localeCompare(b.variant.side,'ro'));
  });
  return rows;
 },[catalog,filtered,stockSort,stockSortDirection]);
 const stockPages=Math.max(1,Math.ceil(stockRows.length/stockPageSize));
 const safeStockPage=Math.min(stockPage,stockPages);
 const visibleStockRows=stockRows.slice((safeStockPage-1)*stockPageSize,safeStockPage*stockPageSize);
 const sortedFilteredMoves=useMemo(()=>{
  const q=logSearch.trim().toLocaleLowerCase('ro'),operator=logOperator.trim().toLocaleLowerCase('ro');
  const from=logDateFrom?new Date(`${logDateFrom}T00:00:00`).getTime():-Infinity;
  const to=logDateTo?new Date(`${logDateTo}T23:59:59.999`).getTime():Infinity;
  return moves.filter(m=>{
   const time=new Date(m.createdAt).getTime();
   return (!q||[m.sku,m.name,m.size,m.side,m.reason].some(x=>String(x||'').toLocaleLowerCase('ro').includes(q)))
    &&(!operator||String(m.operator||'').toLocaleLowerCase('ro').includes(operator))&&time>=from&&time<=to;
  }).sort((a,b)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime());
 },[moves,logSearch,logOperator,logDateFrom,logDateTo]);
 const logPages=Math.max(1,Math.ceil(sortedFilteredMoves.length/logPageSize));
 const safeLogPage=Math.min(logPage,logPages);
 const visibleMoves=sortedFilteredMoves.slice((safeLogPage-1)*logPageSize,safeLogPage*logPageSize);
 const changeStockSort=(key:typeof stockSort)=>{
  if(stockSort===key)setStockSortDirection(x=>x==='asc'?'desc':'asc');
  else {setStockSort(key);setStockSortDirection('asc')}
  setStockPage(1);
 };
 const sortArrow=(key:typeof stockSort)=>stockSort===key?(stockSortDirection==='asc'?' ↑':' ↓'):'';
 const productTitle=current?`${current.sku} — ${current.name}`:'Niciun produs selectat';
 return <section className="om-auth-panel">
  <h2>Catalog și stocuri · PostgreSQL</h2>
  <p>Produse, mărimi, partea L/R/Universal și stoc pe filială. Selectați produsul o singură dată pentru fotografii, variante și corecții.</p>
  <div className="om-auth-form-grid">
   <label>Filială<select value={branchId} disabled={!admin} onChange={e=>{setBranchId(e.target.value);setStockPage(1);setLogPage(1);setAdjust({variantId:'',delta:'',reason:''})}}>{admin?branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>):<option value={branchId}>{catalog?.branch?.name||branchId}</option>}</select></label>
   <label>Căutare în tabelul de stoc<input value={filter} onChange={e=>{setFilter(e.target.value);setStockPage(1)}} placeholder="SKU / produs" /></label>
   <button type="button" onClick={()=>void reload()} disabled={busy}>Actualizează datele</button>
  </div>
  {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {admin&&<>
   <h3>Produs nou</h3>
   <form className="om-auth-form-grid" onSubmit={createProduct}>
    <label>SKU<input required maxLength={64} value={product.sku} onChange={e=>setProduct({...product,sku:e.target.value})}/></label>
    <label>Denumire<input required minLength={2} maxLength={240} value={product.name} onChange={e=>setProduct({...product,name:e.target.value})}/></label>
    <CategoryPicker key={categoryCycle} label="Categorie" categories={categories} value={product.category} onChange={v=>setProduct(p=>({...p,category:v}))} disabled={busy}/>
    <label>Preț achiziție (MDL)<input required type="number" min="0" step="0.01" value={product.purchasePrice} onChange={e=>setProduct({...product,purchasePrice:e.target.value})}/></label>
    <label>Preț retail (MDL)<input required type="number" min="0" step="0.01" value={product.retailPrice} onChange={e=>setProduct({...product,retailPrice:e.target.value})}/></label>
    <button type="submit" disabled={busy||!product.category.trim()}>Adaugă produs</button>
   </form>
   <div style={pickerStyle}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
     <div><strong>Produs curent · Gestionare completă</strong><p style={{margin:'5px 0'}}>Căutați după SKU sau nume. Se aplică automat la editare, fotografii, variante și stoc.</p></div>
     <button type="button" disabled={busy} style={{...compactButtonStyle,padding:'10px 16px',fontWeight:600}} onClick={resetWorkspace}>Finalizează produsul / Produs următor</button>
    </div>
    <form style={{display:'flex',alignItems:'flex-end',gap:12,flexWrap:'wrap',marginTop:14}} onSubmit={e=>{e.preventDefault();const exact=products.find(p=>p.sku.toLowerCase()===searchProduct.trim().toLowerCase());const first=exact||searchMatches[0];if(first)chooseProduct(first);else setError('Nu am găsit produsul.')}}>
     <label style={{flex:'1 1 300px',display:'grid',gap:6}}>Caută produs după SKU sau denumire
      <input value={searchProduct} autoComplete="off" placeholder="Ex.: HL52069 sau orteză" onChange={e=>{setSearchProduct(e.target.value);setSearchOpen(true)}} onFocus={()=>setSearchOpen(true)}/>
     </label>
     <button type="submit" disabled={busy||!searchMatches.length} style={{flex:'0 0 auto',minHeight:42,padding:'10px 18px',borderRadius:9,background:'#0875ad',color:'white',border:0,cursor:'pointer'}}>Selectează produsul</button>
    </form>
    {searchOpen&&searchProduct.trim()&&<div style={{marginTop:8,maxHeight:240,overflowY:'auto',background:'white',border:'1px solid #cbddeb',borderRadius:9}}>
     {searchMatches.map(p=><button type="button" key={p.id} disabled={busy} onClick={()=>chooseProduct(p)} style={{display:'block',width:'100%',textAlign:'left',padding:'10px 12px',background:currentId===p.id?'#e5f5fb':'white',color:'#15344a',border:'none',borderBottom:'1px solid #e5edf2',cursor:'pointer'}}><strong>{p.sku}</strong> — {p.name}{!p.active?' · INACTIV':''}{p.hasPhoto?' · 📷':''}</button>)}
     {!searchMatches.length&&<p style={{margin:12}}>Nu există rezultate.</p>}
    </div>}
    <p style={{margin:'12px 0 0'}}><strong>Produs selectat:</strong> {productTitle}</p>
   </div>
   {current&&<>
    <h3>Gestionează produsul selectat</h3>
    <p>Administratorul poate corecta SKU. Identificatorul intern, stocurile și istoricul produsului rămân neschimbate. Codul nou trebuie să fie unic.</p>
    <form className="om-auth-form-grid om-inventory-edit-form" onSubmit={saveEdit} key={currentId}>
     <label>Cod produs / SKU<input required maxLength={64} value={edit.sku} onChange={e=>setEdit(x=>({...x,sku:e.target.value}))} autoCapitalize="characters" spellCheck={false}/></label>
     <label>Denumire<input required minLength={2} maxLength={240} value={edit.name} onChange={e=>setEdit(x=>({...x,name:e.target.value}))}/></label>
     <CategoryPicker label="Categorie" categories={categories} value={edit.category} onChange={v=>setEdit(x=>({...x,category:v}))} disabled={busy}/>
     <label>Preț achiziție (MDL)<input required type="number" min="0" max="999999999999" step="0.01" value={edit.purchasePrice} onChange={e=>setEdit(x=>({...x,purchasePrice:e.target.value}))}/></label>
     <label>Preț retail (MDL)<input required type="number" min="0" max="999999999999" step="0.01" value={edit.retailPrice} onChange={e=>setEdit(x=>({...x,retailPrice:e.target.value}))}/></label>
     <label>Vizibilitate<select value={edit.active?'active':'inactive'} onChange={e=>setEdit(x=>({...x,active:e.target.value==='active'}))}><option value="active">Activ · vizibil doar dacă există stoc</option><option value="inactive">Inactiv · ascuns din catalog</option></select></label>
     <div className="om-inventory-edit-actions"><button type="submit" disabled={busy||!edit.sku.trim()||!edit.name.trim()||!edit.category.trim()}>Salvează modificările</button><small>Schimbarea SKU este înregistrată în jurnalul administratorului.</small></div>
    </form>
    <h3>Fotografie produs · PostgreSQL / Telegram</h3>
    <p><strong>Produs:</strong> {productTitle}. Pentru alt SKU folosiți căutarea «Produs curent» de mai sus.</p>
    <form className="om-auth-form-grid" onSubmit={uploadPhoto}>
     <label>Fotografie JPG / PNG / WebP (max. 2 MB)<input key={currentId+photoVersion} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPhotoFile(e.target.files?.[0]||null)}/></label>
     <button disabled={busy||!photoFile} type="submit">Salvează fotografia</button>
     <button disabled={busy||!current.hasPhoto} type="button" onClick={()=>void removePhoto()}>Șterge fotografia</button>
    </form>
    {current.hasPhoto&&<div style={{margin:'12px 0'}}><img key={currentId+photoVersion} src={`${photoBase}/api/inventory/products/${currentId}/photo?v=${photoVersion}`} alt="Fotografie produs" style={{maxWidth:200,maxHeight:180,objectFit:'contain'}} /></div>}
    <p>Fotografia principală se salvează în PostgreSQL și este folosită în Telegram.</p>
    <section style={{margin:'18px 0',padding:'14px',border:'1px solid #cbddeb',borderRadius:12}}>
     <h3>Galerie foto suplimentară · maximum 5 imagini</h3>
     <p>Fotografia principală rămâne neschimbată. Galeria apare pe pagina produsului.</p>
     <form className="om-auth-form-grid" onSubmit={uploadGallery}>
      <label>Fotografie suplimentară<input type="file" key={currentId+galleryVersion} accept="image/jpeg,image/png,image/webp" onChange={e=>setGalleryFile(e.target.files?.[0]||null)}/></label>
      <button type="submit" disabled={busy||gallery.length>=5||!galleryFile}>Adaugă fotografie ({gallery.length}/5)</button>
     </form>
     <div style={{display:'flex',flexWrap:'wrap',gap:12,marginTop:12}}>
      {gallery.map((g,i)=><div key={g.id} style={{width:152,border:'1px solid #d4e4ee',padding:8,borderRadius:10}}>
       <img alt={`Fotografie ${i+2}`} src={`${photoBase}/api/inventory/gallery/${g.id}/image?v=${galleryVersion}`} style={{width:'100%',height:116,objectFit:'contain'}}/>
       <div style={{display:'flex',gap:5,marginTop:8}}>
        <button type="button" disabled={busy||i===0} title="Mută la stânga" onClick={()=>void moveGallery(i,-1)}>◀</button>
        <button type="button" disabled={busy||i===gallery.length-1} title="Mută la dreapta" onClick={()=>void moveGallery(i,1)}>▶</button>
        <button type="button" disabled={busy} onClick={()=>void removeGallery(g.id)}>Șterge</button>
       </div>
      </div>)}
      {gallery.length===0&&<p>Nu există încă fotografii suplimentare.</p>}
     </div>
    </section>
    <h3>Variantă nouă · {current.sku}</h3>
    <form className="om-auth-form-grid" onSubmit={createVariant}>
     <label>Mărime<input required maxLength={60} value={variant.size} onChange={e=>setVariant({...variant,size:e.target.value})}/></label>
     <label>Parte<select value={variant.side} onChange={e=>setVariant({...variant,side:e.target.value as Variant['side']})}><option value="Universal">Universal</option><option value="L">L</option><option value="R">R</option></select></label>
     <button type="submit" disabled={busy}>Adaugă varianta</button>
    </form>
    <h3>Corecție stoc · {catalog?.branch.name||branchId} · {current.sku}</h3>
    <form className="om-auth-form-grid" onSubmit={createAdjustment}>
     <label>Varianta produsului<select required value={adjust.variantId} onChange={e=>setAdjust({...adjust,variantId:e.target.value})}>
      <option value="">Selectați mărime / parte</option>
      {currentVariants.map(v=><option key={v.id} value={v.id}>{v.size} · {v.side} · {v.quantity} buc.</option>)}
     </select></label>
     <label>Modificare cantitate (+ / -)<input required type="number" step="1" value={adjust.delta} onChange={e=>setAdjust({...adjust,delta:e.target.value})} placeholder="Ex.: 10 sau -2"/></label>
     <label>Motivul operațiunii<input required minLength={3} maxLength={500} value={adjust.reason} onChange={e=>setAdjust({...adjust,reason:e.target.value})} placeholder="Inventariere, recepție verificată etc."/></label>
     <button type="submit" disabled={busy||!adjust.variantId}>Salvează corecția</button>
    </form>
    {!currentVariants.length&&<p>Nu există încă variante active. Adăugați mai întâi una mai sus.</p>}
   </>}
   {!current&&<p style={{margin:'14px 0'}}>După crearea sau selectarea unui produs, aici vor apărea editarea, fotografiile, variantele și corecția de stoc.</p>}
  </>}
  <h3>Stoc disponibil · {catalog?.branch.name||branchId}</h3>
  <p style={{margin:'-4px 0 10px',color:'#536d80',fontSize:13}}>Sortați după SKU, produs, cantitate sau preț. Căutarea de mai sus filtrează toate paginile.</p>
  <div className="om-auth-table-wrap" style={{maxHeight:'min(72vh,900px)',overflow:'auto'}}><table><thead><tr>
   <th style={tableHeaderStyle}><button type="button" onClick={()=>changeStockSort('sku')} style={{...compactButtonStyle,border:0,padding:0,background:'transparent'}}>SKU{sortArrow('sku')}</button></th>
   <th style={tableHeaderStyle}><button type="button" onClick={()=>changeStockSort('name')} style={{...compactButtonStyle,border:0,padding:0,background:'transparent'}}>Produs{sortArrow('name')}</button></th>
   <th style={tableHeaderStyle}>Mărime</th><th style={tableHeaderStyle}>Parte</th>
   <th style={tableHeaderStyle}><button type="button" onClick={()=>changeStockSort('quantity')} style={{...compactButtonStyle,border:0,padding:0,background:'transparent'}}>Disponibil{sortArrow('quantity')}</button></th>
   <th style={tableHeaderStyle}><button type="button" onClick={()=>changeStockSort('price')} style={{...compactButtonStyle,border:0,padding:0,background:'transparent'}}>Retail MDL{sortArrow('price')}</button></th>
  </tr></thead><tbody>
   {visibleStockRows.map(({product:p,variant:v})=><tr key={v.id}><td><strong>{p.sku}</strong></td><td>{p.name}</td><td>{v.size}</td><td>{v.side}</td><td>{v.quantity}</td><td>{p.retailPrice}</td></tr>)}
   {!stockRows.length&&<tr><td colSpan={6}>Nu există variante de stoc pentru căutarea curentă.</td></tr>}
  </tbody></table></div>
  <InventoryPager page={safeStockPage} pageSize={stockPageSize} total={stockRows.length} sizes={[20,50,100]} onPage={setStockPage} onSize={size=>{setStockPageSize(size);setStockPage(1)}}/>
  <h3>Jurnalul ultimelor corecții</h3>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:12,margin:'12px 0'}}>
   <label style={{display:'grid',gap:5,fontSize:13}}>Căutare SKU / produs / motiv
    <input value={logSearch} onChange={e=>{setLogSearch(e.target.value);setLogPage(1)}} placeholder="SKU, produs sau motiv"/>
   </label>
   <label style={{display:'grid',gap:5,fontSize:13}}>Operator
    <input value={logOperator} onChange={e=>{setLogOperator(e.target.value);setLogPage(1)}} placeholder="Numele operatorului"/>
   </label>
   <label style={{display:'grid',gap:5,fontSize:13}}>De la data
    <input type="date" value={logDateFrom} max={logDateTo||undefined} onChange={e=>{setLogDateFrom(e.target.value);setLogPage(1)}}/>
   </label>
   <label style={{display:'grid',gap:5,fontSize:13}}>Până la data
    <input type="date" value={logDateTo} min={logDateFrom||undefined} onChange={e=>{setLogDateTo(e.target.value);setLogPage(1)}}/>
   </label>
  </div>
  <div style={{display:'flex',justifyContent:'flex-end',margin:'0 0 10px'}}><button type="button" style={compactButtonStyle} onClick={()=>{setLogSearch('');setLogOperator('');setLogDateFrom('');setLogDateTo('');setLogPage(1)}}>Resetează filtrele</button></div>
  <div className="om-auth-table-wrap" style={{maxHeight:'min(72vh,900px)',overflow:'auto'}}><table><thead><tr><th style={tableHeaderStyle}>Data</th><th style={tableHeaderStyle}>Produs</th><th style={tableHeaderStyle}>Schimbare</th><th style={tableHeaderStyle}>Stoc</th><th style={tableHeaderStyle}>Motiv</th><th style={tableHeaderStyle}>Operator</th></tr></thead><tbody>
   {visibleMoves.map(m=><tr key={m.id}><td>{new Date(m.createdAt).toLocaleString('ro-RO')}</td><td>{m.sku} · {m.size} · {m.side}</td><td>{m.delta>0?'+':''}{m.delta}</td><td>{m.beforeQuantity} → {m.afterQuantity}</td><td title={m.reason} style={{overflowWrap:'anywhere'}}>{m.reason}</td><td>{m.operator}</td></tr>)}
   {!visibleMoves.length&&<tr><td colSpan={6}>Nu există operațiuni pentru filtrele selectate.</td></tr>}
  </tbody></table></div>
  <InventoryPager page={safeLogPage} pageSize={logPageSize} total={sortedFilteredMoves.length} sizes={[15,30,50]} onPage={setLogPage} onSize={size=>{setLogPageSize(size);setLogPage(1)}}/>
 </section>;
}
