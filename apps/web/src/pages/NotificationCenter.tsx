import {useState} from 'react';
import {Bell,CheckCheck,FileText,X} from 'lucide-react';
import './NotificationCenter.css';

export type AlertAudience='admin'|`warehouse:${string}`|`partner:${string}`;
export type OrtomedAlert={id:string;at:string;audience:AlertAudience;title:string;message:string;documentId?:string;location?:'consignment'|'warehouses'|'orders'|'branchops';read:boolean};
type Props={alerts:OrtomedAlert[];onRead:(ids:string[])=>void;onOpen:(a:OrtomedAlert)=>void;preview?:boolean};
export default function NotificationCenter({alerts,onRead,onOpen,preview=false}:Props){
 const [open,setOpen]=useState(false);
 const unseen=alerts.filter(x=>!x.read).length;
 return <div className="on-center">
  <button type="button" className="on-bell" aria-label={'Notificări, '+unseen+' necitite'} aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Bell size={21}/>{unseen>0&&<span className="on-count">{unseen>99?'99+':unseen}</span>}</button>
  {open&&<div className="on-dropdown" role="region" aria-label="Notificări ORTOMED">
    <div className="on-head"><div><strong>Notificări {preview?'(previzualizare)':''}</strong><small>{unseen} necitite · în acest browser</small></div><button type="button" aria-label="Închide" onClick={()=>setOpen(false)}><X size={18}/></button></div>
    {alerts.length>0&&<button type="button" className="on-markall" onClick={()=>onRead(alerts.map(x=>x.id))}><CheckCheck size={16}/> Marchează toate ca citite</button>}
    <div className="on-feed">{alerts.length===0?<p className="on-empty">Nu există notificări pentru acest cont.</p>:alerts.slice(0,70).map(a=><div key={a.id} className={'on-item '+(!a.read?'on-unread':'')}>
      <div className="on-item-top"><strong>{a.title}</strong><time>{new Date(a.at).toLocaleString('ro-MD')}</time></div>
      <p>{a.message}</p><div className="on-item-actions">{a.documentId&&<button type="button" onClick={()=>{onRead([a.id]);onOpen(a);setOpen(false)}}><FileText size={14}/> Document {a.documentId}</button>}{!a.read&&<button type="button" onClick={()=>onRead([a.id])}>Marchează citit</button>}</div>
    </div>)}</div>
    <p className="on-demo">DEMO: notificări locale; nu sunt trimise către alte calculatoare sau conturi reale.</p>
  </div>}
 </div>
}
