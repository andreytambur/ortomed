import {useEffect,useMemo,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Search,ArrowLeft,ArrowRight,RefreshCw,Package,ShoppingCart,ChevronRight,CheckCircle2,Plus,Minus,Truck,ShieldCheck,Headphones,Clock3,Check} from 'lucide-react';
import {useRealCart} from '../store/realCart';
import './RealCatalog.css';
import './ProductDetail.css';
import './RealProductOriginal.css';
import './RealProductGallery.css';

type Variant={variantId:string;sku:string;name:string;category:string;size:string;side:string;price:number;centralQuantity:number;productId:string;hasPhoto:boolean};
type Item={sku:string;name:string;category:string;price:number;productId:string;hasPhoto:boolean;variants:Variant[]};
const origin=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');
const photo=(id:string)=>`${origin}/api/inventory/products/${encodeURIComponent(id)}/photo`;
const money=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
function group(variants:Variant[]):Item[]{
 const map=new Map<string,Item>();
 for(const v of variants){
  if(!v.productId||!v.sku)continue;
  let item=map.get(v.productId);
  if(!item){item={sku:v.sku,name:v.name,category:v.category||'Altele',price:v.price,productId:v.productId,hasPhoto:Boolean(v.hasPhoto),variants:[]};map.set(v.productId,item)}
  item.variants.push(v);
 }
 return Array.from(map.values()).sort((a,b)=>a.name.localeCompare(b.name,'ro'));
}
export default function RealCatalog(){
 const {i18n}=useTranslation();const ru=i18n.language.startsWith('ru');
 const [params,setParams]=useSearchParams();
 const [items,setItems]=useState<Item[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [search,setSearch]=useState(params.get('q')||''),[page,setPage]=useState(1),[sort,setSort]=useState('name');
 const category=params.get('category')||'';
 const reload=()=>{setLoading(true);setError('');fetch(`${origin}/api/public/catalog`).then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then((j:{products:Variant[]})=>setItems(group(j.products||[]))).catch(()=>setError(ru?'Не удалось загрузить реальный каталог. Проверьте API 8787.':'Catalogul nu poate fi încărcat. Verificați API 8787.')).finally(()=>setLoading(false))};
 useEffect(()=>{reload()},[]);
 const categories=useMemo(()=>[...new Set(items.map(x=>x.category))].sort((a,b)=>a.localeCompare(b,'ro')),[items]);
 const filtered=useMemo(()=>{const q=search.trim().toLowerCase();const result=items.filter(x=>(!category||x.category===category)&&(!q||(x.name+' '+x.sku).toLowerCase().includes(q)));
 if(sort==='priceAsc')result.sort((a,b)=>a.price-b.price);else if(sort==='priceDesc')result.sort((a,b)=>b.price-a.price);return result},[items,category,search,sort]);
 const pages=Math.max(1,Math.ceil(filtered.length/12));const current=Math.min(page,pages);
 const choose=(cat:string)=>{const p=new URLSearchParams(params);if(cat)p.set('category',cat);else p.delete('category');setParams(p);setPage(1)};
 return <main className="real-catalog"><div className="container"><div className="real-crumb"><Link to="/">{ru?'Главная':'Acasă'}</Link> / {ru?'Товары':'Produse'}</div><h1>{ru?'Ортопедические товары':'Produse ortopedice'}</h1><p className="real-intro">{ru?'Товары, фотографии, цены и доступные размеры из ORTOMED PostgreSQL. Остатки указаны для центрального склада.':'Produse, fotografii, prețuri și mărimi din ORTOMED PostgreSQL. Stocul afișat este cel din Depozitul Central.'}</p>
 <div className="real-top"><label><Search size={18}/><input value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}} placeholder={ru?'Название или SKU':'Căutați denumirea sau SKU'}/></label><select value={sort} onChange={e=>setSort(e.target.value)}><option value="name">{ru?'По названию':'După denumire'}</option><option value="priceAsc">{ru?'Сначала дешевле':'Preț crescător'}</option><option value="priceDesc">{ru?'Сначала дороже':'Preț descrescător'}</option></select><button onClick={reload} type="button"><RefreshCw size={17}/>{ru?'Обновить':'Actualizează'}</button></div>
 {error&&<p className="real-error" role="alert">{error}</p>}
 <div className="real-layout"><aside className="real-sidebar"><h2>{ru?'Категории':'Categorii'}</h2><button className={!category?'chosen':''} onClick={()=>choose('')}>{ru?'Все товары':'Toate produsele'} ({items.length})</button>{categories.map(c=><button key={c} className={category===c?'chosen':''} onClick={()=>choose(c)}>{c} ({items.filter(x=>x.category===c).length})</button>)}</aside>
 <section className="real-results"><p className="real-count">{loading?(ru?'Загрузка...':'Se încarcă...'):`${filtered.length} ${ru?'товаров':'produse'}`}</p><div className="real-grid">{filtered.slice((current-1)*12,current*12).map(x=>{const available=x.variants.reduce((s,v)=>s+v.centralQuantity,0);return <article className="real-card" key={x.productId}><Link to={`/produs-real/${encodeURIComponent(x.sku)}`} className="real-photo">{x.hasPhoto?<img src={photo(x.productId)} alt={x.name} loading="lazy"/>:<span><Package size={40}/>{ru?'Фото пока нет':'Fotografie indisponibilă'}</span>}</Link><div className="real-card-content"><Link to={`/produs-real/${encodeURIComponent(x.sku)}`} className="real-name">{x.name}</Link><div className="real-card-sku" aria-label={`SKU: ${x.sku}`}><span>SKU:</span> <strong>{x.sku}</strong></div><strong>{money(x.price)}</strong><span className={available?'real-stock':'real-stock empty'}>{available?(ru?`В наличии: ${available}`:`Disponibil: ${available}`):(ru?'Нет в наличии':'Indisponibil')}</span><Link className="real-order" to={`/produs-real/${encodeURIComponent(x.sku)}`}>{ru?'Подробнее':'Vezi produsul'} <ArrowRight size={15}/></Link></div></article>})}</div>{!loading&&!error&&!filtered.length&&<p>{ru?'Товары не найдены':'Nu au fost găsite produse.'}</p>}
 {pages>1&&<div className="real-pages"><button disabled={current<=1} onClick={()=>setPage(x=>x-1)}><ArrowLeft size={16}/></button><span>{current} / {pages}</span><button disabled={current>=pages} onClick={()=>setPage(x=>x+1)}><ArrowRight size={16}/></button></div>}</section></div></div></main>;
}
type GalleryPhoto={id:string;sortOrder:number};
type Tab='description'|'specifications'|'sizes'|'delivery';
export function RealProduct(){
 const {i18n}=useTranslation();
 const ru=i18n.language.startsWith('ru');
 const t=(ro:string,russian:string)=>ru?russian:ro;
 const add=useRealCart(s=>s.add);
 const lines=useRealCart(s=>s.lines);
 const sku=decodeURIComponent(location.pathname.split('/').pop()||'');
 const [variants,setVariants]=useState<Variant[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [selected,setSelected]=useState('');
 const [qty,setQty]=useState(1);
 const [notice,setNotice]=useState('');
 const [tab,setTab]=useState<Tab>('description');
 const [photoFailed,setPhotoFailed]=useState(false);
 const [gallery,setGallery]=useState<GalleryPhoto[]>([]);
 const [activePhoto,setActivePhoto]=useState('');
 useEffect(()=>{
  let cancelled=false;
  setLoading(true);setError('');setSelected('');setQty(1);setNotice('');setPhotoFailed(false);setActivePhoto('');setGallery([]);
  fetch(`${origin}/api/public/catalog`).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()})
   .then((j:{products:Variant[]})=>{if(!cancelled)setVariants((j.products||[]).filter(v=>v.sku===sku))})
   .catch(()=>{if(!cancelled)setError(t('Catalogul nu poate fi încărcat.','Не удалось загрузить товар.'))})
   .finally(()=>{if(!cancelled)setLoading(false)});
  fetch(`${origin}/api/public/catalog`).then(r=>r.json()).then((j:{products:Variant[]})=>{const id=(j.products||[]).find(v=>v.sku===sku)?.productId;if(id)return fetch(`${origin}/api/inventory/products/${id}/gallery`).then(r=>r.ok?r.json():{photos:[]}).then((g:{photos:GalleryPhoto[]})=>{if(!cancelled){setGallery(g.photos||[]);if(!(j.products||[]).find(v=>v.sku===sku)?.hasPhoto&&g.photos?.length)setActivePhoto(g.photos[0].id)}})}).catch(()=>{});
  window.scrollTo(0,0);
  return ()=>{cancelled=true};
 },[sku]);
 const p=variants[0];
 const amount=variants.reduce((total,v)=>total+Math.max(0,v.centralQuantity),0);
 const active=variants.find(v=>v.variantId===selected)||variants.find(v=>v.centralQuantity>0)||variants[0];
 const alreadyInCart=lines.find(x=>x.variantId===active?.variantId)?.quantity||0;
 const free=Math.max(0,(active?.centralQuantity||0)-alreadyInCart);
 const maxQty=Math.min(100,free);
 const sizes=[...new Set(variants.map(v=>v.size))];
 const [wantedSize,setWantedSize]=useState('');
 const currentSize=variants.some(v=>v.size===wantedSize)?wantedSize:active?.size||'';
 const sides=variants.filter(v=>v.size===currentSize);
 const selectSize=(size:string)=>{setWantedSize(size);setSelected(variants.find(v=>v.size===size&&v.centralQuantity>0)?.variantId||variants.find(v=>v.size===size)?.variantId||'');setQty(1);setNotice('')};
 const selectSide=(id:string)=>{setSelected(id);setQty(1);setNotice('')};
 const addItem=()=>{
  if(!active||qty<1||qty>maxQty)return;
  let added=0;
  for(let i=0;i<qty;i++)if(add(active.variantId,active.centralQuantity))added++;
  setNotice(added?t(`Adăugat în coș: ${added} buc.`,`Добавлено в корзину: ${added} шт.`):t('Cantitatea maximă a fost atinsă.','Достигнуто доступное количество.'));
  setQty(1);
 };
 const tabs:{id:Tab;ro:string;ru:string}[]=[
  {id:'description',ro:'Descriere',ru:'Описание'},
  {id:'specifications',ro:'Specificații',ru:'Характеристики'},
  {id:'sizes',ro:'Mărimi',ru:'Размеры'},
  {id:'delivery',ro:'Livrare și retur',ru:'Доставка и возврат'}
 ];
 return <main className="ort-detail-page real-product-original">
  <div className="container ort-detail-crumb"><Link to="/">{t('Acasă','Главная')}</Link><ChevronRight size={13}/><Link to="/produse">{t('Produse','Товары')}</Link><ChevronRight size={13}/><span>{p?.name||sku}</span></div>
  {loading?<div className="container ort-detail-missing">{t('Se încarcă produsul...','Загрузка товара...')}</div>:
   error?<div className="container ort-detail-missing" role="alert">{error}</div>:
   !p?<div className="container ort-detail-missing"><h1>{t('Produs indisponibil','Товар не найден')}</h1><Link to="/produse"><ArrowLeft size={18}/>{t('Înapoi la produse','Вернуться в каталог')}</Link></div>:
   <>
    <div className="container ort-detail-primary">
     <section className="ort-detail-gallery" aria-label={t('Fotografie produs','Фото товара')}>
      <div className="ort-detail-mainphoto">
       {amount===0&&<span className="ort-detail-badge">{t('Indisponibil','Нет в наличии')}</span>}
       <div className="ort-detail-photo-frame">{(activePhoto||p.hasPhoto)&&!photoFailed?<img src={activePhoto?`${origin}/api/inventory/gallery/${activePhoto}/image`:photo(p.productId)} alt={p.name} onError={()=>setPhotoFailed(true)}/>:<div className="ort-detail-no-photo"><Package size={60}/><span>{t('Fotografia nu este disponibilă','Фотография отсутствует')}</span></div>}</div>
      </div>
      {(p.hasPhoto||gallery.length>0)&&<div className="ort-gallery-thumbs" aria-label={t('Galerie produs','Галерея товара')}>
        {p.hasPhoto&&<button type="button" aria-label={t('Fotografie principală','Основное фото')} aria-pressed={!activePhoto} className={!activePhoto?'selected':''} onClick={()=>{setActivePhoto('');setPhotoFailed(false)}}><img src={photo(p.productId)} alt={t('Principală','Основная')}/></button>}
        {gallery.map((g,i)=><button type="button" key={g.id} aria-label={`${t('Fotografie','Фото')} ${i+2}`} aria-pressed={activePhoto===g.id} className={activePhoto===g.id?'selected':''} onClick={()=>{setActivePhoto(g.id);setPhotoFailed(false)}}><img src={`${origin}/api/inventory/gallery/${g.id}/image`} alt={`${p.name} ${i+2}`}/></button>)}
       </div>}
      <p className="ort-detail-real-source">{t('Fotografie asociată codului SKU în catalogul ORTOMED.','Фотография товара привязана к SKU в каталоге ORTOMED.')}</p>
     </section>
     <section className="ort-detail-purchase">
      <h1>{p.name}</h1>
      <div className="ort-detail-sku-heading" aria-label={`SKU: ${p.sku}`}>SKU: {p.sku}</div>
      <div className="ort-detail-meta"><span>{p.category||t('Produse ortopedice','Ортопедические товары')}</span></div>
      <div className="ort-detail-pricebar"><span className={'ort-detail-stock '+(!amount?'ort-stock-unavailable':'')}><CheckCircle2 size={16}/>{amount?t(`În stoc: ${amount} buc.`,`В наличии: ${amount} шт.`):t('Indisponibil','Нет в наличии')}</span><strong>{money(p.price)}</strong></div>
      <p className="ort-detail-lead">{t('Produs ortopedic din catalogul ORTOMED. Alegeți varianta potrivită; disponibilitatea se verifică la confirmarea comenzii.','Ортопедический товар из каталога ORTOMED. Выберите вариант; наличие проверяется при подтверждении заказа.')}</p>
      <ul className="ort-detail-benefits"><li><CheckCircle2/>{t('Preț de retail din catalogul ORTOMED','Розничная цена из каталога ORTOMED')}</li><li><CheckCircle2/>{t('Mărimi și variante disponibile','Доступные размеры и варианты')}</li><li><CheckCircle2/>{t('Comandă fără înregistrare','Заказ без регистрации')}</li></ul>
      <div className="ort-detail-controls"><div className="ort-detail-control-label"><strong>{t('Mărime','Размер')}</strong><button type="button" onClick={()=>{setTab('sizes');document.getElementById('ort-product-details')?.scrollIntoView({behavior:'smooth'})}}>{t('Ghid mărimi','Выбор размера')} <ArrowRight size={14}/></button></div><div className="ort-detail-options">{sizes.map(size=><button key={size} type="button" className={currentSize===size?'selected':''} onClick={()=>selectSize(size)} aria-pressed={currentSize===size}>{size}</button>)}</div></div>
      {sides.length>1&&<div className="ort-detail-controls"><div className="ort-detail-control-label"><strong>{t('Parte','Сторона')}</strong></div><div className="ort-detail-options ort-detail-side">{sides.map(v=><button key={v.variantId} type="button" className={active?.variantId===v.variantId?'selected':''} disabled={!v.centralQuantity} onClick={()=>selectSide(v.variantId)} aria-pressed={active?.variantId===v.variantId}>{v.side==='L'?t('Stânga','Левая'):v.side==='R'?t('Dreapta','Правая'):t('Universal','Универсальная')}</button>)}</div></div>}
      <p className="ort-detail-selected-stock">{active?.centralQuantity?t(`Stoc pentru varianta selectată: ${active.centralQuantity} buc.`,`На выбранный вариант: ${active.centralQuantity} шт.`):t('Varianta selectată este indisponibilă.','Выбранный вариант отсутствует.')}</p>
      <div className="ort-detail-controls"><div className="ort-detail-control-label"><strong>{t('Cantitate','Количество')}</strong></div><div className="ort-detail-quantity"><button type="button" disabled={qty<=1||!maxQty} aria-label="Minus" onClick={()=>setQty(x=>Math.max(1,x-1))}><Minus size={17}/></button><output>{qty}</output><button type="button" disabled={!maxQty||qty>=maxQty} aria-label="Plus" onClick={()=>setQty(x=>Math.min(maxQty,x+1))}><Plus size={17}/></button></div></div>
      <button type="button" className="ort-detail-add button button-primary" disabled={!active||maxQty<1||qty>maxQty} onClick={addItem}><ShoppingCart size={20}/>{maxQty?t('Adaugă în coș','Добавить в корзину'):t('Indisponibil','Нет в наличии')}</button>
      {notice&&<div className="ort-detail-added" role="status"><CheckCircle2 size={17}/>{notice}<Link to="/cos">{t('Vezi coșul','Перейти в корзину')} <ArrowRight size={14}/></Link><button aria-label="Close" onClick={()=>setNotice('')} type="button">×</button></div>}
      <div className="ort-detail-actions"><Link className="ort-detail-outline" to="/cos"><ShoppingCart size={18}/>{t('Vezi coșul','Корзина')}</Link><Link className="ort-detail-outline" to="/solicita-consultatie"><Headphones size={18}/>{t('Solicită consultație','Консультация')}</Link></div>
     </section>
    </div>
    <div className="container ort-detail-perks"><span><Truck/>{t('Livrare în toată Moldova','Доставка по Молдове')}</span><span><ShieldCheck/>{t('Plată conform comenzii','Оплата по заказу')}</span><span><Package/>{t('Retur conform condițiilor','Возврат по правилам')}</span><span><Headphones/>{t('Consultanță gratuită','Бесплатная консультация')}</span></div>
    <div className="container ort-detail-secondary" id="ort-product-details"><div className="ort-detail-info"><div className="ort-detail-tabs" role="tablist">{tabs.map(v=><button key={v.id} type="button" role="tab" aria-selected={tab===v.id} className={tab===v.id?'active':''} onClick={()=>setTab(v.id)}>{ru?v.ru:v.ro}</button>)}</div><div className="ort-detail-tabpanel" role="tabpanel">
     {tab==='description'&&<><h2>{t('Descriere produs','Описание товара')}</h2><p>{t('Descrierea detaliată va fi publicată după verificarea informațiilor furnizorului. Pentru alegerea corectă a produsului, solicitați consultația specialistului.','Подробное описание появится после проверки данных поставщика. Для правильного подбора обратитесь к специалисту.')}</p><ul className="ort-detail-checklist"><li><Check/>{t('Selectați mărimea potrivită','Выберите подходящий размер')}</li><li><Check/>{t('Respectați indicațiile medicale','Следуйте медицинским рекомендациям')}</li></ul></>}
     {tab==='specifications'&&<><h2>{t('Specificații produs','Характеристики товара')}</h2><dl className="ort-detail-specs"><div><dt>SKU</dt><dd>{p.sku}</dd></div><div><dt>{t('Categorie','Категория')}</dt><dd>{p.category}</dd></div><div><dt>{t('Mărimi','Размеры')}</dt><dd>{sizes.join(', ')}</dd></div><div><dt>{t('Parte','Сторона')}</dt><dd>{[...new Set(variants.map(v=>v.side))].join(', ')}</dd></div></dl></>}
     {tab==='sizes'&&<><h2>{t('Mărimi și variante','Размеры и варианты')}</h2><p>{t('Verificați mărimea potrivită conform recomandărilor specialistului și instrucțiunilor produsului.','Сверьте размер с рекомендациями специалиста и инструкцией к изделию.')}</p><div className="ort-detail-sizes-table"><span>{t('Mărimi disponibile','Доступные размеры')}</span><strong>{sizes.join(' · ')}</strong></div></>}
     {tab==='delivery'&&<><h2>{t('Livrare și retur','Доставка и возврат')}</h2><p>{t('Condițiile, costurile și termenul livrării se confirmă la procesarea comenzii.','Условия, стоимость и сроки доставки уточняются при обработке заказа.')}</p><Link to="/livrare-si-plata">{t('Mai multe informații','Подробнее')} <ArrowRight size={15}/></Link></>}
    </div></div><aside className="ort-detail-aside"><div className="ort-detail-help"><div className="ort-detail-help-icon"><Headphones size={35}/></div><h3>{t('Ai nevoie de ajutor?','Нужна помощь?')}</h3><p>{t('Te ajutăm să alegi produsul și mărimea potrivită.','Поможем выбрать изделие и размер.')}</p><Link to="/solicita-consultatie" className="button button-primary">{t('Solicită consultație','Запросить консультацию')} <ArrowRight size={16}/></Link></div><div className="ort-detail-aside-service"><ShieldCheck size={19}/>{t('Stocul se verifică la confirmarea comenzii','Наличие проверяется при подтверждении заказа')}</div><div className="ort-detail-aside-service"><Clock3 size={19}/>{t('Comandă online fără cont','Заказ без личного кабинета')}</div></aside></div>
   </>}
 </main>;
}
