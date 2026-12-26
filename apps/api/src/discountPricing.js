// ORTOMED POS pricing: integer bani, deterministic allocation and server-enforced discount limits.
// Never rely on the browser's displayed totals when recording a sale.
export const moneyFromCents = n => (n / 100).toFixed(2);
export const parseMoneyCents = value => {
  if(typeof value !== 'string' && typeof value !== 'number')return null;
  const str=String(value);
  if(!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(str))return null;
  const [whole,part='']=str.split('.');
  const n=Number(whole)*100+Number(part.padEnd(2,'0'));
  return Number.isSafeInteger(n)?n:null;
};
const percentHundredths = value => {
  const amount=parseMoneyCents(value);
  return amount!==null&&amount<=10000?amount:null;
};
const validDiscount = value => value&&typeof value==='object'&&!Array.isArray(value)
  &&['percent','fixed'].includes(value.type)
  && (value.type==='percent'?percentHundredths(value.value)!==null:parseMoneyCents(value.value)!==null);
const roundPercent=(base,percentage)=>Number((BigInt(base)*BigInt(percentage)+5000n)/10000n);
const amountOf=(base,discount)=>{
  if(!discount)return 0;
  if(!validDiscount(discount))throw new Error('INVALID_DISCOUNT');
  const amount=discount.type==='percent'?roundPercent(base,percentHundredths(discount.value)):parseMoneyCents(discount.value);
  if(amount>base)throw new Error('DISCOUNT_EXCEEDS_PRICE');
  return amount;
};
export function priceSaleLines(lines,receiptDiscount,role){
  if(!Array.isArray(lines)||!lines.length)throw new Error('INVALID_SALE');
  if(receiptDiscount!==undefined&&receiptDiscount!==null&&!validDiscount(receiptDiscount))throw new Error('INVALID_DISCOUNT');
  const maxPercent=role==='admin'?10000:1000;
  let originalCents=0,afterLineCents=0;
  const priced=lines.map(line=>{
    const base=line.unitCents*line.quantity;
    if(!Number.isSafeInteger(base)||base<=0||base>99999999999999)throw new Error('INVALID_AMOUNT');
    const itemDiscount=amountOf(base,line.discount);
    if(BigInt(itemDiscount)*10000n>BigInt(base)*BigInt(maxPercent))throw new Error('DISCOUNT_LIMIT_EXCEEDED');
    originalCents+=base;afterLineCents+=base-itemDiscount;
    if(!Number.isSafeInteger(originalCents)||originalCents>99999999999999)throw new Error('INVALID_AMOUNT');
    return {...line,originalCents:base,itemDiscountCents:itemDiscount,afterLineCents:base-itemDiscount};
  });
  const receiptDiscountCents=amountOf(afterLineCents,receiptDiscount);
  // Largest-remainder distribution: the sum of allocated bani is always exact.
  const allocations=priced.map(line=>{
    if(!afterLineCents)return {floor:0,rem:0n};
    const numerator=BigInt(receiptDiscountCents)*BigInt(line.afterLineCents);
    return {floor:Number(numerator/BigInt(afterLineCents)),rem:numerator%BigInt(afterLineCents)};
  });
  let remainder=receiptDiscountCents-allocations.reduce((n,a)=>n+a.floor,0);
  const order=allocations.map((a,i)=>i).sort((a,b)=>{
    if(allocations[a].rem===allocations[b].rem)return a-b;
    return allocations[a].rem>allocations[b].rem?-1:1;
  });
  for(const i of order){if(remainder===0)break;allocations[i].floor++;remainder--}
  const results=priced.map((line,i)=>{
    const receiptPart=allocations[i].floor;
    const totalDiscount=line.itemDiscountCents+receiptPart;
    const netCents=line.originalCents-totalDiscount;
    if(BigInt(totalDiscount)*10000n>BigInt(line.originalCents)*BigInt(maxPercent))throw new Error('DISCOUNT_LIMIT_EXCEEDED');
    return {...line,receiptPartCents:receiptPart,totalDiscountCents:totalDiscount,netCents};
  });
  const totalCents=originalCents-results.reduce((n,line)=>n+line.totalDiscountCents,0);
  if(totalCents<=0)throw new Error('ZERO_TOTAL_SALE'); // Current om_sales.total CHECK(total > 0).
  return {lines:results,originalCents,totalDiscountCents:originalCents-totalCents,totalCents,receiptDiscountCents};
}
// For a partial return, refund the rounded cumulative paid total for the units returned.
// This avoids excess refunds or lost bani when a fixed discount is split across multiple units.
export function refundLineCents(lineTotalCents,quantity,previouslyReturned,returnQuantity){
  if(!Number.isSafeInteger(lineTotalCents)||!Number.isSafeInteger(quantity)||quantity<=0||
     !Number.isSafeInteger(previouslyReturned)||!Number.isSafeInteger(returnQuantity)||
     previouslyReturned<0||returnQuantity<=0||previouslyReturned+returnQuantity>quantity)throw new Error('INVALID_RETURN_QUANTITY');
  const cumulative=units=>Number((BigInt(lineTotalCents)*BigInt(units)+BigInt(Math.floor(quantity/2)))/BigInt(quantity));
  return cumulative(previouslyReturned+returnQuantity)-cumulative(previouslyReturned);
}
