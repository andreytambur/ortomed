/** DEMO-only gross variable salary rates. Locked payroll and actual deductions require backend. */
export type RateScenario = {id:string;doctorId:string;effectiveFrom:string;ratePercent:number;createdAt:string;actor:string};
export const RATE_SCENARIOS_KEY='ortomed_medical_rate_scenarios_demo_v1';
export function loadRateScenarios():RateScenario[]{
 try {const x=JSON.parse(localStorage.getItem(RATE_SCENARIOS_KEY)||'[]');return Array.isArray(x)?x.filter((r:RateScenario)=>r&&typeof r.doctorId==='string'&&typeof r.ratePercent==='number'&&r.ratePercent>=0&&r.ratePercent<=100&&/^\d{4}-\d\d-\d\d$/.test(r.effectiveFrom)):[]}catch{return []}
}
export function scenarioForSale(rows:RateScenario[],doctorId:string,saleAt:string):RateScenario|undefined{
 return rows.filter(r=>r.doctorId===doctorId&&r.effectiveFrom<=saleAt.slice(0,10)).sort((a,b)=>b.effectiveFrom.localeCompare(a.effectiveFrom)||b.createdAt.localeCompare(a.createdAt))[0]
}
export const calculatedScenarioAmount=(value:number,rate:number)=>Math.round((value*rate/100+Number.EPSILON)*100)/100;
