import {useEffect,useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight,Truck,ChevronLeft,ChevronRight,CheckCircle2,Package,ShoppingCart} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import HomeBannerSlider from '../components/HomeBannerSlider';
import {useRealCart} from '../store/realCart';
import './HomeRealCatalog.css';

type Variant={variantId:string;productId:string;sku:string;name:string;category:string;size:string;side:string;price:number;centralQuantity:number;hasPhoto:boolean};
type Product={productId:string;sku:string;name:string;category:string;price:number;hasPhoto:boolean;variants:Variant[];available:number};
type Tab='all'|'available'|'unavailable';
const api=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');
const photo=(id:string)=>`${api}/api/inventory/products/${encodeURIComponent(id)}/photo`;
const money=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
function normalize(rows:Variant[]):Product[]{
 const map=new Map<string,Product>();
 for(const v of rows){
  if(!v.productId||!v.variantId||!v.sku)continue;
  let p=map.get(v.productId);
  if(!p){p={productId:v.productId,sku:v.sku,name:v.name,category:v.category||'Altele',price:Number(v.price)||0,hasPhoto:!!v.hasPhoto,variants:[],available:0};map.set(v.productId,p)}
  p.variants.push(v);p.available+=Math.max(0,Number(v.centralQuantity)||0);
 }
 return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name,'ro'));
}
export default function Home(){
 const {t,i18n}=useTranslation();const isRu=i18n.language.startsWith('ru');
 const add=useRealCart(s=>s.add);
 const [items,setItems]=useState<Product[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [tab,setTab]=useState<Tab>('all');const [categoryOffset,setCategoryOffset]=useState(0),[productOffset,setProductOffset]=useState(0);
 const [added,setAdded]=useState('');
 useEffect(()=>{const ctrl=new AbortController();
  fetch(`${api}/api/public/catalog`,{signal:ctrl.signal}).then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then((j:{products:Variant[]})=>{setItems(normalize(j.products||[]));setError('')}).catch(e=>{if(e?.name!=='AbortError')setError(isRu?'Не удалось загрузить товары из PostgreSQL.':'Nu se pot încărca produsele din PostgreSQL.')}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false)});
  return ()=>ctrl.abort();
 },[isRu]);
 const categories=useMemo(()=>{const map=new Map<string,Product>();for(const p of items){if(!map.has(p.category))map.set(p.category,p)}return [...map].map(([name,first])=>({name,first,count:items.filter(p=>p.category===name).length}))},[items]);
 const selected=useMemo(()=>items.filter(p=>tab==='all'||(tab==='available'?p.available>0:p.available===0)),[items,tab]);
 const visible=selected.length?Array.from({length:Math.min(6,selected.length)},(_,i)=>selected[(i+productOffset)%selected.length]):[];
 const displayedCategories=categories.length?Array.from({length:Math.min(6,categories.length)},(_,i)=>categories[(i+categoryOffset)%categories.length]):[];
 const buy=(p:Product)=>{const available=p.variants.filter(v=>v.centralQuantity>0);if(available.length!==1)return;
  const ok=add(available[0].variantId,available[0].centralQuantity);setAdded(ok?p.productId:'');};
 return <main className="ortomed-home ortomed-real-home">
  <HomeBannerSlider/>
  <section className="container home-section categories-section">
   <div className="section-header"><h2>{t('categories')}</h2><Link to="/produse">{t('allCategories')} <ArrowRight size={18}/></Link></div>
   {error&&<p className="home-real-error" role="alert">{error}</p>}
   {loading?<p className="home-real-muted">{isRu?'Загрузка категорий...':'Se încarcă categoriile...'}</p>:categories.length===0?<p className="home-real-muted">{isRu?'Категорий пока нет.':'Nu există categorii în catalog.'}</p>:<div className="carousel-area">
    <button type="button" className="slide-arrow previous" disabled={categories.length<2} aria-label="Previous category" onClick={()=>setCategoryOffset(x=>(x+categories.length-1)%categories.length)}><ChevronLeft/></button>
    <div className="category-grid">{displayedCategories.map(c=><Link className="category-tile" to={`/produse?category=${encodeURIComponent(c.name)}`} key={c.name}>
     {c.first.hasPhoto?<img src={photo(c.first.productId)} alt={c.first.name} loading="lazy"/>:<div className="home-real-category-placeholder"><Package size={38}/></div>}
     <strong>{c.name} <span className="home-real-category-count">({c.count})</span></strong>
    </Link>)}</div>
    <button type="button" className="slide-arrow next" disabled={categories.length<2} aria-label="Next category" onClick={()=>setCategoryOffset(x=>(x+1)%categories.length)}><ChevronRight/></button>
   </div>}
  </section>
  <section className="container home-section products-section">
   <div className="section-header product-section-heading"><h2>{isRu?'Товары ORTOMED':'Produse ORTOMED'}</h2>
    <div className="product-tabs" role="group" aria-label="Product selection">
     {(['all','available','unavailable'] as const).map(key=><button key={key} type="button" className={tab===key?'active':''} onClick={()=>{setTab(key);setProductOffset(0)}}>{key==='all'?(isRu?'Все товары':'Toate produsele'):key==='available'?(isRu?'В наличии':'În stoc'):(isRu?'Нет в наличии':'Indisponibile')}</button>)}
    </div><Link to="/produse">{t('allProducts')} <ArrowRight size={18}/></Link>
   </div>
   {!loading&&!error&&visible.length===0?<p className="home-real-muted">{isRu?'В этой группе пока нет товаров.':'Nu există produse în acest grup.'}</p>:<div className="carousel-area">
    <button className="slide-arrow previous" type="button" disabled={selected.length<2} aria-label="Previous products" onClick={()=>setProductOffset(x=>(x+selected.length-1)%selected.length)}><ChevronLeft/></button>
    <div className="products-grid homepage-products">{visible.map(p=>{const unique=p.variants.filter(v=>v.centralQuantity>0).length===1;
     return <article className="product-card home-real-card" key={p.productId}>
      <div className="product-image"><Link to={`/produs-real/${encodeURIComponent(p.sku)}`}>{p.hasPhoto?<img src={photo(p.productId)} alt={p.name} loading="lazy"/>:<div className="home-real-product-placeholder"><Package size={36}/></div>}</Link></div>
      <div className="product-content"><Link className="product-name" to={`/produs-real/${encodeURIComponent(p.sku)}`}>{p.name}</Link>
       <div className="home-real-sku">SKU: {p.sku}</div>
       <div className={`home-real-stock ${p.available>0?'':'is-out'}`}>{p.available>0?(isRu?`В наличии: ${p.available}`:`Disponibil: ${p.available}`):(isRu?'Нет в наличии':'Indisponibil')}</div>
       <div className="product-price">{money(p.price)}</div>
       {p.available===0?<button type="button" disabled className="button button-primary card-add">{isRu?'Недоступно':'Indisponibil'}</button>:unique?<button type="button" className={`button button-primary card-add ${added===p.productId?'home-real-added':''}`} onClick={()=>buy(p)}><ShoppingCart size={17}/>{added===p.productId?(isRu?'Добавлено ✓':'Adăugat ✓'):(isRu?'В корзину':'Adaugă în coș')}</button>:<Link className="button button-primary card-add" to={`/produs-real/${encodeURIComponent(p.sku)}`}><ShoppingCart size={17}/>{isRu?'Выбрать размер':'Alege mărimea'}</Link>}
      </div>
     </article>})}</div>
    <button className="slide-arrow next" type="button" disabled={selected.length<2} aria-label="Next products" onClick={()=>setProductOffset(x=>(x+1)%selected.length)}><ChevronRight/></button>
   </div>}
  </section>
  <section className="container promos">
   <Link className="promo promo-athlete" to="/produse"><img src="/ortomed/images/promo-runner.webp" alt=""/><div><h3>{isRu?'Подходящие товары для вашего восстановления!':'Echipamentul potrivit pentru recuperarea ta!'}</h3><span>{isRu?'Смотреть товары':'Descoperă acum'}<ArrowRight size={16}/></span></div></Link>
   <Link className="promo promo-sale home-real-promo" to="/produse"><div><small>ORTOMED</small><h3>{isRu?'ОРТОПЕДИЧЕСКИЕ ТОВАРЫ':'PRODUSE ORTOPEDICE'}</h3><p>{isRu?'Актуальные цены и размеры':'Prețuri și mărimi actualizate'}</p><span>{isRu?'Открыть каталог':'Vezi catalogul'}<ArrowRight size={16}/></span></div><img src="/ortomed/images/promo-brace.webp" alt=""/></Link>
   <Link className="promo promo-consult" to="/solicita-consultatie"><img src="/ortomed/images/promo-doctor.webp" alt=""/><div><h3>{isRu?'Не знаете, какой товар выбрать?':'Nu ești sigur ce ți se potrivește?'}</h3><p><CheckCircle2/>{isRu?'Бесплатная консультация':'Consultanță gratuită'}</p><p><CheckCircle2/>{isRu?'Персональные рекомендации':'Recomandări personalizate'}</p><p><CheckCircle2/>{isRu?'Помощь с размером':'Ajutor în alegerea mărimii'}</p><span>{t('consultation')}<ArrowRight size={16}/></span></div></Link>
  </section>
  <div className="container home-real-disclaimer"><Truck size={15}/><span>{isRu?'Товары и цены загружаются из каталога ORTOMED. Наличие подтверждается при обработке заказа.':'Produsele și prețurile provin din catalogul ORTOMED. Stocul se confirmă la procesarea comenzii.'}</span></div>
 </main>;
}
