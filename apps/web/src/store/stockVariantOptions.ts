import {usesSide,SIDES,splitStockVariant,stockVariantKey} from './centralAvailability';
export {usesSide,SIDES,splitStockVariant,stockVariantKey};
/** Variant labels are stored as e.g. `M / Stâng`; legacy `M` is not assigned a side. */
export function variantOptions(sku:string,sizes:string[]):string[]{return usesSide(sku)?sizes.flatMap(size=>SIDES.map(side=>`${size} / ${side}`)):sizes;}
export function isSpecificVariant(sku:string,variant:string){return !usesSide(sku)||variant.includes(' / ');}
export function variantPhysical(item:{stockBySize?:Record<string,number>;stockByVariant?:Record<string,number>}|undefined,sku:string,variant:string):number{
 const {size,side}=splitStockVariant(variant);
 if(!usesSide(sku))return item?.stockBySize?.[size]??0;
 if(!variant.includes(' / ')||!item?.stockByVariant||item.stockBySize?.[size]===undefined)return 0;
 const allocated=SIDES.reduce((n,v)=>n+(item.stockByVariant?.[stockVariantKey(size,v)]??0),0);
 if(allocated!==item.stockBySize[size])return 0;
 return item.stockByVariant[stockVariantKey(size,side)]??0;
}
