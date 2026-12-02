import {useEffect,useMemo,useState} from 'react';
import type {ChangeEvent} from 'react';
import {Link} from 'react-router-dom';
import {AlertTriangle,ArrowDown,ArrowRight,ArrowUp,BookOpen,Check,ChevronDown,Eye,ImagePlus,Info,Plus,RotateCcw,Ruler,Save,ShieldAlert,Trash2} from 'lucide-react';
import {categories,products,formatPrice} from '../data/products';
import {base,profiles} from './CategoryGuide';
import {readGuide,readGuideHome,saveGuide,saveGuideHome,resetGuide,resetGuideHome} from '../data/guideContent';
import type {GuideCopy,GuideFaq,GuideOverride,GuideHomeSettings} from '../data/guideContent';
import './GuideEditor.css';

type Props={onChange?:(action:string,details:string)=>void};
type Section='types'|'measure'|'use';
const sections:{key:Section;ro:string;ru:string;icon:typeof BookOpen}[]=[
 {key:'types',ro:'Tipuri de produse',ru:'Виды изделий',icon:BookOpen},
 {key:'measure',ro:'Alegerea mărimii',ru:'Подбор размера',icon:Ruler},
 {key:'use',ro:'Utilizare și siguranță',ru:'Использование',icon:ShieldAlert},
];
const clone=<T,>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
const blank=():GuideCopy=>({ro:'',ru:''});
const defaults:GuideHomeSettings={title:{ro:'Ghidul pacientului',ru:'Гид пациента'},eyebrow:{ro:'Informație, orientare, alegerea corectă',ru:'Информация, рекомендации, правильный выбор'},intro:{ro:'Identifică rapid produsele ortopedice potrivite, în funcție de zona corpului, simptomele tale și nevoile zilnice.',ru:'Найдите ортопедические изделия по области тела, потребностям и рекомендации специалиста.'},heroImage:'/ortomed/guide/hero-anatomy-reference.webp'};
function fresh(id:string):GuideOverride{
 const profile=profiles[id]||base;
 const cat=categories.find(c=>c.id===id);
 return {title:{ro:cat?.ro||id,ru:cat?.ru||id},intro:clone(profile.intro),heroImage:cat?.image||'/ortomed/images/product-1.webp',types:clone(profile.types),measure:clone(profile.measure),use:clone(profile.use),faq:clone(profile.faq),updatedAt:''};
}
function CopyFields({label,value,onChange,small=false}:{label:string;value:GuideCopy;onChange:(v:GuideCopy)=>void;small?:boolean}){
 return <div className={'oge-copies '+(small?'oge-copies-small':'')}><h4>{label}</h4><div className="oge-two"><label>Română<textarea rows={small?2:3} value={value.ro} onChange={e=>onChange({...value,ro:e.target.value})}/></label><label>Русский<textarea rows={small?2:3} value={value.ru} onChange={e=>onChange({...value,ru:e.target.value})}/></label></div></div>;
}
async function compress(file:File):Promise<string>{
 if(file.size>2*1024*1024)throw Error('Fișierul depășește 2 MB.');
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Acceptăm doar JPG, PNG sau WebP.');
 const image=await new Promise<HTMLImageElement>((resolve,reject)=>{const url=URL.createObjectURL(file);const img=new Image();img.onload=()=>{URL.revokeObjectURL(url);resolve(img)};img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Imaginea nu poate fi citită.'))};img.src=url});
 const canvas=document.createElement('canvas');const ratio=Math.min(1,1300/image.width,900/image.height);
 canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Browserul nu poate procesa imaginea.');
 ctx.drawImage(image,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/webp',0.72);
}
function ImageField({url,onChange}:{url:string;onChange:(value:string)=>void}){
 const [error,setError]=useState('');
 const handle=async(e:ChangeEvent<HTMLInputElement>)=>{const file=e.target.files?.[0];if(!file)return;try{setError('');onChange(await compress(file))}catch(ex){setError(ex instanceof Error?ex.message:'Eroare imagine')}e.target.value=''};
 return <div className="oge-imagefield"><div className="oge-image-preview">{url?<img src={url} alt="Previzualizare" onError={e=>{e.currentTarget.style.visibility='hidden'}} onLoad={e=>{e.currentTarget.style.visibility='visible'}}/>:<div className="oge-empty-image"><ImagePlus size={32}/>Fără imagine</div>}</div><div className="oge-image-actions"><label className="oge-file"><ImagePlus size={17}/> Încarcă imagine (max. 2 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={handle}/></label><label>URL / cale existentă<input value={url.startsWith('data:')?'Imagine încărcată local':url} readOnly={url.startsWith('data:')} onChange={e=>onChange(e.target.value)}/></label><button className="oge-light" type="button" onClick={()=>onChange('')}>Elimină fotografia</button>{error&&<p className="oge-error">{error}</p>}</div></div>;
}
export default function GuideEditor({onChange}:Props){
 const [mode,setMode]=useState<'home'|'category'>('category');
 const [category,setCategory]=useState(categories[0]?.id||'knee');
 const [home,setHome]=useState<GuideHomeSettings>(()=>clone(readGuideHome()||defaults));
 const [draft,setDraft]=useState<GuideOverride>(()=>clone(readGuide(categories[0]?.id||'knee')||fresh(categories[0]?.id||'knee')));
 const [section,setSection]=useState<Section>('types');
 const [language,setLanguage]=useState<'ro'|'ru'>('ro');
 const [message,setMessage]=useState('');
 const [dirty,setDirty]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{const fn=()=>setRevision(n=>n+1);window.addEventListener('ortomed-categories-updated',fn);return()=>window.removeEventListener('ortomed-categories-updated',fn)},[]);
 const available=useMemo(()=>categories.slice(),[revision]);
 const related=useMemo(()=>products.filter(p=>p.category===category).slice(0,4),[category,revision]);
 const page=mode==='home'?'/ghid-pacient':category==='knee'?'/ghid-pacient/orteze-genunchi':'/ghid-pacient/categorie/'+encodeURIComponent(category);
 const askDiscard=()=>!dirty||window.confirm('Există modificări nesalvate. Continui fără salvare?');
 const selectMode=(next:'home'|'category')=>{if(next===mode||!askDiscard())return;setMode(next);setDirty(false);setMessage('');if(next==='home')setHome(clone(readGuideHome()||defaults));else setDraft(clone(readGuide(category)||fresh(category)))};
 const selectCategory=(id:string)=>{if(id===category||!askDiscard())return;setCategory(id);setDraft(clone(readGuide(id)||fresh(id)));setSection('types');setDirty(false);setMessage('')};
 const patch=<K extends keyof GuideOverride>(key:K,value:GuideOverride[K])=>{setDraft(p=>({...p,[key]:value}));setDirty(true);setMessage('')};
 const patchHome=<K extends keyof GuideHomeSettings>(key:K,value:GuideHomeSettings[K])=>{setHome(p=>({...p,[key]:value}));setDirty(true);setMessage('')};
 const editItem=(key:Section,index:number,value:GuideCopy)=>patch(key,draft[key].map((v,i)=>i===index?value:v));
 const swap=(key:Section,index:number,direction:-1|1)=>{const list=[...draft[key]];const target=index+direction;if(target<0||target>=list.length)return;[list[index],list[target]]=[list[target],list[index]];patch(key,list)};
 const save=()=>{
  setMessage('');
  if(mode==='home'){
   if(!home.title.ro.trim()||!home.title.ru.trim()||!home.intro.ro.trim()||!home.intro.ru.trim())return setMessage('Completează titlul și descrierea în ambele limbi.');
   if(!saveGuideHome(home))return setMessage('Nu există spațiu suficient în memoria browserului.');
   onChange?.('GUIDE_HOME_SAVE','Pagina principală a ghidului');
  }else{
   if(!draft.title.ro.trim()||!draft.title.ru.trim()||!draft.intro.ro.trim()||!draft.intro.ru.trim())return setMessage('Completează titlul și introducerea RO/RU.');
   if(!saveGuide(category,{...draft,updatedAt:new Date().toISOString()}))return setMessage('Spațiul local este insuficient. Încearcă o imagine mai mică.');
   onChange?.('GUIDE_CATEGORY_SAVE','Categoria '+category);
  }
  setDirty(false);setMessage('Salvat! Modificările apar în magazin pe acest browser (DEMO).');
 };
 const restore=()=>{if(!window.confirm('Restabilești conținutul inițial pentru această pagină?'))return;const ok=mode==='home'?resetGuideHome():resetGuide(category);if(!ok)return setMessage('Restabilirea nu a reușit.');if(mode==='home')setHome(clone(defaults));else setDraft(fresh(category));setDirty(false);onChange?.('GUIDE_RESET',mode==='home'?'Pagina principală':category);setMessage('Conținutul inițial a fost restaurat.')};
 
 return <section className="oge-panel">
  <header className="oge-heading"><div><span className="oge-overline">ORTOMED · CONTENT MANAGEMENT</span><h2>Ghidul pacientului — Editor</h2><p>Administrare adaptată la designul compact 08.30. Text RO/RU, imagini, cele trei taburi, întrebări și produse din catalog.</p></div><Link className="oge-link" to={page} target="_blank" rel="noopener noreferrer"><Eye size={18}/> Deschide pagina</Link></header>
  <div className="oge-switch"><button type="button" className={mode==='category'?'current':''} onClick={()=>selectMode('category')}>Ghid pe categorie</button><button type="button" className={mode==='home'?'current':''} onClick={()=>selectMode('home')}>Pagina principală</button></div>
  {mode==='category'&&<label className="oge-select">Categoria ghidului<select value={category} onChange={e=>selectCategory(e.target.value)}>{available.map(c=><option key={c.id} value={c.id}>{c.ro} · {c.ru}</option>)}</select></label>}
  <div className="oge-status"><span><Info size={17}/> {mode==='category'?'Pagina categoriei folosește trei taburi compacte + FAQ.':'Setările pentru pagina principală.'}</span><span className={dirty?'oge-unsaved':'oge-saved'}>{dirty?'● Modificări nesalvate':'✓ Fără modificări nesalvate'}</span></div>
  {mode==='home'?<div className="oge-body"><CopyFields label="Titlu principal" value={home.title} onChange={v=>patchHome('title',v)}/><CopyFields label="Descriere Hero" value={home.intro} onChange={v=>patchHome('intro',v)}/><CopyFields label="Text mic deasupra titlului" value={home.eyebrow} onChange={v=>patchHome('eyebrow',v)}/><h3>Imagine Hero</h3><p className="oge-hint"><AlertTriangle size={17}/> În cazul imaginii anatomice, schimbarea fotografiei poate afecta alinierea zonelor interactive.</p><ImageField url={home.heroImage} onChange={v=>patchHome('heroImage',v)}/></div>:
  <div className="oge-workspace">
   <div className="oge-form-area">
    <div className="oge-group"><div className="oge-group-heading"><span className="oge-index">01</span><div><h3>Antetul ghidului</h3><p>Titlul, introducerea și fotografia din zona superioară.</p></div></div><CopyFields label="Titlu categorie" value={draft.title} onChange={v=>patch('title',v)}/><CopyFields label="Descriere introductivă" value={draft.intro} onChange={v=>patch('intro',v)}/><ImageField key={category} url={draft.heroImage} onChange={v=>patch('heroImage',v)}/></div>
    <div className="oge-group"><div className="oge-group-heading"><span className="oge-index">02</span><div><h3>Cele trei taburi ale ghidului</h3><p>Textele de mai jos apar în panoul compact al etapei 08.30. Selectează fiecare tab.</p></div></div><div className="oge-content-tabs" role="tablist" aria-label="Editează secțiunea ghidului">{sections.map(s=><button type="button" role="tab" aria-selected={section===s.key} className={section===s.key?'active':''} key={s.key} onClick={()=>setSection(s.key)}><s.icon size={18}/>{s.ro}<span>{draft[s.key].length}</span></button>)}</div><div className="oge-tab-editor">{draft[section].map((item,i)=><div className="oge-repeat" key={i}><div className="oge-repeat-head"><b>{String(i+1).padStart(2,'0')} · {sections.find(s=>s.key===section)?.ro}</b><div className="oge-mini-actions"><button type="button" title="Mută sus" disabled={i===0} onClick={()=>swap(section,i,-1)}><ArrowUp size={16}/></button><button type="button" title="Mută jos" disabled={i===draft[section].length-1} onClick={()=>swap(section,i,1)}><ArrowDown size={16}/></button><button type="button" title="Șterge" onClick={()=>patch(section,draft[section].filter((_,j)=>j!==i))}><Trash2 size={16}/></button></div></div><CopyFields small label="Text afișat pacientului" value={item} onChange={v=>editItem(section,i,v)}/></div>)}<button type="button" className="oge-light oge-add" onClick={()=>patch(section,[...draft[section],blank()])}><Plus size={17}/> Adaugă un punct în acest tab</button></div></div>
    <div className="oge-group"><div className="oge-group-heading"><span className="oge-index">03</span><div><h3>Întrebări frecvente (FAQ)</h3><p>Apar sub produsele recomandate, într-o listă care se deschide la clic.</p></div></div>{draft.faq.map((faq,i)=><div key={i} className="oge-repeat"><div className="oge-repeat-head"><b>FAQ {String(i+1).padStart(2,'0')}</b><button className="oge-mini-delete" type="button" onClick={()=>patch('faq',draft.faq.filter((_,j)=>j!==i))}><Trash2 size={16}/> Șterge</button></div><CopyFields small label="Întrebare" value={faq[0]} onChange={v=>patch('faq',draft.faq.map((f,j)=>j===i?[v,f[1]] as GuideFaq:f))}/><CopyFields small label="Răspuns" value={faq[1]} onChange={v=>patch('faq',draft.faq.map((f,j)=>j===i?[f[0],v] as GuideFaq:f))}/></div>)}<button type="button" className="oge-light oge-add" onClick={()=>patch('faq',[...draft.faq,[blank(),blank()]])}><Plus size={17}/> Adaugă întrebare</button></div>
   </div>
   <aside className="oge-aside"><div className="oge-live"><div className="oge-live-heading"><div><Eye size={18}/> <strong>Previzualizare rapidă</strong></div><div className="oge-language"><button className={language==='ro'?'active':''} onClick={()=>setLanguage('ro')}>RO</button><button className={language==='ru'?'active':''} onClick={()=>setLanguage('ru')}>RU</button></div></div><div className="oge-preview-hero">{draft.heroImage&&<img src={draft.heroImage} alt=""/>}<div><small>GHID ORTOMED</small><h3>{draft.title[language]}</h3><p>{draft.intro[language]}</p></div></div><div className="oge-preview-tabs">{sections.map(s=><button className={section===s.key?'active':''} onClick={()=>setSection(s.key)} key={s.key}>{s[language]}</button>)}</div><div className="oge-preview-points">{draft[section].map((v,i)=><p key={i}><span>{String(i+1).padStart(2,'0')}</span>{v[language]||'—'}</p>)}</div><div className="oge-preview-faq"><strong>FAQ ({draft.faq.length})</strong>{draft.faq.slice(0,3).map((f,i)=><div key={i}>{f[0][language]} <ChevronDown size={14}/></div>)}</div><div className="oge-preview-note"><Info size={15}/> Previzualizarea de aici este schematică. Deschide pagina pentru designul complet.</div></div><div className="oge-related"><strong>Produse conectate automat</strong><p>Aceste produse sunt selectate din categoria catalogului, după SKU.</p>{related.length?related.map(p=><div className="oge-related-row" key={p.id}><img src={p.image} alt=""/><div><span>{p.id}</span><strong>{language==='ru'?p.nameRu:p.nameRo}</strong><small>{formatPrice(p.price)}</small></div></div>):<p>Categoria nu conține produse.</p>}<Link to={'/produse?category='+encodeURIComponent(category)} target="_blank" rel="noopener noreferrer">Vezi categoria <ArrowRight size={15}/></Link></div></aside>
  </div>}
  <div className="oge-hint oge-bottom-hint"><AlertTriangle size={17}/> Verifică recomandările medicale înainte de publicare. Stocarea este doar în browser (DEMO); nu există publicare pe server sau sincronizare între dispozitive.</div>
  {mode==='home'&&<div className="oge-mini-home-preview"><BookOpen size={20}/><div><strong>Previzualizare pagina principală</strong><h3>{home.title.ro}</h3><p>{home.intro.ro}</p></div></div>}
  {message&&<div className="oge-notice" role="status"><Check size={17}/>{message}</div>}
  <footer className="oge-actions"><button type="button" className="oge-light" onClick={restore}><RotateCcw size={16}/> Restabilește originalul</button><Link className="oge-light" to={page} target="_blank" rel="noopener noreferrer"><Eye size={17}/> Vezi pagina</Link><button type="button" className="oge-primary" onClick={save}><Save size={18}/> Salvează modificările</button></footer>
 </section>;
}
