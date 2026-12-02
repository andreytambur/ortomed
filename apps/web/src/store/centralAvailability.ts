import {useEffect,useState} from 'react';
import {products} from '../data/products';
/** DEMO ONLY. This snapshot is not transactional and is not shared between devices. */
type Item={id:string;stock?:number;active?:boolean;stockBySize?:Record<string,number>;stockByVariant?:Record<string,number>};
type Order={id:string;status:string;assignedWarehouseId?:string;centralShippedAt?:string;requestedSizes?:{id:string;size:string;qty:number}[]};
const ITEM_KEY='ortomed_admin_demo_items_v1';
const ORDER_KEY='ortomed_admin_demo_orders_v1';
export const STOCK_REFRESH_EVENT='ortomed-stock-refresh';
function readArray<T>(key:string):T[]{try{const x=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(x)?x:[]}catch{return []}}
export type VariantSide='Universal'|'Stâng'|'Drept';
export const SIDES:VariantSide[]=['Universal','Stâng','Drept'];
export function usesSide(sku:string){return ['ankle','knee','hand'].includes(products.find(p=>p.id===sku)?.category??'')}
export function splitStockVariant(text:string):{size:string;side:VariantSide}{
 const [raw,...parts]=text.split(' / ');const tail=parts.join(' / ').toLocaleLowerCase();
 const side:VariantSide=/stâng|лев/.test(tail)?'Stâng':/drept|прав/.test(tail)?'Drept':'Universal';
 return {size:raw.trim(),side};
}
export function stockVariantKey(size:string,side:VariantSide){return `${size}|${side}`}
export type StockIssue={id:string;size:string;needed:number;available:number;reason:string};
export type RequestedProduct={id:string;size:string;qty:number};
function variantPhysical(item:Item|undefined,sku:string,variant:string):{quantity:number;reason?:string}{
 if(!item)return {quantity:0,reason:'Produsul nu este înregistrat în gestiune'};
 if(item.active===false)return {quantity:0,reason:'Produs inactiv'};
 const {size,side}=splitStockVariant(variant),base=item.stockBySize?.[size];
 if(base===undefined)return {quantity:0,reason:'Stoc neconfigurat pentru această mărime'};
 if(!usesSide(sku))return {quantity:base};
 if(!item.stockByVariant)return {quantity:0,reason:'Repartizați stocul pe partea stângă, dreaptă și universală'};
 const allocated=SIDES.reduce((n,choice)=>n+(item.stockByVariant?.[stockVariantKey(size,choice)]??0),0);
 if(allocated!==base)return {quantity:0,reason:'Stocul pe părți nu corespunde stocului pe mărimi: verificați inventarul'};
 const stock=item.stockByVariant[stockVariantKey(size,side)];
 return stock===undefined?{quantity:0,reason:'Varianta nu este configurată'}:{quantity:stock};
}
function matchingReservation(orders:Order[],id:string,variant:string,excludeOrderId?:string){
 const target=splitStockVariant(variant),specific=variant.includes(' / ');
 return orders.reduce((n,o)=>n+(o.id===excludeOrderId||o.status!=='processing'||o.assignedWarehouseId||o.centralShippedAt?0:
 (o.requestedSizes??[]).reduce((total,row)=>{
  if(row.id!==id)return total;
  const requested=splitStockVariant(row.size);
  return total+(target.size===requested.size&&(!usesSide(id)||!specific||target.side===requested.side)?row.qty:0);
 },0)),0);
}
export function freeCentralQuantity(id:string,variant:string,excludeOrderId?:string){
 const item=readArray<Item>(ITEM_KEY).find(x=>x.id===id);
 const physical=variantPhysical(item,id,variant);
 return physical.reason?0:Math.max(0,physical.quantity-matchingReservation(readArray<Order>(ORDER_KEY),id,variant,excludeOrderId));
}
export function checkCentralStock(lines:RequestedProduct[],excludeOrderId?:string){
 const items=readArray<Item>(ITEM_KEY),orders=readArray<Order>(ORDER_KEY);
 const counts=new Map<string,RequestedProduct>();
 for(const row of lines){const {size,side}=splitStockVariant(row.size);const variant=usesSide(row.id)?`${size} / ${side}`:size;const key=`${row.id}|${variant}`;const old=counts.get(key);counts.set(key,{id:row.id,size:variant,qty:(old?.qty??0)+row.qty})}
 const issues:StockIssue[]=[];
 for(const line of counts.values()){
  const item=items.find(i=>i.id===line.id),physical=variantPhysical(item,line.id,line.size);
  const available=physical.reason?0:Math.max(0,physical.quantity-matchingReservation(orders,line.id,line.size,excludeOrderId));
  if(physical.reason||available<line.qty)issues.push({id:line.id,size:line.size,needed:line.qty,available,reason:physical.reason??'Stoc insuficient'});
 }
 return {ok:issues.length===0,issues};
}
export function availableSizes(id:string,sizes:string[]){const items=readArray<Item>(ITEM_KEY),item=items.find(x=>x.id===id);return sizes.map(size=>({size,available:usesSide(id)?SIDES.reduce((sum,side)=>sum+freeCentralQuantity(id,`${size} / ${side}`),0):freeCentralQuantity(id,size),configured:usesSide(id)?SIDES.some(side=>variantPhysical(item,id,`${size} / ${side}`).reason===undefined):variantPhysical(item,id,size).reason===undefined}))}
export function freeAnySideQuantity(id:string,size:string){return usesSide(id)?SIDES.reduce((n,side)=>n+freeCentralQuantity(id,`${size} / ${side}`),0):freeCentralQuantity(id,size)}
export function useCentralStockVersion(){const [v,setV]=useState(0);useEffect(()=>{const update=()=>setV(n=>n+1);window.addEventListener('storage',update);window.addEventListener(STOCK_REFRESH_EVENT,update);window.addEventListener('ortomed-catalog-updated',update);window.addEventListener('focus',update);const timer=window.setInterval(update,10000);return ()=>{window.removeEventListener('storage',update);window.removeEventListener(STOCK_REFRESH_EVENT,update);window.removeEventListener('ortomed-catalog-updated',update);window.removeEventListener('focus',update);window.clearInterval(timer)}},[]);return v}
