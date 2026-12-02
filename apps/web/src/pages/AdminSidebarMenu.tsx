import {useState} from 'react';
import type {ComponentType} from 'react';
import {ChevronDown,ChevronRight} from 'lucide-react';
import './AdminSidebarMenu.css';

type NavigationItem={id:string;label:string;icon:ComponentType<{size?:number}>};
type Group={id:string;title:string;items:string[]};
const GROUPS:Group[]=[
 {id:'home',title:'ACASĂ',items:['overview']},
 {id:'sales',title:'VÂNZĂRI ȘI COMENZI',items:['orders','branchops','customers']},
 {id:'stock',title:'STOCURI ȘI LOGISTICĂ',items:['central','movements','warehouses']},
 {id:'partners',title:'PARTENERI ȘI CONSIGNAȚIE',items:['partners','consignment','medici']},
 {id:'reports',title:'FINANȚE ȘI RAPOARTE',items:['finance','reports']},
 {id:'catalog',title:'CATALOG ȘI CONȚINUT',items:['products','categories','banners','guideeditor','blogeditor']},
 {id:'system',title:'ADMINISTRARE',items:['audit','settings']}
];

type Props={items:NavigationItem[];active:string;onSelect:(id:string)=>void;orderCount:number};
export default function AdminSidebarMenu({items,active,onSelect,orderCount}:Props){
 const [expanded,setExpanded]=useState<Record<string,boolean>>({home:true,sales:true,stock:true,partners:false,reports:false,catalog:false,system:false});
 const available=new Map(items.map(item=>[item.id,item]));
 return <nav className="oa-guided-nav" aria-label="Administrare">
  {GROUPS.map(group=>{
   const links=group.items.map(id=>available.get(id)).filter((v):v is NavigationItem=>Boolean(v));
   if(!links.length)return null;
   const hasActive=links.some(link=>link.id===active);
   const isOpen=Boolean(expanded[group.id]||hasActive);
   const groupOrders=links.some(link=>link.id==='orders')?orderCount:0;
   return <section className="oa-guided-group" key={group.id}>
    <button type="button" className="oa-guided-heading" aria-expanded={isOpen} onClick={()=>setExpanded(old=>({...old,[group.id]:!isOpen}))}>
     <span>{group.title}</span>
     {groupOrders>0&&<span className="oa-guided-group-counter" aria-label={`${groupOrders} comenzi active`}>{groupOrders>99?'99+':groupOrders}</span>}
     {isOpen?<ChevronDown size={15}/>:<ChevronRight size={15}/>}
    </button>
    {isOpen&&<div className="oa-guided-links">{links.map(item=>{
     const Icon=item.icon;
     return <button type="button" key={item.id} className={'oa-menu-item '+(active===item.id?'selected':'')} aria-current={active===item.id?'page':undefined} onClick={()=>onSelect(item.id)}>
      <Icon size={19}/><span className="oa-menu-label">{item.label}</span>
      {item.id==='orders'&&orderCount>0&&<span className="oa-order-nav-count" aria-label={`${orderCount} comenzi de procesat`}>{orderCount>99?'99+':orderCount}</span>}
     </button>
    })}</div>}
   </section>
  })}
 </nav>;
}
