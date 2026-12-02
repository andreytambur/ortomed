// Browser-only demonstration bridge. Never use for real orders or personal data.
export const CHECKOUT_DEMO_EVENT='ortomed:demo-checkout-order';
const STORAGE_KEY='ortomed_demo_checkout_orders_v1';
export type CheckoutDemoOrder={id:string;createdAt:string;buyerType:'person'|'company';total:number;lines:{id:string;size:string;qty:number;unit:number}[]};
export function readCheckoutDemoOrders():CheckoutDemoOrder[]{
 try{const input=JSON.parse(localStorage.getItem(STORAGE_KEY)??'[]') as unknown;return Array.isArray(input)?input.filter((o):o is CheckoutDemoOrder=>Boolean(o&&typeof o==='object'&&'id' in o&&typeof o.id==='string'&&'lines' in o&&Array.isArray(o.lines))).slice(0,200):[];}catch{return []}
}
export function addCheckoutDemoOrder(input:Pick<CheckoutDemoOrder,'buyerType'|'total'|'lines'>):string{
 const id='WEB-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
 const data:CheckoutDemoOrder={id,createdAt:new Date().toISOString(),buyerType:input.buyerType,total:input.total,lines:input.lines};
 try{localStorage.setItem(STORAGE_KEY,JSON.stringify([data,...readCheckoutDemoOrders()].slice(0,200)));window.dispatchEvent(new Event(CHECKOUT_DEMO_EVENT))}catch{/* demo storage disabled */}
 return id;
}
