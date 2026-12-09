// ORTOMED 08.61.1. First-party attribution identifier, no personal data.
const KEY='ortomed_partner_referral_v1';
const MAX_AGE_MS=30*24*60*60*1000;
type Saved={slug:string;at:number};
const reported=new Set<string>();
const apiOrigin=(import.meta.env.VITE_API_ORIGIN||'http://localhost:8787').replace(/\/$/,'');
const valid=(v:string)=>/^[a-z0-9][a-z0-9-]{2,63}$/.test(v);
export function captureReferral(search:string){
 try{
  const raw=new URLSearchParams(search).get('ref');
  if(raw===null)return;
  const slug=raw.trim().toLowerCase();
  if(!valid(slug))return;
  if(!reported.has(slug)){
   reported.add(slug);
   void fetch(`${apiOrigin}/api/public/referral-visit`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slug}),credentials:'omit',keepalive:true}).catch(()=>{});
  }
  const value:Saved={slug,at:Date.now()};
  localStorage.setItem(KEY,JSON.stringify(value));
 }catch{/* storage may be blocked */}
}
export function currentReferral():string{
 try{
  const text=localStorage.getItem(KEY);if(!text)return '';
  const item=JSON.parse(text) as Partial<Saved>;
  if(typeof item.slug!=='string'||!valid(item.slug)||typeof item.at!=='number'||Date.now()-item.at>MAX_AGE_MS||item.at>Date.now()+60000){localStorage.removeItem(KEY);return ''}
  return item.slug;
 }catch{return ''}
}
export function clearReferral(){try{localStorage.removeItem(KEY)}catch{}}
