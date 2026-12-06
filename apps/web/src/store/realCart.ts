import {create} from 'zustand';
import {persist} from 'zustand/middleware';
export type CartLine={variantId:string;quantity:number};
type CartState={lines:CartLine[];add:(variantId:string,limit:number)=>boolean;setLines:(lines:CartLine[]|((old:CartLine[])=>CartLine[]))=>void;clear:()=>void};
export const useRealCart=create<CartState>()(persist((set,get)=>({
 lines:[],
 add:(variantId,limit)=>{if(!variantId||limit<1)return false;const lines=get().lines;const old=lines.find(x=>x.variantId===variantId);if(old&&old.quantity>=Math.min(limit,100))return false;
  set({lines:old?lines.map(x=>x.variantId===variantId?{...x,quantity:x.quantity+1}:x):[...lines,{variantId,quantity:1}]});return true;},
 setLines:(next)=>set(state=>({lines:typeof next==='function'?next(state.lines):next})),
 clear:()=>set({lines:[]})
}),{name:'ortomed-real-cart-v1',partialize:state=>({lines:state.lines})}));
