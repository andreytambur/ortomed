export const actionTitle:Record<string,string>={
 OPERATOR_SWITCH:'Schimbare operator (simulare)',PARTNER_SAVE:'Date partener actualizate',PRODUCT_SAVE:'Produs salvat',STOCK_EDIT:'Stoc sau cost actualizat',CONSIGNMENT_POST:'Operațiune cu marfa în consignație',ORDER_ROUTE:'Comandă alocată filialei',ORDER_UNASSIGN:'Comandă retrasă din filială',ORDER_STATUS:'Status comandă modificat',ORDER_BRANCH_PREPARING:'Filiala pregătește comanda',ORDER_BRANCH_DELIVERED:'Comandă predată clientului',STOCK_MOVEMENT:'Mișcare de stoc înregistrată',BRANCH_CREATE:'Filială creată',TRANSFER_DISPATCH:'Transfer expediat',TRANSFER_RECEIVED:'Transfer recepționat',BRANCH_RETAIL_SALE:'Vânzare la filială',INVENTORY_ADJUST:'Inventariere aprobată',DEMO_RESET:'Date demo resetate',PARTNER_STATUS:'Status partener schimbat',PARTNER_SAVE_STATUS:'Date partener actualizate',EMPLOYEE_ADD:'Angajat adăugat',EMPLOYEE_EDIT:'Date angajat modificate'
};
export function readableAudit(action:string,target:string,details:string,partnerName?:string,warehouseName?:string){
 const d=details.trim();
 if(action==='CONSIGNMENT_POST')return `${partnerName??'Partenerul'}: ${d||'operațiune în consignație'}; document ${target}.`;
 if(action==='TRANSFER_DISPATCH')return `Transferul nr. ${target} a fost expediat: ${d}.`;
 if(action==='TRANSFER_RECEIVED')return `Transferul nr. ${target} a fost recepționat${warehouseName?' la '+warehouseName:''}: ${d}.`;
 if(action==='BRANCH_RETAIL_SALE')return `Vânzare înregistrată la ${warehouseName??'filială'}: ${d}.`;
 if(action==='ORDER_ROUTE')return `Comanda ${target} a fost atribuită filialei: ${d}.`;
 if(action==='ORDER_STATUS')return `Statusul comenzii ${target} a fost modificat: ${d}.`;
 if(action==='STOCK_EDIT')return `Stocul produsului ${target} a fost actualizat: ${d}.`;
 if(action==='PRODUCT_SAVE')return `Produsul ${target} a fost salvat: ${d}.`;
 return `${actionTitle[action]??'Operațiune înregistrată'} — ${target}${d?': '+d:''}.`;
}
