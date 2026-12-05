import { createHash } from 'node:crypto';
const skuPattern=/^[A-Z0-9][A-Z0-9_./-]{0,63}$/;
const sizePattern=/^[A-Z0-9][A-Z0-9_./-]{0,31}$/;
const codePattern=/^[A-Z0-9_]{2,32}$/;
const allowedSides=new Set(['STANG','DREPT','UNIVERSAL','NESPECIFICAT']);
const fail=message=>{throw Object.assign(new Error(message),{status:400});};
const norm=v=>typeof v==='string'?v.trim().toUpperCase():'';
export function normalizeWarehouseLines(input){
 if(!Array.isArray(input)||input.length<1||input.length>100)fail('Documentul trebuie să conțină 1–100 poziții.');
 const map=new Map();
 for(const x of input){
  const sku=norm(x?.sku),size=norm(x?.size),side=norm(x?.side);
  const quantity=x?.quantity;
  if(!skuPattern.test(sku)||!sizePattern.test(size)||!allowedSides.has(side)||!Number.isSafeInteger(quantity)||quantity<1||quantity>10000)
   fail('SKU, mărime, parte sau cantitate invalidă.');
  const key=JSON.stringify([sku,size,side]);
  const sum=(map.get(key)?.quantity||0)+quantity;
  if(sum>10000)fail(`Cantitate prea mare: ${sku} / ${size} / ${side}`);
  map.set(key,{sku,size,side,quantity:sum});
 }
 return [...map.values()].sort((a,b)=>a.sku.localeCompare(b.sku)||a.size.localeCompare(b.size)||a.side.localeCompare(b.side));
}
export function normalizeWarehouseRequest(data){
 if(!data||!['receipt','transfer','return','sale'].includes(data.operation))fail('Tip de document invalid.');
 const operation=data.operation;
 const source=norm(data.source||'');const destination=norm(data.destination||'');
 if(source&&!codePattern.test(source))fail('Sursă invalidă.');
 if(destination&&!codePattern.test(destination))fail('Destinație invalidă.');
 if(operation==='receipt'&&(source||!destination))fail('Recepția necesită numai destinația.');
 if(operation==='sale'&&(!source||destination))fail('Vânzarea necesită numai sursa.');
 if(['transfer','return'].includes(operation)&&(!source||!destination||source===destination))fail('Transferul necesită sursă și destinație diferite.');
 const lines=normalizeWarehouseLines(data.lines);
 const note=typeof data.note==='string'?data.note.trim():'';
 if(note.length>500)fail('Nota este prea lungă.');
 return {operation,source:source||null,destination:destination||null,lines,note};
}
export function fingerprint(value){return createHash('sha256').update(JSON.stringify(value)).digest('hex');}
export function normalizeLocation(data){
 const code=norm(data?.code);const label=typeof data?.label==='string'?data.label.trim():'';const kind=data?.kind;
 if(!codePattern.test(code)||label.length<2||label.length>120||!['branch','partner'].includes(kind))fail('Locație invalidă.');
 return {code,label,kind};
}
