import {useEffect,useMemo,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {ArrowRight,BookOpen,CheckCircle2,ChevronDown,ChevronRight,Info,PackageSearch,Ruler,ShieldAlert,Stethoscope} from 'lucide-react';
import {categories,products,formatPrice,type Product} from '../data/products';
import './CategoryGuide.css';
import {readGuide,GUIDE_EVENT} from '../data/guideContent';
type Copy={ro:string;ru:string};
type Profile={intro:Copy;types:Copy[];measure:Copy[];use:Copy[];faq:[Copy,Copy][]};
const C=(ro:string,ru:string):Copy=>({ro,ru});
const defaultFaq:[Copy,Copy][]=[
 [C('Cum aleg mărimea?','Как выбрать размер?'),C('Folosește tabelul de mărimi al producătorului pentru modelul exact.','Используйте таблицу размеров производителя для конкретной модели.')],
 [C('Pot alege doar după fotografie?','Можно выбирать только по фотографии?'),C('Nu. Verifică SKU, caracteristicile și indicațiile produsului.','Нет. Проверьте SKU, характеристики и назначение изделия.')],
 [C('Cât timp se poartă produsul?','Как долго носить изделие?'),C('Durata depinde de tipul produsului și de recomandarea specialistului.','Продолжительность зависит от вида изделия и рекомендаций специалиста.')],
];
export const base:Profile={intro:C('Descoperă particularitățile categoriei, verifică mărimea și instrucțiunile de utilizare.', 'Изучите особенности категории, выбор размера и правила применения.'),types:[C('Verifică nivelul de susținere și construcția produsului.','Проверьте степень поддержки и конструкцию изделия.'),C('Compară variantele după scop și caracteristici.','Сравните модели по назначению и характеристикам.'),C('Alege modelul recomandat de specialist, dacă ai indicație.','При наличии назначения выбирайте рекомендованную специалистом модель.')],measure:[C('Identifică produsul după nume sau SKU.','Найдите изделие по названию или SKU.'),C('Urmează punctele de măsurare din tabelul producătorului.','Измерьте в точках, указанных в таблице производителя.'),C('Compară măsurătorile cu mărimile disponibile.','Сверьте измерения с доступными размерами.')],use:[C('Citește instrucțiunile înainte de utilizare.','Изучите инструкцию перед использованием.'),C('Verifică ajustarea și confortul produsului.','Проверьте посадку и комфорт.'),C('Oprește utilizarea dacă apar durere, amorțeală sau iritații persistente.','Прекратите использование при боли, онемении или стойком раздражении.')],faq:defaultFaq};
export const profiles:Record<string,Profile>={
 ankle:{intro:C('Ortezele pentru gleznă pot oferi compresie, susținere sau imobilizare, în funcție de construcție.','Голеностопные ортезы могут обеспечивать компрессию, поддержку или иммобилизацию в зависимости от конструкции.'),types:[C('Modele elastice: compresie și susținere ușoară.','Эластичные модели: компрессия и лёгкая поддержка.'),C('Modele cu benzi sau stabilizatori: fixare suplimentară.','Модели с ремнями и стабилизаторами: дополнительная фиксация.'),C('Walking boot și orteze rigide: utilizare numai conform indicației.','Жёсткие ботинки и ортезы: использование по назначению специалиста.')],measure:[C('Verifică dacă modelul cere circumferința gleznei, a gambei sau lungimea piciorului.','Проверьте, какие размеры нужны: окружность голеностопа, голени или длина стопы.'),...base.measure.slice(1)],use:[C('Poziționează călcâiul și benzile conform instrucțiunilor.','Расположите пятку и ремни согласно инструкции.'),C('Nu strânge excesiv și verifică pielea după purtare.','Не затягивайте слишком туго; проверяйте кожу.'),C('La ortezele rigide, urmați indicațiile medicului pentru mers și durată.','Для жёстких ортезов соблюдайте предписанный режим ходьбы и ношения.')],faq:defaultFaq},
 hand:{intro:C('Ortezele pentru mână, încheietură, degete sau cot diferă prin zona fixată și gradul de mobilitate.','Ортезы для кисти, запястья, пальцев и локтя отличаются областью фиксации и допустимой подвижностью.'),types:[C('Suport elastic pentru încheietură.','Эластичная поддержка запястья.'),C('Orteză cu atelă sau stabilizare.','Ортез с шиной или стабилизатором.'),C('Fixator de deget / cot, conform modelului.','Фиксатор пальца или локтя в зависимости от модели.')],measure:[C('Măsoară circumferința încheieturii sau dimensiunea mâinii conform tabelului.','Измерьте окружность запястья или размеры кисти по таблице.'),C('Verifică dacă modelul este pentru mâna stângă sau dreaptă.','Уточните, предназначена ли модель для левой или правой руки.'),base.measure[2]],use:[C('Poziționează corect degetul mare și elementele rigide.','Правильно расположите большой палец и жёсткие элементы.'),...base.use.slice(1)],faq:defaultFaq},
 back:{intro:C('Corsetele, centurile lombare și corectoarele de postură au construcții și scopuri diferite.','Корсеты, поясничные бандажи и корректоры осанки отличаются конструкцией и назначением.'),types:[C('Centuri elastice pentru susținere.','Эластичные поддерживающие пояса.'),C('Corsete cu întărituri pentru stabilizare.','Корсеты с рёбрами жёсткости для стабилизации.'),C('Corectoare de postură pentru utilizări specifice.','Корректоры осанки для конкретных задач.')],measure:[C('Măsoară talia sau circumferința șoldurilor în punctele indicate.','Измерьте талию или бёдра в точках, указанных производителем.'),...base.measure.slice(1)],use:[C('Ajustează benzile uniform, fără compresie excesivă.','Затягивайте ремни равномерно, без избыточного сдавливания.'),...base.use.slice(1)],faq:defaultFaq},
 compression:{intro:C('Ciorapii compresivi au clase, lungimi și forme diferite. Clasa de compresie medicală se alege conform recomandării specialistului.','Компрессионный трикотаж различается классом компрессии, длиной и типом носка. Медицинский класс компрессии подбирают по назначению специалиста.'),types:[C('Ciorapi până la genunchi sau coapsă.','Гольфы и чулки до бедра.'),C('Vârf deschis sau închis.','Открытый или закрытый носок.'),C('Clase de compresie: urmează recomandarea medicală, nu doar numărul.','Классы компрессии: выбирайте по рекомендации, а не только по номеру.')],measure:[C('Măsoară dimineața, conform diagramei producătorului, glezna, gamba și, dacă este necesar, coapsa.','Измеряйте утром по схеме производителя: голеностоп, голень, при необходимости бедро.'),C('Verifică lungimea piciorului și circumferințele cerute pentru model.','Проверьте длину ноги и все окружности, требуемые моделью.'),base.measure[2]],use:[C('Îmbracă produsul uniform, fără cute sau răsuciri.','Надевайте изделие равномерно, без складок и перекручивания.'),C('Respectă instrucțiunile de spălare și înlocuire.','Соблюдайте инструкции по стирке и замене.'),C('Nu alege compresie medicală fără indicație dacă există probleme circulatorii.','При нарушениях кровообращения не выбирайте медицинскую компрессию самостоятельно.')],faq:[[C('Pot alege singur clasa de compresie?','Можно самостоятельно выбрать класс компрессии?'),C('Clasa medicală trebuie stabilită în funcție de situația clinică de către specialist.','Медицинский класс компрессии должен определять специалист с учётом состояния пациента.')],...defaultFaq.slice(0,2)]},
 insoles:{intro:C('Branțurile ortopedice se diferențiază prin mărime, material, susținerea arcului și compatibilitatea cu încălțămintea.','Ортопедические стельки отличаются размером, материалом, поддержкой свода и совместимостью с обувью.'),types:[C('Branțuri de susținere a arcului.','Стельки для поддержки свода стопы.'),C('Modele din gel, silicon sau piele.','Гелевые, силиконовые и кожаные модели.'),C('Modele pentru copii sau încălțăminte specifică.','Детские и специальные модели для определённой обуви.')],measure:[C('Verifică lungimea piciorului și mărimea pantofului.','Проверьте длину стопы и размер обуви.'),C('Compară forma tălpii cu spațiul disponibil în pantof.','Сверьте форму стельки с внутренним пространством обуви.'),base.measure[2]],use:[C('Așază branțul conform instrucțiunilor și verifică dacă încape fără îndoire.','Вставьте стельку по инструкции, убедитесь, что она не сгибается.'),C('Monitorizează confortul și eventualele puncte de presiune.','Следите за комфортом и точками давления.'),base.use[2]],faq:defaultFaq},
 reabilitare:{...base,intro:C('Accesoriile de reabilitare trebuie folosite conform planului recomandat de specialist.','Реабилитационные изделия следует применять согласно плану, рекомендованному специалистом.'),types:[C('Accesorii de mobilitate și sprijin.','Средства передвижения и опоры.'),C('Echipamente pentru exerciții ghidate.','Оборудование для упражнений по программе специалиста.'),C('Instrumente și accesorii pentru recuperare.','Инструменты и аксессуары для реабилитации.')],use:[C('Respectă instrucțiunile de siguranță și limita de sarcină.','Соблюдайте инструкцию по безопасности и допустимую нагрузку.'),C('Exercițiile și intensitatea se stabilesc cu specialistul.','Упражнения и нагрузку согласуйте со специалистом.'),C('Oprește exercițiul la durere sau amețeală.','Остановите упражнение при боли или головокружении.')]}
};
const tr=(c:Copy,ru:boolean)=>ru?c.ru:c.ro;
export default function CategoryGuide({forcedCategoryId}:{forcedCategoryId?:string}={}){
 const {categoryId:paramId}=useParams();
 const categoryId=forcedCategoryId??paramId;
 const {i18n}=useTranslation();
 const ru=i18n.language.toLowerCase().startsWith('ru');
 const [version,setVersion]=useState(0);
 const [open,setOpen]=useState<number|null>(0);
 const [tab,setTab]=useState<'types'|'measure'|'use'>('types');
 useEffect(()=>{
  const fn=()=>setVersion(v=>v+1);
  window.addEventListener('ortomed-categories-updated',fn);
  window.addEventListener('ortomed-catalog-updated',fn);
  window.addEventListener(GUIDE_EVENT,fn);
  return()=>{
   window.removeEventListener('ortomed-categories-updated',fn);
   window.removeEventListener('ortomed-catalog-updated',fn);
   window.removeEventListener(GUIDE_EVENT,fn);
  };
 },[]);
 const category=useMemo(()=>categories.find(c=>c.id===categoryId),[categoryId,version]);
 const items=useMemo(()=>products.filter(p=>p.category===categoryId),[categoryId,version]);
 const custom=categoryId?readGuide(categoryId):undefined;
 const profile:Profile=custom?{intro:custom.intro,types:custom.types,measure:custom.measure,use:custom.use,faq:custom.faq}:categoryId&&profiles[categoryId]||base;
 const heroImage=custom?.heroImage||category?.image||'/ortomed/images/product-1.webp';
 const heading=custom?.title||{ro:category?.ro||'',ru:category?.ru||''};
 const activeItems=tab==='types'?profile.types:tab==='measure'?profile.measure:profile.use;
 const tabTitle=tab==='types'?(ru?'Какие варианты бывают':'Ce tipuri există'):tab==='measure'?(ru?'Как подобрать размер':'Cum alegi mărimea'):(ru?'Как пользоваться':'Cum se utilizează');
 if(!category)return <main className="opgh opgh-notfound"><h1>{ru?'Категория не найдена':'Categoria nu a fost găsită'}</h1><Link className="opgh-primary" to="/ghid-pacient">{ru?'Все руководства':'Toate ghidurile'} <ArrowRight size={18}/></Link></main>;
 const topProduct=items[0];
 return <main className="opgh">
  <div className="opgh-shell">
   <nav aria-label="Breadcrumb" className="opgh-breadcrumb"><Link to="/">{ru?'Главная':'Acasă'}</Link><ChevronRight size={14}/><Link to="/ghid-pacient">{ru?'Гид пациента':'Ghidul pacientului'}</Link><ChevronRight size={14}/><span>{tr(heading,ru)}</span></nav>
   <section className="opgh-hero" aria-labelledby="opgh-title">
    <div className="opgh-hero-copy">
     <div className="opgh-eyebrow"><BookOpen size={15}/>{ru?'ГИД ORTOMED':'GHID ORTOMED'} <span className="opgh-dot"/> {ru?'Практические советы':'Sfaturi practice'}</div>
     <h1 id="opgh-title">{tr(heading,ru)}</h1>
     <p>{tr(profile.intro,ru)}</p>
     <div className="opgh-hero-actions"><a className="opgh-primary" href="#ghid">{ru?'Читать руководство':'Citește ghidul'}<ArrowRight size={17}/></a><a className="opgh-link-button" href="#produse">{ru?'Смотреть товары':'Vezi produsele'}<ChevronRight size={17}/></a></div>
     <div className="opgh-hero-meta"><span><CheckCircle2 size={15}/>{ru?'Подбор по модели':'Alegere pe model'}</span><span><Ruler size={15}/>{ru?'Правильный размер':'Mărimea corectă'}</span></div>
    </div>
    <div className="opgh-hero-photo"><img src={heroImage} alt={tr(heading,ru)}/><span className="opgh-photo-stamp">ORTOMED <span>GUIDE</span></span></div>
   </section>
   <nav className="opgh-jump" aria-label={ru?'Разделы руководства':'Secțiunile ghidului'}><span>{ru?'На странице':'Pe această pagină'}</span><a href="#ghid">{ru?'Как выбрать':'Cum alegi'}</a><a href="#produse">{ru?'Товары':'Produse'}</a><a href="#intrebari">FAQ</a></nav>
   <section className="opgh-content" id="ghid">
    <div className="opgh-main">
     <div className="opgh-sectionhead"><span className="opgh-overline">01 / {ru?'КРАТКО И ПОНЯТНО':'PE SCURT ȘI CLAR'}</span><h2>{ru?'Что важно знать перед покупкой':'Ce trebuie să știi înainte de cumpărare'}</h2><p>{ru?'Выберите тему ниже — без длинных текстов и пустых карточек.':'Alege tema de mai jos pentru explicații clare, fără pași inutili.'}</p></div>
     <div className="opgh-tabs" role="tablist" aria-label={ru?'Тема руководства':'Subiectul ghidului'}>
      <button role="tab" aria-selected={tab==='types'} className={tab==='types'?'is-active':''} onClick={()=>setTab('types')}><BookOpen size={18}/>{ru?'Виды изделий':'Tipuri'}</button>
      <button role="tab" aria-selected={tab==='measure'} className={tab==='measure'?'is-active':''} onClick={()=>setTab('measure')}><Ruler size={18}/>{ru?'Выбор размера':'Mărime'}</button>
      <button role="tab" aria-selected={tab==='use'} className={tab==='use'?'is-active':''} onClick={()=>setTab('use')}><ShieldAlert size={18}/>{ru?'Использование':'Utilizare'}</button>
     </div>
     <div className="opgh-tab-body" role="tabpanel"><h3>{tabTitle}</h3><div className="opgh-points">{activeItems.map((item,i)=><div className="opgh-point" key={i}><span className="opgh-point-number">{String(i+1).padStart(2,'0')}</span><p>{tr(item,ru)}</p><CheckCircle2 size={17}/></div>)}</div></div>
     <div className="opgh-notice"><Info size={19}/><p>{tab==='measure'?(ru?'У каждого производителя собственная размерная сетка. Сверяйте измерения с выбранной моделью.':'Fiecare producător are propriul tabel de mărimi. Verifică măsurătorile pentru modelul ales.'):(ru?'Гид помогает сравнить изделия, но не заменяет рекомендации врача и инструкцию производителя.':'Ghidul ajută la compararea produselor, dar nu înlocuiește recomandarea medicală și instrucțiunile producătorului.')}</p></div>
    </div>
    <aside className="opgh-side">
     <div className="opgh-side-help"><span className="opgh-side-ico"><Stethoscope size={22}/></span><h3>{ru?'Не уверены, что выбрать?':'Nu știi ce să alegi?'}</h3><p>{ru?'Поможем сверить модель, размер и особенности изделия.':'Te ajutăm să verifici modelul, mărimea și caracteristicile.'}</p><Link to="/solicita-consultatie">{ru?'Получить консультацию':'Solicită consultație'}<ArrowRight size={16}/></Link></div>
     {topProduct&&<Link className="opgh-feature" to={'/produs/'+encodeURIComponent(topProduct.id)}><div className="opgh-feature-header">{ru?'Товар из категории':'Produs din categorie'}<ArrowRight size={17}/></div><div className="opgh-feature-inner"><img src={topProduct.image} alt={ru?topProduct.nameRu:topProduct.nameRo}/><div><span>SKU: {topProduct.id}</span><h4>{ru?topProduct.nameRu:topProduct.nameRo}</h4><b>{formatPrice(topProduct.price)}</b></div></div></Link>}
    </aside>
   </section>
   <section className="opgh-catalog" id="produse"><div className="opgh-section-title"><div><span className="opgh-overline">02 / ORTOMED</span><h2>{ru?'Подходящие товары':'Produse din această categorie'}</h2><p>{ru?'Актуальные названия и коды из каталога ORTOMED.':'Denumiri și coduri SKU din catalogul ORTOMED.'}</p></div><Link to={'/produse?category='+encodeURIComponent(category.id)}>{ru?'Весь ассортимент':'Vezi toate produsele'}<ArrowRight size={17}/></Link></div><div className="opgh-products">{items.length?items.slice(0,4).map((p:Product)=><Link key={p.id} className="opgh-product" to={'/produs/'+encodeURIComponent(p.id)}><img loading="lazy" src={p.image} alt={ru?p.nameRu:p.nameRo}/><div className="opgh-product-text"><span className="opgh-sku">SKU: {p.id}</span><h3>{ru?p.nameRu:p.nameRo}</h3><div className="opgh-product-bottom"><b>{formatPrice(p.price)}</b><span><ArrowRight size={17}/></span></div></div></Link>):<div className="opgh-empty"><PackageSearch size={28}/>{ru?'Товаров пока нет':'Momentan nu sunt produse'}</div>}</div></section>
   <section className="opgh-faq-section" id="intrebari"><div className="opgh-sectionhead"><span className="opgh-overline">03 / FAQ</span><h2>{ru?'Частые вопросы':'Întrebări frecvente'}</h2></div><div className="opgh-faq">{profile.faq.map(([q,a],i)=><div key={i} className={'opgh-faq-item '+(open===i?'is-open':'')}><button type="button" aria-expanded={open===i} onClick={()=>setOpen(open===i?null:i)}>{tr(q,ru)}<ChevronDown size={18}/></button>{open===i&&<p>{tr(a,ru)}</p>}</div>)}</div></section>
   <div className="opgh-last-cta"><div><strong>{ru?'Выберите изделие с уверенностью':'Alege produsul cu încredere'}</strong><p>{ru?'Сравните характеристики и уточните размер перед заказом.':'Compară caracteristicile și verifică mărimea înainte de comandă.'}</p></div><Link to="/solicita-consultatie">{ru?'Связаться с ORTOMED':'Contactează ORTOMED'}<ArrowRight size={17}/></Link></div>
   <p className="opgh-disclaimer">{ru?'Информация носит ознакомительный характер и не заменяет консультацию специалиста.':'Informațiile au caracter orientativ și nu înlocuiesc consultația specialistului.'}</p>
  </div>
 </main>;
}
