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
type Discount={type:'percent'|'fixed';value:string};
type CartLine={variantId:string;quantity:number;discount?:Discount|null};
type TodaySummary={saleCount:number;gross:string;returnCount:number;refunded:string;net:string;localDate:string};
const money=(n:number)=>`${n.toFixed(2)} MDL`;
const normalizeSearch=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('ro-MD').trim();
const paymentLabels={cash:'Numerar',card:'Card',bank:'Transfer bancar'};
export default function SalesPanel({user}:{user:AuthUser}){
 const requestId=useRef<string>(crypto.randomUUID());
 const admin=user.role==='admin';const [branches,setBranches]=useState<Branch[]>([]);
 const [branchId,setBranchId]=useState(admin?'central':user.branchId||'');
 const [catalog,setCatalog]=useState<Catalog|null>(null),[shifts,setShifts]=useState<Shift[]>([]),[sales,setSales]=useState<Sale[]>([]);
 const [todaySummary,setTodaySummary]=useState<TodaySummary|null>(null);
 const [todayError,setTodayError]=useState(false);
 const [doctors,setDoctors]=useState<DoctorChoice[]>([]),[doctorId,setDoctorId]=useState('');
 const [promoCode,setPromoCode]=useState('');
 const [partnerName,setPartnerName]=useState('');
 const [checkingPromo,setCheckingPromo]=useState(false);
 const [variantId,setVariantId]=useState(''),[quantity,setQuantity]=useState('1'),[cart,setCart]=useState<CartLine[]>([]);
 const [search,setSearch]=useState(''),[productId,setProductId]=useState(''),[searchOpen,setSearchOpen]=useState(false),[activeResult,setActiveResult]=useState(0);
 const searchRef=useRef<HTMLInputElement>(null);
 const searchAreaRef=useRef<HTMLDivElement>(null);
 const [method,setMethod]=useState<'cash'|'card'|'bank'>('cash'),[note,setNote]=useState('');
 const [receiptDiscount,setReceiptDiscount]=useState<Discount>({type:'percent',value:'0'});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const refreshToday=useCallback(async()=>{
  if(!admin||!branchId)return;
  try{
   const r=await api<{summary:TodaySummary}>('/api/sales/today-summary?branchId='+encodeURIComponent(branchId));
   setTodaySummary(r.summary);setTodayError(false);
  }catch{
   setTodaySummary(null);setTodayError(true);
  }
 },[admin,branchId]);
 const refresh=useCallback(async()=>{
  if(!branchId)return;
  const query=`?branchId=${encodeURIComponent(branchId)}`;
  const [c,sh,sa]=await Promise.all([api<Catalog>('/api/inventory/catalog'+query),api<{shifts:Shift[]}>('/api/cash/shifts'+query),api<{sales:Sale[]}>('/api/sales'+query)]);
  setCatalog(c);setShifts(sh.shifts);setSales(sa.sales);
  if(admin)await refreshToday();
 },[branchId,admin,refreshToday]);
 useEffect(()=>{if(!admin||!branchId)return;const timer=window.setInterval(()=>{void refreshToday()},60000);return()=>window.clearInterval(timer)},[admin,branchId,refreshToday]);
 useEffect(()=>{let live=true;api<{doctors:DoctorChoice[]}>('/api/medical/choices').then(r=>{if(live)setDoctors(r.doctors)}).catch(e=>{if(live)setError(errorMessage(e))});return()=>{live=false}},[]);
 useEffect(()=>{let live=true;api<BranchListResponse>('/api/branches').then(r=>{if(live)setBranches(r.branches)}).catch(e=>{if(live)setError(errorMessage(e))});return()=>{live=false}},[]);
 useEffect(()=>{setCart([]);setVariantId('');setProductId('');setSearch('');setSearchOpen(false);void refresh().catch(e=>setError(errorMessage(e)))},[refresh]);
 useEffect(()=>{
  const closeOutside=(event:PointerEvent)=>{
   if(event.target instanceof Node&&!searchAreaRef.current?.contains(event.target))setSearchOpen(false);
  };
  document.addEventListener('pointerdown',closeOutside);
  return()=>document.removeEventListener('pointerdown',closeOutside);
 },[]);
 const asBani=(n:number)=>Math.round((Number.isFinite(n)?n:0)*100);
 const percentBani=(base:number,percent:number)=>Math.round(base*percent/100);
 const previewDiscount=(base:number,discount?:Discount|null)=>{
  if(!discount)return 0;
  const amount=Number(discount.value);
  if(!Number.isFinite(amount)||amount<0)return 0;
  return Math.min(base,discount.type==='percent'?percentBani(base,Math.min(amount,100)):asBani(amount));
 };
 const enriched=useMemo(()=>cart.map(item=>{const variant=catalog?.variants.find(v=>v.id===item.variantId);const product=catalog?.products.find(p=>p.id===variant?.productId);const subtotal=asBani(Number(product?.retailPrice||0))*item.quantity;const lineDiscount=previewDiscount(subtotal,item.discount);return {...item,variant,product,subtotal,baseBani:subtotal,lineDiscountBani:lineDiscount,afterLineBani:subtotal-lineDiscount}}),[cart,catalog]);
 const originalBani=enriched.reduce((sum,line)=>sum+line.baseBani,0);
 const afterLineBani=enriched.reduce((sum,line)=>sum+line.afterLineBani,0);
 const receiptBani=previewDiscount(afterLineBani,receiptDiscount);
 const discountBani=originalBani-afterLineBani+receiptBani;
 const total=(originalBani-discountBani)/100;
 
 const discountError=useMemo(()=>{
  const valid=(d:Discount|null|undefined)=>!d||(/^\d+(?:\.\d{1,2})?$/.test(d.value)&&Number.isFinite(Number(d.value))&&Number(d.value)>=0&&(d.type!=='percent'||Number(d.value)<=100));
  if(!valid(receiptDiscount)||enriched.some(line=>!valid(line.discount)))return 'Valoarea reducerii trebuie să fie pozitivă, cu maximum 2 zecimale.';
  if(enriched.some(line=>line.discount?.type==='fixed'&&asBani(Number(line.discount.value))>line.baseBani))return 'Reducerea fixă pe produs depășește valoarea produselor.';
  if(receiptDiscount.type==='fixed'&&asBani(Number(receiptDiscount.value))>afterLineBani)return 'Reducerea fixă pe bon depășește suma disponibilă.';
  if(total<=0&&enriched.length)return 'Bonul trebuie să aibă un total pozitiv.';
  if(!admin){
   for(const line of enriched){if(line.baseBani>0){const receiptShare=afterLineBani?Math.ceil(receiptBani*line.afterLineBani/afterLineBani):0;if((line.lineDiscountBani+receiptShare)*100>line.baseBani*10)return 'Reducerea maximă pentru vânzător este 10% pe fiecare produs (inclusiv reducerea pe bon).';}}
  }
  return '';
 },[receiptDiscount,enriched,admin,receiptBani,afterLineBani,total]);
 const updateItemDiscount=(id:string,change:Partial<Discount>)=>{requestId.current=crypto.randomUUID();setCart(old=>old.map(item=>item.variantId===id?{...item,discount:{type:item.discount?.type||'percent',value:item.discount?.value??'0',...change}}:item))};
 const updateReceiptDiscount=(change:Partial<Discount>)=>{requestId.current=crypto.randomUUID();setReceiptDiscount(old=>({...old,...change}))};
 const available=(catalog?.variants||[]).filter(v=>v.active&&v.quantity>0).map(v=>({v,product:catalog?.products.find(p=>p.id===v.productId)})).filter(x=>x.product&&Number(x.product.retailPrice)>0);
 const productsAvailable=useMemo(()=>{
  const activeIds=new Set((catalog?.variants||[]).filter(v=>v.active&&v.quantity>0).map(v=>v.productId));
  return (catalog?.products||[]).filter(p=>activeIds.has(p.id)&&Number(p.retailPrice)>0);
 },[catalog]);
 const matchingProducts=useMemo(()=>{
  const terms=normalizeSearch(search).split(/\s+/).filter(Boolean);
  return productsAvailable.filter(p=>{
   const full=normalizeSearch(`${p.sku} ${p.name}`);
   return terms.every(term=>full.includes(term));
  }).sort((a,b)=>{
   const aSku=normalizeSearch(a.sku),bSku=normalizeSearch(b.sku),q=normalizeSearch(search);
   const score=(sku:string)=>sku===q?0:sku.startsWith(q)?1:2;
   return score(aSku)-score(bSku)||aSku.localeCompare(bSku);
  }).slice(0,10);
 },[productsAvailable,search]);
 const chosenProduct=productsAvailable.find(p=>p.id===productId);
 const productVariants=available.filter(x=>x.product?.id===productId);
 const selected=productVariants.find(x=>x.v.id===variantId);
 const chooseProduct=(p:Product)=>{setProductId(p.id);setSearch(`${p.sku} — ${p.name}`);setSearchOpen(false);searchRef.current?.blur();setActiveResult(0);setVariantId('');setQuantity('1');setError('')};
 const chooseVariant=(id:string)=>{setVariantId(id);setQuantity('1');setError('')};
 const open=shifts.some(s=>s.branchId===branchId&&s.status==='open');
 const add=(e:FormEvent)=>{e.preventDefault();const qty=Number(quantity);const already=cart.find(i=>i.variantId===variantId)?.quantity||0;
  if(!selected||!Number.isSafeInteger(qty)||qty<=0||qty+already>selected.v.quantity){setError('Cantitatea depășește stocul disponibil.');return}
  requestId.current=crypto.randomUUID();setCart(old=>old.some(i=>i.variantId===variantId)?old.map(i=>i.variantId===variantId?{...i,quantity:i.quantity+qty}:i):[...old,{variantId,quantity:qty}]);setVariantId('');setQuantity('1');setProductId('');setSearch('');setSearchOpen(false);setActiveResult(0);setError('');searchRef.current?.blur();};
 const submit=async()=>{if(!open||busy||!cart.length||!!discountError)return;setBusy(true);setError('');setNotice('');
  try{const result=await api<{id:string;total:string}>('/api/sales',{method:'POST',body:JSON.stringify({requestId:requestId.current,branchId,items:cart.map(({variantId,quantity,discount})=>({variantId,quantity,discount:discount&&Number(discount.value)>0?discount:null})),discount:Number(receiptDiscount.value)>0?receiptDiscount:null,paymentMethod:method,note,doctorId:doctorId||null,promoCode:promoCode||null})});setNotice(`Vânzarea a fost înregistrată: ${result.total} MDL · ${result.id}`);setCart([]);requestId.current=crypto.randomUUID();setReceiptDiscount({type:'percent',value:'0'});setNote('');setDoctorId('');setPromoCode('');setPartnerName('');await refresh()}
  catch(e){setError(errorMessage(e));await refresh().catch(()=>{})}finally{setBusy(false)}
 };
 return <section className="om-auth-panel om-pos-v2"><div className="om-pos-title"><span className="om-pos-title-symbol" aria-hidden="true">🛒</span><div className="om-pos-title-copy"><h2>Vânzări la tejghea · PostgreSQL</h2><p>Înregistrare tranzacțională: tură deschisă obligatorie, stoc din filiala atribuită și prețul retail din catalog. Acesta este un registru intern, <strong>nu un bon fiscal</strong>.</p></div>
 {admin&&<aside className="om-pos-today" aria-label="Vânzări de astăzi" aria-live="polite">
   <div className="om-pos-today-heading"><span>◷ Vânzări astăzi</span><button type="button" title="Actualizează suma de astăzi" aria-label="Actualizează vânzările de astăzi" onClick={()=>void refreshToday()}>↻</button></div>
   {todayError?<div className="om-pos-today-error">Nu s-a putut încărca sumarul.</div>:<>
     <strong className="om-pos-today-total">{todaySummary?money(Number(todaySummary.net)):'— MDL'}</strong>
     <div className="om-pos-today-foot"><span>{todaySummary?`${todaySummary.saleCount} vânzări`:'Se încarcă…'}</span><span>{todaySummary&&Number(todaySummary.refunded)>0?`Retururi: −${money(Number(todaySummary.refunded))}`:'Net după retururi'}</span></div>
   </>}
   <small>Filiala selectată · ziua curentă (Moldova) · registru intern</small>
 </aside>}
 </div>
 <div className="om-pos-status-bar">
  <div className="om-pos-status-branch">⌖ <strong>Filiala</strong>{admin?<select aria-label="Filiala" value={branchId} onChange={e=>{requestId.current=crypto.randomUUID();setBranchId(e.target.value)}}>{branches.filter(b=>b.active).map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select>:<span>{branches.find(b=>b.id===branchId)?.name||branchId}</span>}</div>
  <div className="om-pos-status-shift">▣ <strong>Tură de casă</strong><span className={`om-pos-shift-pill${open?' is-open':''}`}>{open?'Deschisă':'Închisă'}</span></div>
  <div className="om-pos-status-seller"><strong>Operator:</strong> {user.name}</div>
 </div>
 {error&&<p className="om-auth-error" role="alert">{error}</p>}{notice&&<p className="om-pos-notice" role="status">{notice}</p>}
 <div className="om-pos-layout">
  <section className="om-pos-card om-pos-find"><h3>⌕ Caută și adaugă produs</h3><p className="om-pos-card-help">Caută după denumire sau SKU; apoi alege mărimea și partea disponibile în filială.</p>
   <div className="om-pos-picker">  <div className="om-pos-search-area" ref={searchAreaRef}>
   <label htmlFor="om-pos-search">Caută produs după SKU sau denumire</label>
   <div className="om-pos-searchbox">
    <span aria-hidden="true" className="om-pos-search-icon">⌕</span>
    <input id="om-pos-search" ref={searchRef} type="search" autoComplete="off" value={search} placeholder="Ex.: ARK2101, genunchieră, ciorapi..."
     role="combobox" aria-expanded={searchOpen} aria-controls="om-pos-results" aria-autocomplete="list" aria-activedescendant={searchOpen&&matchingProducts[activeResult]?`om-pos-result-${matchingProducts[activeResult].id}`:undefined}
     onClick={()=>setSearchOpen(true)} onChange={e=>{setSearch(e.target.value);setProductId('');setVariantId('');setActiveResult(0);setSearchOpen(true)}}
     onKeyDown={e=>{
      if(e.key==='Escape'){setSearchOpen(false);return}
      if(e.key==='ArrowDown'){e.preventDefault();setSearchOpen(true);setActiveResult(i=>Math.min(i+1,matchingProducts.length-1));return}
      if(e.key==='ArrowUp'){e.preventDefault();setActiveResult(i=>Math.max(i-1,0));return}
      if(e.key==='Enter'&&searchOpen&&matchingProducts[activeResult]){e.preventDefault();chooseProduct(matchingProducts[activeResult])}
     }}/>
    {search&&<button className="om-pos-clear" type="button" aria-label="Șterge căutarea" onClick={()=>{setSearch('');setProductId('');setVariantId('');setActiveResult(0);setSearchOpen(true);searchRef.current?.focus()}}>×</button>}
   </div>
   {searchOpen&&<div id="om-pos-results" role="listbox" aria-label="Produse găsite" className="om-pos-results">
    {matchingProducts.map((p,i)=>{
     const items=available.filter(x=>x.product?.id===p.id);
     const count=items.reduce((sum,x)=>sum+x.v.quantity,0);
     return <button type="button" role="option" aria-selected={i===activeResult} id={`om-pos-result-${p.id}`} key={p.id} className={`om-pos-result${i===activeResult?' is-active':''}`} onMouseEnter={()=>setActiveResult(i)} onClick={()=>chooseProduct(p)}>
      <span className="om-pos-product-text"><strong>{p.sku}</strong><span>{p.name}</span></span>
      <span className="om-pos-product-info"><strong>{money(Number(p.retailPrice))}</strong><small>{count} buc. · {items.length} variante</small></span>
     </button>
    })}
    {!matchingProducts.length&&<p className="om-pos-empty">Niciun produs în stoc nu corespunde căutării.</p>}
    {matchingProducts.length>0&&<small className="om-pos-hint">Se afișează maximum 10 rezultate. Tastează mai multe caractere pentru a restrânge căutarea.</small>}
   </div>}
  </div>
  {chosenProduct&&<div className="om-pos-selection">
   <div className="om-pos-selected-header"><div><strong>{chosenProduct.sku}</strong><span>{chosenProduct.name}</span></div><strong>{money(Number(chosenProduct.retailPrice))}</strong></div>
   <span className="om-pos-variant-caption">Alege mărimea și partea · stocul filialei selectate</span>
   <div className="om-pos-variants" role="group" aria-label="Mărime și parte">
    {productVariants.map(({v})=><button type="button" key={v.id} className={`om-pos-variant${variantId===v.id?' is-selected':''}`} aria-pressed={variantId===v.id} onClick={()=>chooseVariant(v.id)}>
     <strong>{v.size}{v.side&&v.side!=='Universal'?` / ${v.side}`:''}</strong><small>{v.quantity} buc.</small>
    </button>)}
   </div>
  </div>}
  <form className="om-pos-sale-actions" onSubmit={add}>
   <label>Cantitate<input type="number" min="1" max={selected?Math.max(0,selected.v.quantity-(cart.find(i=>i.variantId===variantId)?.quantity||0)):undefined} step="1" required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
   <button type="submit" className="om-pos-add" disabled={!open||busy||!selected}>Adaugă în bon</button>
   <button type="button" className="om-pos-refresh" disabled={busy} onClick={()=>void refresh().catch(e=>setError(errorMessage(e)))}>Actualizează</button>
  </form>
 </div>
  </section>
  <section className="om-pos-card om-pos-cart"><div className="om-pos-cart-header"><h3>🛒 Bon de vânzare <span>({cart.reduce((n,i)=>n+i.quantity,0)} produse)</span></h3><button className="om-pos-clear-cart" type="button" disabled={busy||cart.length===0} onClick={()=>{requestId.current=crypto.randomUUID();setCart([]);setReceiptDiscount({type:'percent',value:'0'})}}>Golește</button></div>
  <div className="om-pos-cart-table">
   <div className="om-pos-cart-head"><span>Produs</span><span>Cant.</span><span>Subtotal</span><span aria-label="Acțiuni"/></div>
   {enriched.map(line=><div className="om-pos-cart-line" key={line.variantId}>
    <div className="om-pos-cart-name"><strong>{line.product?.sku}</strong><span>{line.product?.name}</span><small>{line.variant?.size} / {line.variant?.side} · {money(Number(line.product?.retailPrice||0))}/buc.</small>
     <div className="om-pos-line-discount"><label>Reducere produs <select aria-label={`Tip reducere ${line.product?.sku}`} value={line.discount?.type||'percent'} disabled={busy} onChange={e=>updateItemDiscount(line.variantId,{type:e.target.value as Discount['type'],value:'0'})}><option value="percent">%</option><option value="fixed">MDL</option></select></label><input aria-label={`Valoare reducere ${line.product?.sku}`} type="number" min="0" max={line.discount?.type==='fixed'?line.subtotal/100:100} step="0.01" disabled={busy} value={line.discount?.value||'0'} onChange={e=>updateItemDiscount(line.variantId,{value:e.target.value})}/></div>
    </div>
    <div className="om-pos-qty" aria-label={`Cantitate ${line.product?.sku}`}>
     <button type="button" aria-label="Scade cantitatea" disabled={busy} onClick={()=>{requestId.current=crypto.randomUUID();setCart(old=>old.map(i=>i.variantId===line.variantId?{...i,quantity:Math.max(1,i.quantity-1)}:i))}}>−</button>
     <span>{line.quantity}</span>
     <button type="button" aria-label="Crește cantitatea" disabled={busy||line.quantity>=(line.variant?.quantity||0)} onClick={()=>{requestId.current=crypto.randomUUID();setCart(old=>old.map(i=>i.variantId===line.variantId?{...i,quantity:i.quantity+1}:i))}}>+</button>
    </div>
    <strong className="om-pos-line-total">{money((line.baseBani-line.lineDiscountBani)/100)}</strong>
    <button type="button" className="om-pos-line-remove" aria-label={`Șterge ${line.product?.sku}`} title="Șterge produsul" disabled={busy} onClick={()=>{requestId.current=crypto.randomUUID();setCart(old=>old.filter(i=>i.variantId!==line.variantId))}}>×</button>
   </div>)}
   {!cart.length&&<p className="om-pos-cart-empty">Bonul este gol. Caută un produs pentru a începe vânzarea.</p>}
  </div>
   {cart.length>0&&<div className="om-pos-discount-panel"><strong>Reducere pe bon</strong><div className="om-pos-discount-controls"><select aria-label="Tip reducere pe bon" value={receiptDiscount.type} disabled={busy} onChange={e=>updateReceiptDiscount({type:e.target.value as Discount['type'],value:'0'})}><option value="percent">Procent (%)</option><option value="fixed">Sumă fixă (MDL)</option></select><input aria-label="Valoare reducere pe bon" type="number" min="0" max={receiptDiscount.type==='percent'?100:afterLineBani/100} step="0.01" value={receiptDiscount.value} disabled={busy} onChange={e=>updateReceiptDiscount({value:e.target.value})}/></div><small>Administrator: până la 100%. Vânzător: maximum 10% pe produs, inclusiv reducerile cumulate.</small></div>}
   {cart.length>0&&<div className="om-pos-discount-totals"><span>Preț catalog</span><strong>{money(originalBani/100)}</strong><span>Reducere totală</span><strong>−{money(discountBani/100)}</strong></div>}
   {discountError&&<p className="om-auth-error" role="alert">{discountError}</p>}
   <div className="om-pos-total"><strong>Total de plată</strong><strong>{money(total)}</strong></div>
  </section>
 </div>
 <div className="om-pos-checkout"><h3>Detalii vânzare</h3> <div className="om-pos-checkout-grid"><label>Recomandare medic (opțional)<select value={doctorId} onChange={e=>{requestId.current=crypto.randomUUID();setDoctorId(e.target.value);if(e.target.value){setPromoCode('');setPartnerName('')}}}><option value="">Fără recomandare</option>{doctors.map(d=><option key={d.id} value={d.id}>{d.name}{d.specialization?` — ${d.specialization}`:''}</option>)}</select></label><label>Cod partener blogger (opțional)<input maxLength={24} value={promoCode} disabled={!!doctorId} placeholder="Ex.: ORTOM" onChange={e=>{requestId.current=crypto.randomUUID();setPromoCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''));setPartnerName('')}}/><button type="button" className="om-auth-light" disabled={busy||checkingPromo||promoCode.length<4||!!doctorId} onClick={async()=>{setCheckingPromo(true);setError('');try{const r=await api<{valid:boolean;name:string}>(`/api/sales/partner-code?code=${encodeURIComponent(promoCode)}`);setPartnerName(r.name)}catch(e){setPartnerName('');setError(errorMessage(e))}finally{setCheckingPromo(false)}}}>Verifică codul</button>{partnerName&&<small role="status">✓ Partener: {partnerName}</small>}<small>Doar identitatea partenerului; comisionul nu este afișat vânzătorului.</small></label><label>Metoda de plată<select value={method} onChange={e=>{requestId.current=crypto.randomUUID();setMethod(e.target.value as typeof method)}}><option value="cash">Numerar</option><option value="card">Card</option><option value="bank">Transfer bancar</option></select></label><label>Notă (opțional)<input maxLength={500} value={note} onChange={e=>{requestId.current=crypto.randomUUID();setNote(e.target.value)}}/></label><button type="button" className="om-pos-confirm" disabled={busy||!open||cart.length===0||total<=0||!!discountError} onClick={()=>void submit()}>{busy?'Se salvează…':'Confirmă vânzarea'}</button></div></div>

 <h3>Ultimele vânzări</h3><div className="om-auth-table-wrap"><table><thead><tr><th>Dată</th><th>Filială</th><th>Vânzător</th><th>Plată</th><th>Total</th><th>Medic</th><th>ID</th></tr></thead><tbody>{sales.map(s=><tr key={s.id}><td>{new Date(s.createdAt).toLocaleString('ro-MD')}</td><td>{s.branchName}</td><td>{s.sellerName}</td><td>{paymentLabels[s.paymentMethod]}</td><td>{s.total} MDL</td><td>{s.doctorName||'—'}</td><td><small>{s.id}</small></td></tr>)}</tbody></table></div>
 <p className="om-auth-note">Recomandările medicilor și codurile bloggerilor sunt alternative, nu cumulative. Codul partenerului se validează pe server. Recomandările medicilor sunt înregistrate la vânzare. Calculul componentei salariale variabile este vizibil doar administratorului și medicului asociat. Facturile și fiscalizarea se vor conecta separat. Nu folosiți acest modul drept substitut pentru echipamentul fiscal.</p>
 </section>;
}
