import {useEffect,useMemo,useState} from 'react';
import NotificationCenter from './NotificationCenter';
import OrderOperationsPanel from './OrderOperationsPanel';
import OrderLineEditor from './OrderLineEditor';
import type {EditableOrderLine} from './OrderLineEditor';
import type {OrderWorkflowNote} from './OrderOperationsPanel';
import {readCheckoutDemoOrders, CHECKOUT_DEMO_EVENT} from '../store/demoOrderBridge';
import type {OrtomedAlert,AlertAudience} from './NotificationCenter';
import {actionTitle,readableAudit} from './AuditLanguage';
import type {ChangeEvent,FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {Activity,ArrowLeft,BarChart3,Building2,Check,ChevronDown,ClipboardList,Download,Edit3,FileText,LayoutDashboard,Package,Plus,Save,Search,Settings,ShieldAlert,ShoppingBag,Trash2,TrendingUp,Truck,Users,Wallet,X,History,UserCog,Warehouse,ImagePlus} from 'lucide-react';
import {products, categories} from '../data/products';
import {usesSide,splitStockVariant,stockVariantKey,SIDES,STOCK_REFRESH_EVENT} from '../store/centralAvailability';
import {variantPhysical,isSpecificVariant,variantOptions} from '../store/stockVariantOptions';
import CategoriesPanel from './CategoriesPanel';
import BannersPanel from './BannersPanel';
import GuideEditor from './GuideEditor';
import BlogEditor from './BlogEditor';
import ReportsPanel from './ReportsPanel';
import ConsignmentPanel from './ConsignmentPanel';
import PartnerWarehouseOverview from './PartnerWarehouseOverview';
import UnifiedTransitPanel from './UnifiedTransitPanel';
import AdminPageHelp from './AdminPageHelp';
import type {ConsignmentEntry} from './ConsignmentPanel';
import type {InventoryAdjustment} from './ReportsPanel';
import './AdminDashboard.css';
import './AdminOrderAlerts.css';
import './OrderOperationsPanel.css';
import './OrderStatusActions.css';
import CustomersPanel from './CustomersPanel';
import ProductEditor from './ProductEditor';
import type {ProductSave} from './ProductEditor';
import StockMovements from './StockMovements';
import EmployeesPanel from './EmployeesPanel';
import WarehousesPanel from './WarehousesPanel';
import CentralWarehousePanel from './CentralWarehousePanel';
import CentralDispatchPanel from './CentralDispatchPanel';
import AdminSidebarMenu from './AdminSidebarMenu';
import StockDataDiagnostics from './StockDataDiagnostics';
import StockDocumentRegister from './StockDocumentRegister';
import MedicalCollaboratorsPanel from './MedicalCollaboratorsPanel';
import BranchOperationsPanel from './BranchOperationsPanel';
import type {BranchSale} from './BranchOperationsPanel';
import type {CashShift,CashMovement} from './CashRegisterPanel';
import {loadRateScenarios,scenarioForSale,calculatedScenarioAmount} from './medicalRateModel';
import type {BranchWarehouse,WarehouseTransfer} from './WarehousesPanel';
import type {Employee} from './EmployeesPanel';
import type {StockMovement} from './StockMovements';

type Partner={id:string;name:string;idno:string;discount:number;status:'active'|'paused';contact:string;email:string};
type ItemConfig={id:string;cost:number;stock:number;stockBySize?:Record<string,number>;stockByVariant?:Record<string,number>;active:boolean};
type Order={id:string;partner:string;created:string;status:'new'|'processing'|'shipped'|'completed'|'cancelled';cancelReason?:string;cancelledAt?:string;lines:{id:string;qty:number;unit:number}[];assignedWarehouseId?:string;fulfillmentLines?:{id:string;size:string;qty:number}[];fulfillmentStatus?:'assigned'|'preparing'|'delivered';fulfilledAt?:string;requestedSizes?:{id:string;size:string;qty:number}[];buyerType?:'person'|'company';centralShippedAt?:string};
type Tab='blogeditor'|'guideeditor'|'banners'|'branchops'|'overview'|'customers'|'partners'|'products'|'categories'|'central'|'movements'|'warehouses'|'orders'|'finance'|'reports'|'consignment'|'medici'|'settings'|'audit';
type AdminRole='admin'|'sales'|'branch';
type AuditRecord={id:string;at:string;actor:string;role:AdminRole;action:string;target:string;details:string};
const salesTabs:Tab[]=['overview','customers','orders'];
const employeeSeed:Employee[]=[
 {id:'employee-admin-demo',name:'Administrator demo',email:'admin@demo.invalid',role:'admin',status:'active',createdAt:'2026-11-20T09:00:00.000Z'},
 {id:'employee-sales-demo',name:'Manager vânzări demo',email:'sales@demo.invalid',role:'sales',status:'active',createdAt:'2026-11-20T09:00:00.000Z'}
];
const partnersSeed:Partner[]=[
 {id:'p1',name:'DIRIPIO-FARM (DEMO)',idno:'',discount:25,status:'active',contact:'',email:''},
 {id:'p2',name:'Farmacie Partener A (DEMO)',idno:'',discount:20,status:'active',contact:'',email:''},
 {id:'p3',name:'Clinică Partener B (DEMO)',idno:'',discount:15,status:'paused',contact:'',email:''},
];
type DemoContact={client:string;company:string;idno:string;contactName:string;phone:string;email:string;address:string;city:string;postal:string;delivery:string;payment:string;paymentState:string;comment:string};
// Demonstration data only. The active backend will supply real buyer details after authentication.
const demoContactByOrder:Record<string,DemoContact>={
 'DEMO-1001':{client:'DIRIPIO-FARM (DEMO)',company:'DIRIPIO-FARM (DEMO)',idno:'Nu este completat',contactName:'Contact demonstrativ',phone:'Nu este completat',email:'Nu este completat',address:'Adresă de livrare necompletată',city:'Sîngerei',postal:'—',delivery:'Livrare la partener (demo)',payment:'Transfer bancar',paymentState:'În așteptarea plății',comment:'Exemplu: confirmați disponibilitatea mărimilor înainte de expediere.'},
 'DEMO-1002':{client:'Client retail (DEMO)',company:'Persoană fizică',idno:'—',contactName:'Client demonstrativ',phone:'Nu este completat',email:'Nu este completat',address:'Adresă de livrare necompletată',city:'Bălți',postal:'—',delivery:'Livrare la adresă (demo)',payment:'Numerar la livrare',paymentState:'Neîncasată',comment:'Nu există observații pentru această comandă.'},
 'DEMO-1003':{client:'Farmacie Partener A (DEMO)',company:'Farmacie Partener A (DEMO)',idno:'Nu este completat',contactName:'Contact demonstrativ',phone:'Nu este completat',email:'Nu este completat',address:'Adresă de livrare necompletată',city:'Chișinău',postal:'—',delivery:'Curier (demo)',payment:'Transfer bancar',paymentState:'Stare plată neconfirmată',comment:'Exemplu: contactați cumpărătorul înainte de livrare.'},
};
const costSeeds:Record<string,number>={'ORT-001':730,'ORT-002':530,'ORT-003':310,'ORT-004':390,'ORT-005':230,'ORT-006':1050,'ORT-007':190,'ORT-008':150,'ORT-009':410,'ORT-010':160,'ORT-011':210,'ORT-012':170};
const itemSeeds:ItemConfig[]=products.map(p=>({id:p.id,cost:costSeeds[p.id]??0,stock:20,active:true}));
const orderSeeds:Order[]=[
 {id:'DEMO-1001',partner:'p1',created:'2026-11-16',status:'processing',lines:[{id:'ORT-001',qty:2,unit:1012.5},{id:'ORT-004',qty:5,unit:487.5}]},
 {id:'DEMO-1002',partner:'retail',created:'2026-11-18',status:'new',lines:[{id:'ORT-002',qty:1,unit:980},{id:'ORT-003',qty:2,unit:520}]},
 {id:'DEMO-1003',partner:'p2',created:'2026-11-19',status:'shipped',lines:[{id:'ORT-006',qty:3,unit:1480},{id:'ORT-008',qty:4,unit:232}]},
];
const copy = <T,>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
function useDemoStorage<T>(key:string,initial:T){
 const [value,setValue]=useState<T>(()=>{try{const saved=localStorage.getItem(key);return saved?JSON.parse(saved) as T:copy(initial)}catch{return copy(initial)}});
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(value));if(key==='ortomed_admin_demo_items_v1')window.dispatchEvent(new Event(STOCK_REFRESH_EVENT))}catch{/* storage disabled */}},[key,value]);
 return [value,setValue] as const;
}
const mdl=(n:number)=>new Intl.NumberFormat('ro-MD',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' MDL';
const percent=(n:number)=>new Intl.NumberFormat('ro-MD',{maximumFractionDigits:1}).format(n)+'%';
const emptyPartner=():Partner=>({id:'p'+Date.now(),name:'',idno:'',discount:0,status:'active',contact:'',email:''});
function downloadCsv(filename:string,rows:string[][]){const csv='\ufeff'+rows.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url)}
export default function AdminDashboard(){
 const [tab,setTab]=useState<Tab>('overview');
 const [employees,setEmployees]=useDemoStorage<Employee[]>('ortomed_admin_demo_employees_v1',employeeSeed);
 const [actingEmployeeId,setActingEmployeeId]=useState('employee-admin-demo');
 const actingEmployee=employees.find(e=>e.id===actingEmployeeId&&e.status==='active')??employees.find(e=>e.status==='active'&&e.role==='admin')??employees.find(e=>e.status==='active');
 const role:AdminRole=actingEmployee?.role??'sales';
 const assignedToBranch=role!=='admin'&&Boolean(actingEmployee?.warehouseId);
 useEffect(()=>{if((role==='branch'||assignedToBranch)&&tab!=='branchops')setTab('branchops');},[role,assignedToBranch,tab]);
 const [audit,setAudit]=useDemoStorage<AuditRecord[]>('ortomed_admin_demo_audit_v1',[]);
 const [alerts,setAlerts]=useDemoStorage<OrtomedAlert[]>('ortomed_admin_notifications_demo_v1',[]);
 const [toast,setToast]=useState('');
 const [openConsignmentDocument,setOpenConsignmentDocument]=useState<string|null>(null);
 useEffect(()=>{if(!toast)return;const timer=window.setTimeout(()=>setToast(''),4300);return ()=>window.clearTimeout(timer)},[toast]);
 const emitAlert=(audience:AlertAudience,title:string,message:string,documentId?:string,location?:OrtomedAlert['location'])=>{
  const alert:OrtomedAlert={id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),at:new Date().toISOString(),audience,title,message,documentId,location,read:false};
  setAlerts(old=>[alert,...old].slice(0,500));
  if(audience==='admin'&&role==='admin'||audience===`warehouse:${actingEmployee?.warehouseId}`&&role!=='admin')setToast(message);
 };
 const logAction=(action:string,target:string,details:string)=>{
  const namedLocations=warehouses.reduce((text,w)=>text.replaceAll(w.id,w.name),details);
  const namedDetails=partners.reduce((text,partner)=>text.replaceAll(partner.id,partner.name),namedLocations);
  const message=readableAudit(action,target,namedDetails);
  setAudit(old=>[{id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),at:new Date().toISOString(),actor:actingEmployee?.name??'Operator neidentificat',role,action,target,details:message},...old].slice(0,2000));
  if(['PRODUCT_SAVE','STOCK_EDIT','ORDER_STATUS','ORDER_ROUTE','ORDER_BRANCH_DELIVERED','BRANCH_RETAIL_SALE','INVENTORY_ADJUST','PARTNER_SAVE','TRANSFER_DISPATCH','TRANSFER_RECEIVED'].includes(action))emitAlert('admin',actionTitle[action]??'Acțiune importantă',message,target,action==='TRANSFER_DISPATCH'||action==='TRANSFER_RECEIVED'?'warehouses':action.startsWith('ORDER')?'orders':undefined);
 };
 const adminOnly=()=>role==='admin';
 const switchEmployee=(id:string)=>{const next=employees.find(e=>e.id===id&&e.status==='active');if(!next||id===actingEmployee?.id)return;logAction('OPERATOR_SWITCH',next.id,'Simulare trecere la operator '+next.name+' ('+(next.role==='admin'?'Admin':next.role==='branch'?'Vânzător filială':'Manager vânzări')+')');setActingEmployeeId(id);setTab((next.role==='branch'||(next.role==='sales'&&Boolean(next.warehouseId)))?'branchops':'overview');setSelectedOrderId(null);setEditPartner(null);setEditingItem(null);setEditingProduct(null);setSaved('Operator demonstrativ: '+next.name+'. Nu este autentificare reală.');};
 const saveEmployee=(employee:Employee,action:string)=>{if(!adminOnly())return;setEmployees(prev=>[...prev.filter(e=>e.id!==employee.id),employee]);logAction(action,employee.id,'Angajat: '+employee.name+'; rol: '+employee.role+'; filială: '+(employee.warehouseId??'biroul central')+'; stare: '+employee.status);setSaved('Angajatul a fost salvat local (DEMO).');};
 const [selectedOrderId,setSelectedOrderId]=useState<string|null>(null);
 const [partners,setPartners]=useDemoStorage('ortomed_admin_demo_partners_v1',partnersSeed);
 const [items,setItems]=useDemoStorage('ortomed_admin_demo_items_v1',itemSeeds);
  const [consignmentEntries,setConsignmentEntries]=useDemoStorage<ConsignmentEntry[]>('ortomed_admin_demo_consignment_v1',[]);
 const [orders,setOrders]=useDemoStorage<Order[]>('ortomed_admin_demo_orders_v1',orderSeeds);
 const [deletedOrderIds,setDeletedOrderIds]=useDemoStorage<string[]>('ortomed_demo_deleted_orders_0842_v1',[]);
 const [archivedOrderIds,setArchivedOrderIds]=useDemoStorage<string[]>('ortomed_demo_archived_orders_0842_v1',[]);
 const [showArchivedOrders,setShowArchivedOrders]=useState(false);
 // DEMO bridge: same-browser checkout events; no customer personal data, no server transport.
 useEffect(()=>{
  const sync=()=>{
   const webOrders=readCheckoutDemoOrders();
   const missing=webOrders.filter(o=>!deletedOrderIds.includes(o.id)&&!orders.some(existing=>existing.id===o.id));
   if(!missing.length)return;
   setOrders(prev=>{
    const known=new Set(prev.map(o=>o.id));
    const fresh=missing.filter(o=>!known.has(o.id)&&!deletedOrderIds.includes(o.id));
    return fresh.length?[...fresh.map(o=>({id:o.id,partner:'retail',created:o.createdAt,status:'new' as const,lines:o.lines.map(l=>({id:l.id,qty:l.qty,unit:l.unit})),requestedSizes:o.lines.map(l=>({id:l.id,size:l.size,qty:l.qty})),buyerType:o.buyerType})),...prev]:prev;
   });
   setAlerts(prev=>{
    const seen=new Set(prev.map(a=>a.documentId));
    const fresh=missing.filter(o=>!seen.has(o.id)).map(o=>({id:'online-'+o.id,at:o.createdAt,audience:'admin' as const,title:'Comandă nouă de pe site',message:`Comanda ${o.id} · ${o.lines.reduce((n,l)=>n+l.qty,0)} buc. · ${mdl(o.total)}. Necesită procesare.`,documentId:o.id,location:'orders' as const,read:false}));
    return fresh.length?[...fresh,...prev].slice(0,500):prev;
   });
   setToast(`Comandă nouă de pe site: ${missing.map(o=>o.id).join(', ')}. Deschideți Comenzi.`);
  };
  sync();
  window.addEventListener(CHECKOUT_DEMO_EVENT,sync);
  window.addEventListener('storage',sync);
  return ()=>{window.removeEventListener(CHECKOUT_DEMO_EVENT,sync);window.removeEventListener('storage',sync)};
 },[orders,deletedOrderIds,setOrders,setAlerts]);
 const centralReserved=(sku:string,size:string,exceptOrderId?:string)=>orders.reduce((total,o)=>{
  if(o.id===exceptOrderId||o.assignedWarehouseId||o.status!=='processing'||o.centralShippedAt)return total;
  return total+(o.requestedSizes??[]).reduce((n,line)=>{const target=splitStockVariant(size),current=splitStockVariant(line.size);return n+(line.id===sku&&current.size===target.size&&(!size.includes(' / ')||!usesSide(sku)||current.side===target.side)?line.qty:0)},0);
 },0);
 const centralAvailable=(sku:string,variant:string,exceptOrderId?:string)=>{
  const {size,side}=splitStockVariant(variant),item=items.find(i=>i.id===sku);
  if(!item||item.active===false||item.stockBySize?.[size]===undefined)return 0;
  const requestedSide=usesSide(sku)&&variant.includes(' / ');
  const allocated=SIDES.reduce((n,v)=>n+(item.stockByVariant?.[stockVariantKey(size,v)]??0),0);
  if(usesSide(sku)&&(!item.stockByVariant||allocated!==item.stockBySize[size]))return 0;
  const physical=requestedSide?(item.stockByVariant?.[stockVariantKey(size,side)]??0):item.stockBySize[size];
  const reserved=orders.reduce((n,o)=>n+(o.id===exceptOrderId||o.status!=='processing'||o.assignedWarehouseId||o.centralShippedAt?0:(o.requestedSizes??[]).reduce((sum,l)=>{const v=splitStockVariant(l.size);return sum+(l.id===sku&&v.size===size&&(!requestedSide||v.side===side)?l.qty:0)},0)),0);
  return Math.max(0,physical-reserved);
 };
 const centralReservationSummary=(sku:string)=>products.find(p=>p.id===sku)?.sizes.map(size=>({size,reserved:centralReserved(sku,size),available:centralAvailable(sku,size)}))??[];
 const pendingWebOrders=orders.filter(o=>o.status==='new'&&!archivedOrderIds.includes(o.id));
 const actionableOrderCount=orders.filter(o=>!archivedOrderIds.includes(o.id)&&(o.status==='new'||o.status==='processing')).length;
 const [orderWorkflow,setOrderWorkflow]=useDemoStorage<Record<string,OrderWorkflowNote>>('ortomed_demo_order_workflow_0840_v1',{});
 const updateOrderWorkflow=(orderId:string,patch:Partial<OrderWorkflowNote>)=>{
  setOrderWorkflow(old=>({...old,[orderId]:{...old[orderId],...patch}}));
  const fields=Object.entries(patch).map(([k,v])=>`${k}: ${String(v??'—')}`).join('; ');
  logAction('ORDER_WORKFLOW',orderId,`Actualizare procesare comandă ${orderId}. ${fields}`);
 };


 const [routingBranch,setRoutingBranch]=useState('');
 const [routingSizes,setRoutingSizes]=useState<Record<number,string>>({});
 const [routingError,setRoutingError]=useState('');
 const [movements,setMovements]=useDemoStorage<StockMovement[]>('ortomed_admin_demo_movements_v1',[]);
 const [warehouses,setWarehouses]=useDemoStorage<BranchWarehouse[]>('ortomed_admin_demo_warehouses_v1',[]);
 const [transfers,setTransfers]=useDemoStorage<WarehouseTransfer[]>('ortomed_admin_demo_transfers_v1',[]);
 const [branchSales,setBranchSales]=useDemoStorage<BranchSale[]>('ortomed_admin_demo_branch_sales_v1',[]);
 const [cashShifts,setCashShifts]=useDemoStorage<CashShift[]>('ortomed_admin_demo_cash_shifts_0854_v1',[]);
 const [cashMovements,setCashMovements]=useDemoStorage<CashMovement[]>('ortomed_admin_demo_cash_movements_0854_v1',[]);
 const [activeBranchId,setActiveBranchId]=useState('central');
 const [movementSku,setMovementSku]=useState('ORT-001');
 const [search,setSearch]=useState('');
 const [editPartner,setEditPartner]=useState<Partner|null>(null);
 const [editingItem,setEditingItem]=useState<string|null>(null);
 const [editingProduct,setEditingProduct]=useState<string|null>(null);
 const [productVersion,setProductVersion]=useState(0);
 const [draftItem,setDraftItem]=useState<ItemConfig|null>(null);
 const [saved,setSaved]=useState('');
  // Consignment postings and central stock updates are applied together in this demo UI.
  // Do not interpret localStorage as a transaction-safe inventory ledger.
  const postConsignment=(rows:ConsignmentEntry[]):string|null=>{
    if(role!=='admin')return 'Operațiunea este permisă numai administratorului.';
    if(!rows.length)return 'Documentul este gol.';
    if(rows.some(e=>e.sku&&usesSide(e.sku)&&!isSpecificVariant(e.sku,e.size??'')))return 'Specificați partea Stâng / Drept / Universal pentru fiecare produs care necesită parte.';
    if(rows.some(e=>e.doc!==rows[0]?.doc||e.partnerId!==rows[0]?.partnerId||e.type!==rows[0]?.type))return 'Documentul trebuie să conțină un singur partener și o singură operațiune.';
    const previous=new Set(consignmentEntries.map(e=>e.id));
    if(rows.some(e=>previous.has(e.id))||new Set(rows.map(e=>e.id)).size!==rows.length)return 'Document deja înregistrat.';
    if(rows[0]?.type==='shipment'&&consignmentEntries.some(e=>e.type==='shipment'&&e.doc===rows[0].doc))return 'Expedierea acestui document CON este deja înregistrată.';
    const next=items.map(i=>({...i,stockBySize:i.stockBySize?{...i.stockBySize}:undefined,stockByVariant:i.stockByVariant?{...i.stockByVariant}:undefined}));
    const availablePartner=(pid:string,sku:string,size:string)=>consignmentEntries.reduce((n,e)=>n+(e.partnerId===pid&&e.sku===sku&&e.size===size?((e.type==='dispatch'||e.type==='receipt')?(e.qty??0):e.type==='return'||e.type==='sale'?-(e.qty??0):0):0),0);
    const partnerAdjust=new Map<string,number>();
    const partnerDebt=(pid:string)=>consignmentEntries.reduce((n,e)=>n+(e.partnerId===pid?(e.type==='sale'?(e.qty??0)*(e.unit??0):e.type==='payment'?-(e.amount??0):0):0),0);
    const debtAdjust=new Map<string,number>();
    for(const e of rows){
      if(!partners.some(p=>p.id===e.partnerId))return 'Partenerul nu există.';
      if(e.type==='payment'){
        const amount=e.amount??0;
        if(!Number.isFinite(amount)||amount<=0)return 'Suma plății nu este validă.';
        const debt=partnerDebt(e.partnerId)+(debtAdjust.get(e.partnerId)??0);
        if(amount>debt+0.001)return 'Plata depășește datoria partenerului.';
        debtAdjust.set(e.partnerId,(debtAdjust.get(e.partnerId)??0)-amount);
        continue;
      }
      if(!e.sku||!e.size||!Number.isSafeInteger(e.qty??NaN)||!e.qty||e.qty<1)return 'SKU, mărimea sau cantitatea sunt invalide.';
      if(!Number.isFinite(e.unit??NaN)||e.unit===undefined||e.unit<0)return 'Prețul unitar nu este valid.';
      const item=next.find(i=>i.id===e.sku);
      if(!item)return 'Produsul '+e.sku+' nu există în gestiune.';
      const variant=splitStockVariant(e.size);
      if(!item.stockBySize||item.stockBySize[variant.size]===undefined)return 'Configurați mai întâi stocul central pe mărimea '+variant.size+' pentru '+e.sku+'.';
      if(usesSide(e.sku)&&(!item.stockByVariant||item.stockBySize[variant.size]!==SIDES.reduce((n,side)=>n+(item.stockByVariant?.[stockVariantKey(variant.size,side)]??0),0)))return 'Repartizați stocul central pe stânga / dreapta / universal pentru '+e.sku+' / '+variant.size+'.';
      const key=e.partnerId+'|'+e.sku+'|'+e.size;
      const remaining=availablePartner(e.partnerId,e.sku,e.size)+(partnerAdjust.get(key)??0);
      if(e.type==='dispatch'||e.type==='shipment'){
        if(variantPhysical(item,e.sku,e.size)-centralReserved(e.sku,e.size)<e.qty)return 'Stoc central insuficient după rezervările comenzilor online: '+e.sku+'/'+e.size+'. Disponibil '+Math.max(0,variantPhysical(item,e.sku,e.size)-centralReserved(e.sku,e.size))+'.';
        item.stockBySize[variant.size]-=e.qty;
        if(usesSide(e.sku)&&item.stockByVariant)item.stockByVariant[stockVariantKey(variant.size,variant.side)]-=e.qty;
        if(e.type==='dispatch')partnerAdjust.set(key,(partnerAdjust.get(key)??0)+e.qty);
      }else if(e.type==='receipt'){
        const sent=consignmentEntries.filter(x=>x.type==='shipment'&&x.partnerId===e.partnerId&&x.doc===e.doc&&x.sku===e.sku&&x.size===e.size).reduce((n,x)=>n+(x.qty??0),0);
        const already=consignmentEntries.filter(x=>x.type==='receipt'&&x.partnerId===e.partnerId&&x.doc===e.doc&&x.sku===e.sku&&x.size===e.size).reduce((n,x)=>n+(x.qty??0),0);
        const inBatch=rows.filter(x=>x.type==='receipt'&&x.partnerId===e.partnerId&&x.doc===e.doc&&x.sku===e.sku&&x.size===e.size).reduce((n,x)=>n+(x.qty??0),0);
        if(!sent||already+inBatch>sent)return 'Recepția depășește cantitatea expediată ori a fost deja înregistrată.';
        partnerAdjust.set(key,(partnerAdjust.get(key)??0)+e.qty);
      }else if(e.type==='return'||e.type==='sale'){
        if(remaining<e.qty)return 'Stoc insuficient la partener pentru '+e.sku+'/'+e.size+'. Disponibil '+remaining+'.';
        partnerAdjust.set(key,(partnerAdjust.get(key)??0)-e.qty);
        if(e.type==='return'){item.stockBySize[variant.size]+=e.qty;if(usesSide(e.sku)&&item.stockByVariant)item.stockByVariant[stockVariantKey(variant.size,variant.side)]=(item.stockByVariant[stockVariantKey(variant.size,variant.side)]??0)+e.qty;}
        else debtAdjust.set(e.partnerId,(debtAdjust.get(e.partnerId)??0)+e.qty*e.unit);
      }else return 'Tip de operațiune necunoscut.';
    }
    for(const item of next)if(item.stockBySize)item.stock=Object.values(item.stockBySize).reduce((n,q)=>n+q,0);
    setItems(next);
    setConsignmentEntries(prev=>[...prev,...rows]);
    const doc=rows[0]?.doc??'CON';
    const partnerName=partners.find(p=>p.id===rows[0]?.partnerId)?.name??'Partener';
    const kind=rows[0]?.type;
    const amount=rows.reduce((n,e)=>n+(e.qty??0),0);
    const title=kind==='shipment'?'Marfă expediată către partener':kind==='receipt'?'Recepție partener confirmată':kind==='sale'?'Vânzare partener înregistrată':kind==='return'?'Retur partener înregistrat':kind==='payment'?'Plată partener înregistrată':'Mișcare marfă în consignație';
    const actionText=kind==='shipment'?`A fost expediată marfă (${amount} buc.) din sediul central către ${partnerName}, documentul ${doc}.`:
     kind==='receipt'?`Partenerul ${partnerName} a recepționat cu succes ${amount} buc. trimise din sediul central, documentul ${doc}.`:
     kind==='sale'?`${partnerName} a declarat vânzarea a ${amount} buc., document ${doc}.`:
     kind==='return'?`${partnerName} a returnat ${amount} buc., document ${doc}.`:
     kind==='payment'?`${partnerName}: a fost înregistrată o plată pentru documentul ${doc}.`:
     `${partnerName}: operațiune de consignație, document ${doc}.`;
    setAudit(old=>[{id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),at:new Date().toISOString(),actor:actingEmployee?.name??'Operator neidentificat',role,action:'CONSIGNMENT_POST',target:doc,details:actionText},...old].slice(0,2000));
    emitAlert('admin',title,actionText,doc,'consignment');
    if(kind==='shipment'||kind==='receipt')emitAlert(`partner:${rows[0].partnerId}`,title,actionText,doc,'consignment');
    setSaved('Operațiunea de consignație a fost înregistrată local.');
    return null;
  };
 const selectedOrder=orders.find(o=>o.id===selectedOrderId)??null;
 const totalQuantity=(item:ItemConfig|undefined)=>item?.stockBySize?Object.values(item.stockBySize).reduce((sum,q)=>sum+q,0):item?.stock??0;
 const hasSizeStock=(item:ItemConfig|undefined)=>!!item?.stockBySize;
 const itemById=useMemo(()=>new Map(items.map(x=>[x.id,x])),[items]);
 const partnerById=useMemo(()=>new Map(partners.map(x=>[x.id,x])),[partners]);
 const stats=useMemo(()=>{
  const revenue=orders.filter(o=>o.status!=='cancelled').reduce((sum,o)=>sum+o.lines.reduce((s,l)=>s+l.qty*l.unit,0),0)+branchSales.reduce((n,s)=>n+s.qty*s.unitPrice,0);
  const cogs=orders.filter(o=>o.status!=='cancelled').reduce((sum,o)=>sum+o.lines.reduce((s,l)=>s+l.qty*(itemById.get(l.id)?.cost??0),0),0)+branchSales.reduce((n,s)=>n+s.qty*(itemById.get(s.sku)?.cost??0),0);
  const inv=products.reduce((sum,p)=>sum+totalQuantity(itemById.get(p.id))*(itemById.get(p.id)?.cost??0),0);
  return {revenue,cogs,profit:revenue-cogs,margin:revenue>0?(revenue-cogs)/revenue*100:0,inventory:inv,orders:orders.length};
 },[orders,branchSales,itemById]);
 const tabs:{id:Tab;label:string;icon:typeof LayoutDashboard}[]=[
  {id:'overview',label:'Panou general',icon:LayoutDashboard},{id:'customers',label:'Clienți B2C / B2B',icon:Users},{id:'partners',label:'Parteneri B2B',icon:Users},{id:'products',label:'Produse și stocuri',icon:Package},{id:'categories',label:'Categorii produse',icon:Package},{id:'banners',label:'Banner principal',icon:ImagePlus},{id:'guideeditor',label:'Ghidul pacientului',icon:FileText},{id:'blogeditor',label:'Blog — articole',icon:FileText},
  {id:'branchops',label:'Operațiuni filială',icon:ShoppingBag},{id:'central',label:'Depozit central',icon:Warehouse},{id:'movements',label:'Mișcări de stoc',icon:Truck},{id:'warehouses',label:'Filiale și transferuri',icon:Warehouse},{id:'orders',label:'Comenzi',icon:ClipboardList},{id:'finance',label:'Finanțe și profit',icon:TrendingUp},{id:'reports',label:'Rapoarte și inventariere',icon:ClipboardList},{id:'consignment',label:'Consignație și decontări',icon:Wallet},{id:'medici',label:'Colaboratori medicali',icon:Users},{id:'audit',label:'Jurnal de activitate',icon:History},{id:'settings',label:'Setări',icon:Settings}
 ];
 const savePartner=(e:FormEvent)=>{e.preventDefault();if(!adminOnly())return;if(!editPartner?.name.trim())return;setPartners(prev=>[...prev.filter(p=>p.id!==editPartner.id),{...editPartner,name:editPartner.name.trim()}]);logAction('PARTNER_SAVE',editPartner.id,'Partener: '+editPartner.name+'; reducere: '+editPartner.discount+'%; status: '+editPartner.status);setEditPartner(null);setSaved('Condițiile partenerului au fost salvate în acest browser.');};
 const setPartnerField=<K extends keyof Partner>(k:K,v:Partner[K])=>setEditPartner(p=>p?{...p,[k]:v}:p);
 // Keep inventory changes out of the product-metadata editor: a mismatched size total
 // and side allocation would otherwise make previously available stock disappear.
 const saveProduct=(data:ProductSave)=>{
  if(!adminOnly())return;
  const existing=items.find(i=>i.id===data.product.id);
  const requestedSizeStock=data.stockBySize;
  if(existing){
   const currentSizes=existing.stockBySize;
   const sizeKeys=new Set([...Object.keys(currentSizes??{}),...Object.keys(requestedSizeStock??{})]);
   if((currentSizes||requestedSizeStock)&&[...sizeKeys].some(size=>currentSizes?.[size]!==requestedSizeStock?.[size])){
    setSaved('Stocul nu poate fi modificat din editorul produsului. Folosiți „Stoc pe mărimi / cost” pentru ajustări controlate. Datele existente nu au fost modificate.');
    return;
   }
  }
  const savedItem:ItemConfig=existing?{...existing,cost:data.cost,active:data.active}:{id:data.product.id,cost:data.cost,stock:data.stock,stockBySize:data.stockBySize,active:data.active};
  // New side-specific SKUs stay unallocated until a warehouse operator specifies sides.
  if(!existing&&usesSide(data.product.id))savedItem.stockByVariant=undefined;
  setItems(old=>[...old.filter(i=>i.id!==data.product.id),savedItem]);
  logAction('PRODUCT_SAVE',data.product.id,'Salvare fișă produs fără mișcare de stoc; cost: '+data.cost+' MDL.');
  setEditingProduct(null);setProductVersion(x=>x+1);
  setSaved('Fișa produsului a fost salvată. Stocul existent nu a fost modificat.');
 };
 const saveItem=(e:FormEvent)=>{e.preventDefault();if(!adminOnly())return;if(!draftItem)return;
 const p=products.find(p=>p.id===draftItem.id);
 const sizes=p?.sizes??[];
 if(!draftItem.stockBySize || sizes.some(size=>!Number.isSafeInteger(Number(draftItem.stockBySize?.[size])) || (draftItem.stockBySize?.[size]??0)<0 || (draftItem.stockBySize?.[size]??0)>999999)){setSaved('Verificați stocul pe mărimi.');return}
 if(usesSide(draftItem.id)){
  if(!draftItem.stockByVariant){setSaved('Repartizați mai întâi stocul pe partea stângă / dreaptă / universală.');return}
  for(const size of sizes){
   const amount=SIDES.reduce((n,v)=>n+(draftItem.stockByVariant?.[stockVariantKey(size,v)]??0),0);
   if(SIDES.some(v=>{const count=draftItem.stockByVariant?.[stockVariantKey(size,v)];return !Number.isSafeInteger(count??0)||(count??0)<0||(count??0)>999999})||amount!==draftItem.stockBySize?.[size]){setSaved('Mărimea '+size+': repartizarea pe părți trebuie să fie egală cu stocul pe mărimi ('+draftItem.stockBySize?.[size]+').');return}
   for(const v of SIDES){const requested=size+' / '+v;const reserved=orders.reduce((n,o)=>n+(o.status==='processing'&&!o.assignedWarehouseId&&!o.centralShippedAt?(o.requestedSizes??[]).reduce((sum,l)=>sum+(l.id===draftItem.id&&splitStockVariant(l.size).size===size&&splitStockVariant(l.size).side===v?l.qty:0),0):0),0);if((draftItem.stockByVariant[stockVariantKey(size,v)]??0)<reserved){setSaved('Stocul '+draftItem.id+' / '+requested+' este sub rezerva comenzilor: '+reserved+'.');return}}
  }
 }
 const completedVariants=usesSide(draftItem.id)?Object.fromEntries(sizes.flatMap(size=>SIDES.map(side=>[stockVariantKey(size,side),draftItem.stockByVariant?.[stockVariantKey(size,side)]??0]))):draftItem.stockByVariant;
 const normalized={...draftItem,stockByVariant:completedVariants,stock:totalQuantity(draftItem)};
 logAction('STOCK_EDIT',draftItem.id,'Modificare manuală stoc / cost. Total: '+normalized.stock+'; cost: '+normalized.cost);setItems(prev=>[...prev.filter(p=>p.id!==draftItem.id),normalized]);setEditingItem(null);setDraftItem(null);setSaved('Prețul de achiziție și stocul au fost salvate local.');};
 // Availability for online fulfillment is calculated from physical receipts, shipments,
 // counter sales and reserved/fulfilled online orders. Branches never see unassigned orders.
 const branchPhysical=(warehouseId:string,sku:string,size:string)=>{
  const received=transfers.reduce((n,t)=>n+(t.to===warehouseId&&t.sku===sku&&t.size===size&&t.status==='received'?t.qty:0),0);
  const dispatched=transfers.reduce((n,t)=>n+(t.from===warehouseId&&t.sku===sku&&t.size===size?t.qty:0),0);
  const sold=branchSales.reduce((n,t)=>n+(t.warehouseId===warehouseId&&t.sku===sku&&t.size===size?t.qty:0),0);
  return Math.max(0,received-dispatched-sold);
 };
 const onlineCommitted=(warehouseId:string,sku:string,size:string,excludeId?:string)=>orders.reduce((n,o)=>{
  if(o.id===excludeId||o.assignedWarehouseId!==warehouseId||!o.fulfillmentLines||!o.fulfillmentStatus)return n;
  return n+o.fulfillmentLines.reduce((v,line)=>v+(line.id===sku&&line.size===size?line.qty:0),0);
 },0);
 const branchAvailable=(warehouseId:string,sku:string,size:string,excludeId?:string)=>Math.max(0,branchPhysical(warehouseId,sku,size)-onlineCommitted(warehouseId,sku,size,excludeId));
 const openOrder=(id:string)=>{setSelectedOrderId(id);const o=orders.find(x=>x.id===id);setRoutingBranch(o?.assignedWarehouseId??'');setRoutingSizes(Object.fromEntries(o?.lines.map((_,i)=>[i,o.requestedSizes?.[i]?.size??o.fulfillmentLines?.[i]?.size??''])??[]));setRoutingError('');};
 const routeOrder=(o:Order)=>{
  if(!adminOnly())return;
  if(o.fulfillmentStatus==='delivered'){setRoutingError('Comanda a fost deja predată; nu poate fi redirecționată.');return;}
  if(!routingBranch){setRoutingError('Selectați filiala.');return;}
  if(!warehouses.some(w=>w.id===routingBranch&&w.active)){setRoutingError('Filiala nu este activă.');return;}
  const lines=o.lines.map((line,i)=>({...line,size:routingSizes[i]??o.requestedSizes?.[i]?.size??''}));
  if(lines.some(l=>!l.size||!variantOptions(l.id,products.find(p=>p.id===l.id)?.sizes??[]).includes(l.size))){setRoutingError('Selectați mărimea fiecărui produs.');return;}
  const required=new Map<string,number>();for(const l of lines){const k=l.id+'|'+l.size;required.set(k,(required.get(k)??0)+l.qty);}
  for(const [k,qty] of required){const [sku,size]=k.split('|');if(branchAvailable(routingBranch,sku,size,o.id)<qty){setRoutingError('Stoc insuficient pentru '+sku+' / '+size+'. Disponibil: '+branchAvailable(routingBranch,sku,size,o.id)+'; necesar: '+qty+'.');return;}}
  setOrders(prev=>prev.map(row=>row.id===o.id?{...row,assignedWarehouseId:routingBranch,fulfillmentLines:lines.map(l=>({id:l.id,size:l.size,qty:l.qty})),fulfillmentStatus:'assigned',status:'processing'}:row));
  logAction('ORDER_ROUTE',o.id,'Alocare către '+(warehouses.find(w=>w.id===routingBranch)?.name??routingBranch)+'; '+lines.map(l=>l.id+'/'+l.size+' × '+l.qty).join('; '));
   emitAlert(`warehouse:${routingBranch}`,'Comandă online atribuită',`Comanda ${o.id} a fost alocată filialei ${(warehouses.find(w=>w.id===routingBranch)?.name??routingBranch)}.`,o.id,'branchops');
  setSaved('Comanda '+o.id+' a fost atribuită filialei.');setRoutingError('');
 };
 const cancelRouting=(o:Order)=>{
  if(!adminOnly()||o.fulfillmentStatus==='delivered')return;
  setOrders(prev=>prev.map(row=>row.id===o.id?{...row,assignedWarehouseId:undefined,fulfillmentLines:undefined,fulfillmentStatus:undefined}:row));
  logAction('ORDER_UNASSIGN',o.id,'Comanda revine la depozitul central.');setRoutingBranch('');setRoutingSizes({});setRoutingError('');
 };
 const changeBranchOrder=(id:string,next:'preparing'|'delivered'):string|null=>{
  // A shift is required even for order preparation and physical handover.

  const o=orders.find(x=>x.id===id);
  if(!o||!o.assignedWarehouseId||!o.fulfillmentLines||!o.fulfillmentStatus)return 'Comanda nu este atribuită.';
  if(role!=='admin'&&o.assignedWarehouseId!==actingEmployee?.warehouseId)return 'Acces interzis pentru această filială.';
  const shiftProblem=requireOpenShift(o.assignedWarehouseId);if(shiftProblem)return shiftProblem;
  if(o.fulfillmentStatus==='delivered')return 'Comanda a fost deja finalizată.';
  if(next==='delivered'){
   for(const line of o.fulfillmentLines){const stock=branchPhysical(o.assignedWarehouseId,line.id,line.size);const reservedOther=onlineCommitted(o.assignedWarehouseId,line.id,line.size,o.id);if(stock-reservedOther<line.qty)return 'Stoc insuficient la predare: '+line.id+' / '+line.size;}
  }
  const at=next==='delivered'?new Date().toISOString():undefined;
  setOrders(prev=>prev.map(x=>x.id===id?{...x,fulfillmentStatus:next,status:next==='delivered'?'completed':'processing',fulfilledAt:at}:x));
  logAction(next==='delivered'?'ORDER_BRANCH_DELIVERED':'ORDER_BRANCH_PREPARING',id,'Filiala '+o.assignedWarehouseId+'; status '+next);
  return null;
 };
 const changeOrder=(id:string,status:Order['status'])=>{
  const order=orders.find(o=>o.id===id);
  if(!order){setSaved('Comanda nu a fost găsită.');return;}
  if(archivedOrderIds.includes(id)){setSaved('Comanda arhivată trebuie restabilită înainte de modificare.');return;}
  if(order.status==='cancelled'){setSaved('Comanda anulată nu poate fi reactivată din selector. Creați o comandă nouă pentru o solicitare nouă.');return;}
  if(status==='cancelled'){
   if(role!=='admin'){setSaved('Doar administratorul poate anula o comandă.');return;}
   if(order.centralShippedAt||order.status==='shipped'||order.status==='completed'||order.assignedWarehouseId||order.fulfillmentStatus){
    setSaved('O comandă expediată ori atribuită filialei nu poate fi anulată direct. Folosiți procedura de retur / corecție.');return;
   }
   const reason=window.prompt(`Motivul anulării comenzii ${id} (obligatoriu):`, 'La cererea clientului');
   if(reason===null)return;
   if(!reason.trim()){setSaved('Introduceți motivul anulării pentru jurnal.');return;}
   const hadReservation=order.status==='processing';
   if(!window.confirm(`Confirmați anularea comenzii ${id}?${hadReservation?'\nRezerva de stoc central va fi eliberată.':''}\nMotiv: ${reason.trim()}`))return;
   setOrders(prev=>prev.map(row=>row.id===id?{...row,status:'cancelled',cancelReason:reason.trim(),cancelledAt:new Date().toISOString()}:row));
   setAlerts(prev=>prev.filter(alert=>alert.documentId!==id||alert.location!=='orders'));
   const details=`Administratorul ${actingEmployee?.name??'demo'} a anulat comanda ${id}. Motiv: ${reason.trim()}. ${hadReservation?'Rezerva de stoc central a fost eliberată.':'Nu exista o rezervare de stoc de eliberat.'}`;
   logAction('ORDER_CANCELLED',id,details);
   emitAlert('admin','Comandă anulată',details,id,'orders');
   setSaved(`Comanda ${id} a fost anulată. ${hadReservation?'Rezerva este eliberată.':''}`);
   return;
  }
  if(order.assignedWarehouseId){setSaved('Comanda atribuită unei filiale se procesează în modulul filialei.');return;}
  if(order.centralShippedAt&&(status==='new'||status==='processing')){setSaved('Comanda expediată nu poate reveni la stoc rezervat sau la status Nouă.');return;}
  if(status==='completed'&&!order.centralShippedAt&&order.status!=='shipped'){
   setSaved('Înregistrați mai întâi expedierea comenzii, pentru scăderea stocului fizic.');return;
  }
  // Only new web orders with known SKU/size can be automatically reserved.
  const lines=order.requestedSizes;
  if(status==='processing'&&order.status==='new'&&(!lines?.length||lines.some(l=>!l.size||!Number.isSafeInteger(l.qty)||l.qty<=0))){
   setSaved('Rezervare imposibilă: completați SKU, mărimile și cantitățile. Comenzile demo vechi necesită verificare manuală.');return;
  }
  const requirements=new Map<string,number>();
  for(const line of lines??[]){const parsed=splitStockVariant(line.size);const key=line.id+'|'+(usesSide(line.id)?parsed.size+' / '+parsed.side:parsed.size);requirements.set(key,(requirements.get(key)??0)+line.qty);}
  const movingToReservation=status==='processing'&&order.status!=='processing'&&!order.centralShippedAt;
  const movingToShipment=status==='shipped'&&order.status!=='shipped'&&!order.centralShippedAt;
  if((movingToReservation||movingToShipment)&&!requirements.size){
   setSaved('Nu se poate rezerva/expedia: comanda nu conține mărimi. Verificați comanda înainte de procesare.');return;
  }
  if(movingToReservation||movingToShipment){
   for(const [key,qty] of requirements){const [sku,size]=key.split('|');const parsed=splitStockVariant(size);const item=items.find(i=>i.id===sku);const actual=usesSide(sku)?item?.stockByVariant?.[stockVariantKey(parsed.size,parsed.side)]:item?.stockBySize?.[parsed.size];
    if(actual===undefined){setSaved('Stocul central pentru '+sku+' / '+size+' nu este configurat.');return;}
    const available=centralAvailable(sku,size,order.status==='processing'?id:undefined);
    if(available<qty){setSaved('Stoc insuficient pentru '+sku+'/'+size+': disponibil '+available+', necesar '+qty+'.');return;}
   }
  }
  if(movingToShipment){
   setItems(prev=>prev.map(item=>{
    const relevant=[...requirements].filter(([key])=>key.startsWith(item.id+'|'));
    if(!relevant.length||!item.stockBySize)return item;
    const bySize={...item.stockBySize};const byVariant={...(item.stockByVariant??{})};for(const [key,qty] of relevant){const variant=key.slice(item.id.length+1),parsed=splitStockVariant(variant);bySize[parsed.size]=(bySize[parsed.size]??0)-qty;if(usesSide(item.id)){const sideKey=stockVariantKey(parsed.size,parsed.side);byVariant[sideKey]=(byVariant[sideKey]??0)-qty;}}
    return {...item,stockBySize:bySize,stockByVariant:usesSide(item.id)?byVariant:item.stockByVariant,stock:Object.values(bySize).reduce((n,q)=>n+q,0)};
   }));
  }
  // After shipment, keep the dispatch marker to prevent a second physical deduction.
  setOrders(prev=>prev.map(o=>o.id===id?{...o,status,...(movingToShipment?{centralShippedAt:new Date().toISOString()}:{})}:o));
  const description=movingToReservation?`Comanda ${id} a fost preluată și marfa a fost rezervată la depozitul central: ${[...requirements].map(([k,q])=>k+' × '+q).join(', ')}.`:
   movingToShipment?`Comanda ${id} a fost expediată din depozitul central. Rezervarea a fost transformată în ieșire fizică: ${[...requirements].map(([k,q])=>k+' × '+q).join(', ')}.`:
   `Comanda ${id}: ${order.status} → ${status}.`;
  logAction('ORDER_STATUS',id,description);
  if(movingToReservation||movingToShipment)emitAlert('admin',movingToReservation?'Stoc rezervat pentru comandă':'Comandă expediată',description,id,'orders');
  setSaved(description);
 };
 const saveOrderLines=(id:string,newLines:EditableOrderLine[]):string|null=>{
  const current=orders.find(o=>o.id===id);
  if(!current)return 'Comanda nu a fost găsită.';
  if(role!=='admin')return 'Doar administratorul poate modifica produsele comenzii.';
  if(archivedOrderIds.includes(id)||current.assignedWarehouseId||current.fulfillmentStatus||current.centralShippedAt||current.status==='shipped'||current.status==='completed'||current.status==='cancelled')return 'Produsele nu pot fi modificate după alocare / expediere / finalizare.';
  if(!newLines.length)return 'Comanda trebuie să conțină cel puțin un produs.';
  const demand=new Map<string,number>();
  for(const line of newLines){
   const product=products.find(x=>x.id===line.id);
   if(!product||!product.sizes.includes(line.size))return 'Produs sau mărime invalidă: '+line.id;
   if(!Number.isSafeInteger(line.qty)||line.qty<1||line.qty>9999)return 'Cantitate invalidă: '+line.id;
   if(!Number.isFinite(line.unit)||line.unit<0)return 'Preț invalid: '+line.id;
   const key=line.id+'|'+(usesSide(line.id)?line.size+' / '+line.side:line.size);
   demand.set(key,(demand.get(key)??0)+line.qty);
  }
  for(const [key,qty] of demand){
   const [sku,size]=key.split('|');
   const parsed=splitStockVariant(size);const source=items.find(x=>x.id===sku);const configured=usesSide(sku)?source?.stockByVariant?.[stockVariantKey(parsed.size,parsed.side)]:source?.stockBySize?.[parsed.size];
   if(configured===undefined)return 'Stoc neconfigurat: '+sku+'/'+size+'.';
   // Existing reservation for this same processing order is excluded to avoid double-counting.
   const free=centralAvailable(sku,size,current.status==='processing'?id:undefined);
   if(free<qty)return 'Stoc insuficient: '+sku+'/'+size+'. Disponibil '+free+', necesar '+qty+'.';
  }
  const oldDesc=current.lines.map((line,i)=>line.id+' / '+(current.requestedSizes?.[i]?.size??'nespecificat')+' × '+line.qty).join('; ');
  const newDesc=newLines.map(line=>line.id+' / '+line.size+' / '+line.side+' × '+line.qty).join('; ');
  setOrders(prev=>prev.map(o=>o.id!==id?o:{...o,lines:newLines.map(l=>({id:l.id,qty:l.qty,unit:l.unit})),requestedSizes:newLines.map(l=>({id:l.id,size:l.side==='Universal'?l.size:l.size+' / '+l.side,qty:l.qty}))}));
  logAction('ORDER_LINES_EDIT',id,'Administratorul a modificat produsele comenzii '+id+'. Înainte: '+oldDesc+'. După: '+newDesc+'.');
  emitAlert('admin','Produse comandă modificate','Produsele comenzii '+id+' au fost modificate de '+(actingEmployee?.name??'administrator')+'.',id,'orders');
  setSaved('Produsele și variantele comenzii '+id+' au fost actualizate.');
  return null;
 };
 const deleteOrder=(id:string)=>{
  if(role!=='admin')return;
  const order=orders.find(o=>o.id===id);
  if(!order)return;
  if(order.centralShippedAt||order.status==='shipped'||order.status==='completed'||order.assignedWarehouseId||order.fulfillmentStatus){
   setSaved('Comanda cu expediere, livrare sau alocare la filială nu poate fi ștearsă: arhivați-o pentru păstrarea istoricului și a stocului.');return;
  }
  const reserved=order.status==='processing'&&(order.requestedSizes?.length??0)>0;
  const total=order.lines.reduce((s,l)=>s+l.qty*l.unit,0);
  if(!window.confirm(`Ștergeți definitiv comanda DEMO ${id}?\n\n${order.lines.reduce((s,l)=>s+l.qty,0)} buc. · ${mdl(total)}${reserved?'\nRezervările de stoc vor fi eliberate.':''}\n\nAcțiunea se înregistrează în jurnal și nu poate fi anulată.`))return;
  setDeletedOrderIds(prev=>prev.includes(id)?prev:[...prev,id]);
  setOrders(prev=>prev.filter(o=>o.id!==id));
  setOrderWorkflow(prev=>{const next={...prev};delete next[id];return next;});
  setAlerts(prev=>prev.filter(alert=>alert.documentId!==id));
  setSelectedOrderId(null);
  logAction('ORDER_DELETED',id,`Administratorul a șters comanda demonstrativă ${id} (${order.lines.length} poziții, ${mdl(total)}). ${reserved?'Rezervarea de stoc a fost eliberată.':'Nu au existat rezervări de eliberat.'}`);
  setSaved(`Comanda ${id} a fost ștearsă. ${reserved?'Stocul rezervat este din nou disponibil.':''}`);
 };
 const toggleOrderArchive=(id:string)=>{
  if(role!=='admin')return;
  const order=orders.find(o=>o.id===id);
  if(!order)return;
  const isArchived=archivedOrderIds.includes(id);
  if(!isArchived&&order.status!=='shipped'&&order.status!=='completed'&&order.status!=='cancelled'){
   setSaved('Doar comenzile expediate, finalizate sau anulate pot fi arhivate. Pentru o comandă nouă ori în procesare folosiți Șterge după verificare.');return;
  }
  if(!isArchived&&!window.confirm(`Arhivați comanda ${id}? Va rămâne în evidența stocurilor, rapoartelor și jurnalului.`))return;
  setArchivedOrderIds(prev=>isArchived?prev.filter(x=>x!==id):[...prev,id]);
  logAction(isArchived?'ORDER_RESTORED':'ORDER_ARCHIVED',id,`Administratorul ${isArchived?'a readus din arhivă':'a arhivat'} comanda ${id}. Datele istorice și mișcările de stoc au fost păstrate.`);
  setSaved(isArchived?`Comanda ${id} a fost restaurată.`:`Comanda ${id} a fost arhivată fără a modifica stocul.`);
  setSelectedOrderId(null);
 };
 const commitMovement=(nextItems:ItemConfig[],movement:StockMovement)=>{if(!adminOnly())return;
  if(nextItems.some(n=>usesSide(n.id)&&JSON.stringify(n.stockBySize)!==JSON.stringify(items.find(i=>i.id===n.id)?.stockBySize))){setSaved('Pentru produsele cu partea stângă / dreaptă modificați stocul în Produse și stocuri → Stoc pe mărimi / cost. Mișcarea veche nu precizează partea.');return;}
  logAction('STOCK_MOVEMENT',JSON.stringify(movement).slice(0,130),JSON.stringify(movement).slice(0,450));setItems(nextItems);setMovements(prev=>[...prev,movement]);setSaved('Mișcarea de stoc a fost înregistrată local.');};
 const createBranch=(branch:BranchWarehouse)=>{if(!adminOnly())return;setWarehouses(old=>[...old,branch]);logAction('BRANCH_CREATE',branch.id,branch.name+' · '+branch.city);setSaved('Filiala a fost creată în acest browser.');};
 const dispatchBranchBatch=(lines:WarehouseTransfer[]):string|null=>{
   if(!lines.length)return 'Documentul nu conține produse.';
   if(lines.some(t=>!isSpecificVariant(t.sku,t.size)))return 'Specificați partea produsului pentru toate articolele care necesită Stâng / Drept / Universal.';
   const branchReturnAllowed=assignedToBranch&&(role==='branch'||role==='sales')&&lines.every(t=>t.from===actingEmployee?.warehouseId&&t.to==='central');
   if(!adminOnly()&&!branchReturnAllowed)return 'Acces interzis pentru această expediere.';
   const first=lines[0];
   const validLocation=(id:string)=>id==='central'||warehouses.some(w=>w.id===id&&w.active);
   if(!validLocation(first.from)||!validLocation(first.to)||first.from===first.to)return 'Alegeți două depozite active și diferite.';
   if(lines.some(t=>t.from!==first.from||t.to!==first.to||t.status!=='in_transit'||t.documentId!==first.documentId))return 'Toate liniile unui document trebuie să aibă aceeași rută, stare și număr.';
   if(new Set(lines.map(t=>t.id)).size!==lines.length||lines.some(t=>transfers.some(old=>old.id===t.id)))return 'Identificator de linie deja folosit.';
   if(!first.documentId||transfers.some(t=>(t.documentId??t.id)===first.documentId))return 'Numărul documentului TR există deja sau lipsește. Refaceți expedierea cu un număr nou.';
   if(lines.some(t=>!Number.isSafeInteger(t.qty)||t.qty<1||!items.some(i=>i.id===t.sku)))return 'SKU sau cantitate invalidă.';
   const requested=new Map<string,number>();
   for(const line of lines){const key=JSON.stringify([line.sku,line.size]);requested.set(key,(requested.get(key)??0)+line.qty)}
   const sourceQuantity=(sku:string,size:string)=>first.from==='central'?variantPhysical(items.find(i=>i.id===sku),sku,size):transfers.reduce((n,t)=>n+(t.sku===sku&&t.size===size?(t.status==='received'&&t.to===first.from?t.qty:0)-(t.from===first.from?t.qty:0):0),0)-branchSales.reduce((n,s)=>n+(s.warehouseId===first.from&&s.sku===sku&&s.size===size?s.qty:0),0);
   for(const [key,amount] of requested){
     const [sku,size]=JSON.parse(key) as [string,string];const item=items.find(i=>i.id===sku);
     if(first.from==='central'){
       const variant=splitStockVariant(size);
       if(!item?.stockBySize||item.stockBySize[variant.size]===undefined)return 'Repartizați stocul pe mărimi: '+sku+' / '+size+'.';
       if(usesSide(sku)&&(!item.stockByVariant||item.stockBySize[variant.size]!==SIDES.reduce((n,side)=>n+(item.stockByVariant?.[stockVariantKey(variant.size,side)]??0),0)))return 'Repartizați pe părți: '+sku+' / '+variant.size+'.';
     }
     const reserved=first.from==='central'?centralReserved(sku,size):onlineCommitted(first.from,sku,size);
     if(sourceQuantity(sku,size)-reserved<amount)return 'Stoc insuficient: '+sku+' / '+size+'. Disponibil '+Math.max(0,sourceQuantity(sku,size)-reserved)+' buc.; solicitat '+amount+' buc.';
   }
   if(first.from==='central')setItems(old=>old.map(item=>{
     const updatedBySize={...(item.stockBySize??{})};const updatedByVariant={...(item.stockByVariant??{})};
     let changed=false;
     for(const [key,amount] of requested){const [sku,label]=JSON.parse(key) as [string,string];if(sku!==item.id)continue;
       changed=true;const variant=splitStockVariant(label);updatedBySize[variant.size]=(updatedBySize[variant.size]??0)-amount;
       if(usesSide(sku)){const k=stockVariantKey(variant.size,variant.side);updatedByVariant[k]=(updatedByVariant[k]??0)-amount;}
     }
     return changed?{...item,stockBySize:updatedBySize,stockByVariant:usesSide(item.id)?updatedByVariant:item.stockByVariant,stock:Object.values(updatedBySize).reduce((n,v)=>n+v,0)}:item;
   }));
   setTransfers(old=>[...old,...lines]);
   const sourceName=first.from==='central'?'ORTOMED Bălți':(warehouses.find(w=>w.id===first.from)?.name??first.from);
   const targetName=first.to==='central'?'ORTOMED Bălți':(warehouses.find(w=>w.id===first.to)?.name??first.to);
   const summary=[...requested].map(([key,qty])=>{const [sku,size]=JSON.parse(key) as [string,string];return sku+' / '+size+' × '+qty}).join('; ');
   logAction('TRANSFER_DISPATCH',first.documentId??first.id,`Expediere ${sourceName} → ${targetName}; document ${first.documentId??first.id}; ${summary}`);
   if(first.to!=='central')emitAlert(`warehouse:${first.to}`,'Marfă în tranzit',`Transferul ${first.documentId??first.id} din ${sourceName} către ${targetName} este în tranzit: ${summary}.`,first.documentId??first.id,'branchops');
   return null;
 };
 const receiveBranchBatch=(ids:string[])=>{
   if(role!=='admin'&&role!=='branch'&&role!=='sales')return;
   if(assignedToBranch&&ids.some(id=>!transfers.some(t=>t.id===id&&t.to===actingEmployee?.warehouseId)))return;
   if(ids.length===0)return;
   if(new Set(ids).size!==ids.length){setSaved('Recepția conține linii duplicate. Reîncărcați documentul.');return;}
   const pending=transfers.filter(t=>ids.includes(t.id)&&t.status==='in_transit');
   if(pending.length!==ids.length){setSaved('Unele linii nu mai sunt în tranzit. Actualizați lista înainte de recepție.');return;}
   // A reception is one complete document, never an arbitrary combination of lines.
   const doc=pending[0].documentId??pending[0].id;
   const documentLines=transfers.filter(t=>(t.documentId??t.id)===doc);
   if(pending.some(t=>(t.documentId??t.id)!==doc||t.from!==pending[0].from||t.to!==pending[0].to)||
      documentLines.length!==pending.length||documentLines.some(t=>t.status!=='in_transit')){
    setSaved('Recepționați toate liniile aceluiași document într-o singură operațiune. Documentul nu a fost modificat.');return;
   }
   if(pending.some(t=>!Number.isSafeInteger(t.qty)||t.qty<=0||!items.some(i=>i.id===t.sku))){
    setSaved('Cantitatea sau SKU-ul unei linii este invalid. Documentul nu a fost modificat.');return;
   }
   // Validate everything before touching either the transfer status or physical stock.
   const incomingCentral=pending.filter(t=>t.to==='central');
   if(incomingCentral.some(t=>usesSide(t.sku)&&!isSpecificVariant(t.sku,t.size))){
    setSaved('Recepția unui transfer vechi fără partea produsului nu poate modifica automat stocul central. Repartizați manual partea după inventariere.');return;
   }
   if(incomingCentral.some(t=>!items.find(i=>i.id===t.sku)?.stockBySize||
     items.find(i=>i.id===t.sku)?.stockBySize?.[splitStockVariant(t.size).size]===undefined)){
    setSaved('Configurați mai întâi stocul central pe mărimi pentru produsele returnate. Nu s-a confirmat recepția.');return;
   }
   if(incomingCentral.some(t=>{
     if(!usesSide(t.sku))return false;
     const item=items.find(i=>i.id===t.sku);
     const size=splitStockVariant(t.size).size;
     return !item?.stockByVariant||SIDES.some(side=>!Number.isSafeInteger(item.stockByVariant?.[stockVariantKey(size,side)]))||
       SIDES.reduce((sum,side)=>sum+(item.stockByVariant?.[stockVariantKey(size,side)]??0),0)!==item.stockBySize?.[size];
   })){
    setSaved('Stocul central pe părți nu este repartizat corect. Corectați varianta înainte de confirmarea recepției.');return;
   }
   const receivedAt=new Date().toISOString();
   setTransfers(old=>old.map(t=>ids.includes(t.id)&&t.status==='in_transit'?{...t,status:'received',receivedAt}:t));
   if(incomingCentral.length)setItems(old=>old.map(item=>{
     const relevant=incomingCentral.filter(t=>t.sku===item.id);
     if(!relevant.length)return item;
     const bySize={...(item.stockBySize??{})};
     const byVariant={...(item.stockByVariant??{})};
     for(const t of relevant){const v=splitStockVariant(t.size);bySize[v.size]=(bySize[v.size]??0)+t.qty;if(usesSide(item.id)&&t.size.includes(' / ')){const k=stockVariantKey(v.size,v.side);byVariant[k]=(byVariant[k]??0)+t.qty;}}
     return {...item,stockBySize:bySize,stockByVariant:usesSide(item.id)?byVariant:item.stockByVariant,stock:Object.values(bySize).reduce((n,v)=>n+v,0)};
   }));
   const recDoc=pending[0].documentId??pending[0].id;
   const recWarehouse=pending[0].to==='central'?'ORTOMED Bălți':(warehouses.find(w=>w.id===pending[0].to)?.name??pending[0].to);
   const recFrom=pending[0].from==='central'?'ORTOMED Bălți':(warehouses.find(w=>w.id===pending[0].from)?.name??pending[0].from);
   const recText=`${recWarehouse} a recepționat cu succes marfa în tranzit din ${recFrom}, transfer nr. ${recDoc}: ${pending.map(t=>t.sku+'/'+t.size+' × '+t.qty).join(', ')}.`;
   setAudit(old=>[{id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),at:new Date().toISOString(),actor:actingEmployee?.name??'Operator neidentificat',role,action:'TRANSFER_RECEIVED',target:recDoc,details:recText},...old].slice(0,2000));
   emitAlert('admin','Transfer recepționat',recText,recDoc,'warehouses');
   if(pending[0].to!=='central')emitAlert(`warehouse:${pending[0].to}`,'Recepție reușită',`Recepția transferului nr. ${recDoc} a fost înregistrată cu succes la ${recWarehouse}.`,recDoc,'branchops');
   setSaved('Recepția tuturor mărimilor a fost confirmată.');
 };
 const deductCentralCounterStock=(lines:BranchSale[])=>{
   const quantities=new Map<string,{sku:string;variant:string;qty:number}>();
   for(const line of lines){const key=JSON.stringify([line.sku,line.size]);const old=quantities.get(key);quantities.set(key,{sku:line.sku,variant:line.size,qty:(old?.qty??0)+line.qty});}
   setItems(previous=>previous.map(item=>{
     const bySize={...(item.stockBySize??{})};const byVariant={...(item.stockByVariant??{})};let modified=false;
     for(const {sku,variant,qty} of quantities.values()){
       if(item.id!==sku)continue;
       const {size,side}=splitStockVariant(variant);modified=true;
       bySize[size]=(bySize[size]??0)-qty;
       if(usesSide(sku)){const key=stockVariantKey(size,side);byVariant[key]=(byVariant[key]??0)-qty;}
     }
     return modified?{...item,stockBySize:bySize,stockByVariant:usesSide(item.id)?byVariant:item.stockByVariant,stock:Object.values(bySize).reduce((n,v)=>n+v,0)}:item;
   }));
 };
 const recordBranchSale=(sale:BranchSale):string|null=>{
   const shiftProblem=requireOpenShift(sale.warehouseId);if(shiftProblem)return shiftProblem;
   if(assignedToBranch&&sale.warehouseId!==actingEmployee?.warehouseId)return 'Filiala nu corespunde contului angajatului.';
   if(role==='sales'&&!assignedToBranch)return 'Managerul central nu este atribuit unei filiale pentru operațiuni de casă.';
   if(sale.warehouseId!=='central'&&!warehouses.some(w=>w.id===sale.warehouseId&&w.active))return 'Locația este indisponibilă.';
   if(!products.some(p=>p.id===sale.sku)||!variantOptions(sale.sku,products.find(p=>p.id===sale.sku)?.sizes??[]).includes(sale.size))return 'SKU sau variantă invalidă.';
   if(!Number.isSafeInteger(sale.qty)||sale.qty<=0)return 'Cantitate invalidă.';
   if(sale.warehouseId==='central'){
     if(centralAvailable(sale.sku,sale.size)<sale.qty)return 'Stoc central insuficient după rezervările comenzilor online.';
     deductCentralCounterStock([sale]);
     setBranchSales(old=>[...old,sale]);
     logAction('CENTRAL_RETAIL_SALE',sale.id,'Depozit central ORTOMED · '+sale.sku+'/'+sale.size+' × '+sale.qty+' · '+sale.payment+' · '+sale.qty*sale.unitPrice+' MDL');
     return null;
   }
   const incoming=transfers.reduce((n,t)=>n+(t.to===sale.warehouseId&&t.sku===sale.sku&&t.size===sale.size&&t.status==='received'?t.qty:0),0);
   const outgoing=transfers.reduce((n,t)=>n+(t.from===sale.warehouseId&&t.sku===sale.sku&&t.size===sale.size?t.qty:0),0);
   const sold=branchSales.reduce((n,s)=>n+(s.warehouseId===sale.warehouseId&&s.sku===sale.sku&&s.size===sale.size?s.qty:0),0);
   const reserved=onlineCommitted(sale.warehouseId,sale.sku,sale.size);
   if(incoming-outgoing-sold-reserved<sale.qty)return 'Stoc insuficient: produsele rezervate comenzilor online nu pot fi vândute la ghișeu.';
   setBranchSales(old=>[...old,sale]);
   logAction('BRANCH_RETAIL_SALE',sale.id,sale.warehouseId+' · '+sale.sku+'/'+sale.size+' × '+sale.qty+' · '+sale.payment+' · '+sale.qty*sale.unitPrice+' MDL');
   return null;
 };
  const recordMedicalSaleBatch=(lines:BranchSale[]):string|null=>{
    if(lines.length===0)return 'Documentul nu conține produse.';
    const first=lines[0];
    const shiftProblem=requireOpenShift(first.warehouseId);if(shiftProblem)return shiftProblem;
    if(!first.doctorId||!first.receiptId)return 'Selectați un medic activ.';
    let doctor:{id:string;name:string;status:string}|undefined;
    try{const parsed:unknown=JSON.parse(localStorage.getItem('ortomed_medical_doctors_demo_v1')??'[]');if(Array.isArray(parsed))doctor=parsed.find((d):d is {id:string;name:string;status:string}=>Boolean(d&&typeof d.id==='string'&&d.id===first.doctorId&&d.status==='active'));}catch{return 'Registrul medicilor nu poate fi citit.';}
    if(!doctor)return 'Medicul nu este activ sau nu există.';
    if(assignedToBranch&&first.warehouseId!==actingEmployee?.warehouseId)return 'Filiala nu corespunde contului angajatului.';
    if(role==='sales'&&!assignedToBranch)return 'Managerul nu este atribuit unei filiale.';
    if(first.warehouseId!=='central'&&!warehouses.some(w=>w.id===first.warehouseId&&w.active))return 'Locația nu este activă.';
    if(branchSales.some(s=>s.receiptId===first.receiptId))return 'Acest document a fost deja înregistrat.';
    const totals=new Map<string,number>();
    for(const line of lines){
      if(line.warehouseId!==first.warehouseId||line.receiptId!==first.receiptId||line.doctorId!==first.doctorId)return 'Poziții din documente/filiale diferite.';
      if(!products.some(p=>p.id===line.sku))return 'SKU necunoscut: '+line.sku;
      if(!variantOptions(line.sku,products.find(p=>p.id===line.sku)?.sizes??[]).includes(line.size))return 'Variantă invalidă: '+line.sku+' / '+line.size;
      if(!Number.isSafeInteger(line.qty)||line.qty<=0||!Number.isFinite(line.unitPrice)||line.unitPrice<0||Math.abs(line.unitPrice*100-Math.round(line.unitPrice*100))>0.000001)return 'Cantitate sau preț invalid.';
      const key=line.sku+'|'+line.size;totals.set(key,(totals.get(key)??0)+line.qty);
    }
    for(const [key,required] of totals){
      const exemplar=lines.find(l=>l.sku+'|'+l.size===key)!;
      if(first.warehouseId==='central'){
        const free=centralAvailable(exemplar.sku,exemplar.size);
        if(required>free)return `Stoc central insuficient: ${exemplar.sku} / ${exemplar.size}. Necesar ${required} buc., disponibil ${free} buc.`;
        continue;
      }
      const incoming=transfers.reduce((n,t)=>n+(t.to===first.warehouseId&&t.sku===exemplar.sku&&t.size===exemplar.size&&t.status==='received'?t.qty:0),0);
      const outgoing=transfers.reduce((n,t)=>n+(t.from===first.warehouseId&&t.sku===exemplar.sku&&t.size===exemplar.size?t.qty:0),0);
      const sold=branchSales.reduce((n,old)=>n+(old.warehouseId===first.warehouseId&&old.sku===exemplar.sku&&old.size===exemplar.size?old.qty:0),0);
      const reserved=onlineCommitted(first.warehouseId,exemplar.sku,exemplar.size);
      const free=Math.max(0,incoming-outgoing-sold-reserved);
      if(required>free)return `Stoc insuficient: ${exemplar.sku} / ${exemplar.size}. Necesar ${required} buc., disponibil ${free} buc.`;
    }
    // Snapshotul cotei se fixează la data vânzării; ulterior, editarea cotei nu schimbă vânzarea.
    // Aceste câmpuri nu sunt afișate în interfața vânzătorului.
    const rates=loadRateScenarios();
    const posted=lines.map(line=>{
      const rate=scenarioForSale(rates,doctor.id,line.at);
      return {...line,consultantRatePercent:rate?.ratePercent??null,consultantGrossVariable:rate?calculatedScenarioAmount(line.qty*line.unitPrice,rate.ratePercent):null};
    });
    if(first.warehouseId==='central')deductCentralCounterStock(posted);
    setBranchSales(old=>[...old,...posted]);
    const sum=lines.reduce((n,l)=>n+l.qty*l.unitPrice,0);
    logAction('MEDICAL_ASSOCIATED_SALE',first.receiptId,`Vânzare în ${(first.warehouseId==='central'?'ORTOMED — Depozit central':warehouses.find(w=>w.id===first.warehouseId)?.name??first.warehouseId)} asociată consultantului ${doctor.name}, document ${first.receiptId}: ${lines.map(l=>l.sku+' / '+l.size+' × '+l.qty).join('; ')}. Total ${sum.toFixed(2)} MDL.`);
    return null;
  };
 const recordCustomerReturn=(saleId:string,qty:number,reason:string):string|null=>{
  const original=branchSales.find(s=>s.id===saleId&&!s.returnOf&&s.qty>0);
  if(!original)return 'Vânzarea inițială nu există.';
  if(assignedToBranch&&original.warehouseId!==actingEmployee?.warehouseId)return 'Returul aparține altei filiale.';
  if(role==='sales'&&!assignedToBranch)return 'Operatorul nu este atribuit unui punct de vânzare.';
  if(role!=='admin'&&role!=='branch'&&!assignedToBranch)return 'Nu aveți permisiunea de a înregistra retururi.';
  if(!Number.isSafeInteger(qty)||qty<=0)return 'Cantitate de retur invalidă.';
  if(reason.trim().length<5||reason.length>300)return 'Motivul returului este obligatoriu (5–300 caractere).';
  const returned=branchSales.filter(s=>s.returnOf===saleId).reduce((n,s)=>n-s.qty,0);
  if(qty>original.qty-returned)return 'Cantitatea returnată ar depăși cantitatea vândută.';
  if(original.warehouseId!=='central'&&!warehouses.some(w=>w.id===original.warehouseId&&w.active))return 'Filiala originală nu mai este activă.';
  // DEMO: admit only verified, resellable goods. A negative entry reverses branch sales and
  // medical compensation, while the central ledger must be explicitly replenished.
  const rateGross=original.consultantGrossVariable;
  const ret:BranchSale={...original,id:'RET-'+Date.now()+'-'+Math.random().toString(36).slice(2,7).toUpperCase(),receiptId:'RET-'+Date.now()+'-'+Math.random().toString(36).slice(2,6).toUpperCase(),qty:-qty,at:new Date().toISOString(),employeeId:actingEmployee?.id??'demo',employeeName:actingEmployee?.name??'Operator',returnOf:original.id,returnReason:reason.trim(),comment:'Retur client din '+(original.receiptId??original.id)+' · '+reason.trim(),consultantGrossVariable:rateGross===undefined||rateGross===null?rateGross:-(Math.round(rateGross*(returned+qty)/original.qty*100)/100)+branchSales.filter(x=>x.returnOf===saleId).reduce((n,x)=>n-(x.consultantGrossVariable??0),0)};
  if(original.warehouseId==='central')deductCentralCounterStock([ret]);
  setBranchSales(old=>[...old,ret]);
  logAction(original.doctorId?'MEDICAL_SALE_RETURN':'CUSTOMER_SALE_RETURN',ret.id,`Retur client: ${original.warehouseId} · vânzare ${original.receiptId??original.id}, poziția ${original.id}, ${original.sku}/${original.size} × ${qty}, rambursare teoretică ${(qty*original.unitPrice).toFixed(2)} MDL; motiv: ${reason.trim()}. Consultant ${original.doctorName??'—'}; ajustare salarială în perioada returului.`);
  return null;
 };
 const requireOpenShift=(warehouseId:string):string|null=>{
  if(!cashShifts.some(shift=>shift.warehouseId===warehouseId&&!shift.closedAt))return 'Casa este închisă. Deschideți o tură în «Casă și ture» înainte de vânzare sau procesarea comenzii.';
  return null;
 };
 const cashPermission=(warehouseId:string):string|null=>{
  if(assignedToBranch&&warehouseId!==actingEmployee?.warehouseId)return 'Casa aparține altei filiale.';
  if(role==='sales'&&!assignedToBranch)return 'Operatorul nu este atribuit unei filiale.';
  if(warehouseId!=='central'&&!warehouses.some(w=>w.id===warehouseId&&w.active))return 'Locația nu este activă.';
  return null;
 };
 const openCashShift=(shift:CashShift):string|null=>{
  const permission=cashPermission(shift.warehouseId);if(permission)return permission;
  if(cashShifts.some(s=>s.warehouseId===shift.warehouseId&&!s.closedAt))return 'Există deja o tură deschisă.';
  if(!Number.isFinite(shift.openingCash)||shift.openingCash<0)return 'Sold inițial invalid.';
  setCashShifts(prev=>[...prev,shift]);logAction('CASH_SHIFT_OPEN',shift.id,`Deschidere tură: ${shift.warehouseId}; numerar ${shift.openingCash} MDL.`);return null;
 };
 const closeCashShift=(shiftId:string,counted:number,note:string):string|null=>{
  const shift=cashShifts.find(s=>s.id===shiftId&&!s.closedAt);if(!shift)return 'Tura este deja închisă sau nu există.';
  const permission=cashPermission(shift.warehouseId);if(permission)return permission;
  if(!Number.isFinite(counted)||counted<0)return 'Sumă numărată invalidă.';
  const closedAt=new Date().toISOString();setCashShifts(prev=>prev.map(s=>s.id===shiftId?{...s,closedAt,closedBy:actingEmployee?.name??'Operator',countedCash:counted,closingNote:note}:s));
  logAction('CASH_SHIFT_CLOSE',shiftId,`Închidere tură ${shift.warehouseId}; numerar numărat ${counted} MDL; ${note}`);return null;
 };
 const postCashMovement=(entry:CashMovement):string|null=>{
  const shift=cashShifts.find(s=>s.id===entry.shiftId&&!s.closedAt&&s.warehouseId===entry.warehouseId);
  if(!shift)return 'Nu există o tură activă.';
  const permission=cashPermission(entry.warehouseId);if(permission)return permission;
  if(!Number.isFinite(entry.amount)||entry.amount<=0||Math.abs(entry.amount*100-Math.round(entry.amount*100))>0.000001)return 'Sumă invalidă.';
  if(entry.type==='refund'){
   const returned=branchSales.find(s=>s.id===entry.returnId&&s.returnOf&&s.qty<0&&s.warehouseId===entry.warehouseId);
   if(!returned)return 'Returul nu există sau aparține altei locații.';
   if(cashMovements.some(m=>m.type==='refund'&&m.returnId===entry.returnId))return 'Restituirea a fost deja consemnată.';
   if(Math.abs(entry.amount+returned.qty*returned.unitPrice)>0.01)return 'Valoarea restituirii nu corespunde returului.';
  }else if(entry.method!=='cash'||entry.note.trim().length<5)return 'Introduceți motivul mișcării numerarului.';
  if(entry.method==='cash'&&(entry.type==='cash_out'||entry.type==='refund')){
   const inflow=branchSales.filter(s=>s.warehouseId===shift.warehouseId&&!s.returnOf&&s.qty>0&&s.payment==='cash'&&s.at>=shift.openedAt).reduce((n,s)=>n+s.qty*s.unitPrice,0);
   const moves=cashMovements.filter(m=>m.shiftId===shift.id).reduce((n,m)=>n+(m.type==='cash_in'?m.amount:m.method==='cash'?-m.amount:0),0);
   if(entry.amount>shift.openingCash+inflow+moves+0.001)return 'Numerar insuficient în casă.';
  }
  setCashMovements(prev=>[...prev,entry]);logAction('CASH_MOVEMENT',entry.id,`${entry.warehouseId} · ${entry.type} · ${entry.method} · ${entry.amount} MDL · ${entry.returnId??entry.note}`);return null;
 };
 const approveInventoryCentral=(adjustments:InventoryAdjustment[]):string|null=>{
  if(!adminOnly())return 'Doar administratorul poate aproba inventarierea.';
  if(adjustments.some(a=>a.warehouseId!=='central'||!Number.isSafeInteger(a.after)||a.after<0))return 'Date invalide în inventariere.';
  for(const a of adjustments){const item=items.find(i=>i.id===a.sku);if(!item?.stockBySize||variantPhysical(item,a.sku,a.size)!==a.before)return 'Stocul s-a modificat sau varianta nu este configurată. Refaceți inventarierea: '+a.sku+'/'+a.size;}
  let next=items.map(i=>({...i,stockBySize:{...(i.stockBySize??{})},stockByVariant:{...(i.stockByVariant??{})}}));
  const events:StockMovement[]=[];
  for(const a of adjustments){next=next.map(i=>{if(i.id!==a.sku)return i;const v=splitStockVariant(a.size),bySize={...i.stockBySize,[v.size]:(i.stockBySize?.[v.size]??0)+a.after-a.before},byVariant={...i.stockByVariant};if(usesSide(a.sku))byVariant[stockVariantKey(v.size,v.side)]=a.after;return {...i,stockBySize:bySize,stockByVariant:usesSide(a.sku)?byVariant:i.stockByVariant,stock:Object.values(bySize).reduce((n,q)=>n+Number(q),0)};});
   events.push({id:'inv-'+Date.now()+'-'+a.sku+'-'+a.size,date:new Date().toISOString(),type:'correction',sku:a.sku,size:a.size,quantity:Math.abs(a.after-a.before),before:a.before,after:a.after,costAtTime:items.find(i=>i.id===a.sku)?.cost??0,reference:a.documentId,note:'Inventariere aprobată: diferență '+(a.after-a.before)});
  }
  setItems(next);setMovements(prev=>[...events,...prev]);
  logAction('INVENTORY_ADJUST',adjustments[0]?.documentId??'inventar',adjustments.map(a=>a.sku+'/'+a.size+': '+a.before+'→'+a.after).join('; '));
  return null;
 };
 const reset=()=>{if(!adminOnly())return;if(!window.confirm('Resetați toate datele demonstrative ale panoului?'))return;setPartners(copy(partnersSeed));setItems(copy(itemSeeds));setOrders(copy(orderSeeds));setDeletedOrderIds([]);setArchivedOrderIds([]);setOrderWorkflow({});setMovements([]);setWarehouses([]);setTransfers([]);setBranchSales([]);setCashShifts([]);setCashMovements([]);logAction('DEMO_RESET','Date demo','Resetare parteneri, stocuri, comenzi și mișcări. Jurnalul este păstrat.');setSaved('Datele demonstrative au fost resetate.');};
 const filtered=products.filter(p=>(p.nameRo+' '+p.id+' '+p.nameRu).toLowerCase().includes(search.toLowerCase()));
 void productVersion;
 const revenueByType={retail:orders.filter(o=>o.partner==='retail').reduce((s,o)=>s+o.lines.reduce((a,l)=>a+l.unit*l.qty,0),0)+branchSales.reduce((n,s)=>n+s.qty*s.unitPrice,0),b2b:orders.filter(o=>o.partner!=='retail').reduce((s,o)=>s+o.lines.reduce((a,l)=>a+l.unit*l.qty,0),0)};
 return <div className="oa-root">
  <aside className="oa-sidebar">
   <div className="oa-brand"><span className="oa-brand-icon"><Activity size={26}/></span><span><strong>ORTO<span>MED</span></strong><small>ADMINISTRATION</small></span></div>
   <span className="oa-side-title">MANAGEMENT</span>
   <AdminSidebarMenu items={tabs.filter(t=>role==='admin'||(assignedToBranch&&t.id==='branchops')||(role==='sales'&&!assignedToBranch&&salesTabs.includes(t.id)))} active={tab} orderCount={actionableOrderCount} onSelect={id=>{setTab(id as Tab);setSaved('')}}/>
   <div className="oa-side-foot"><ShieldAlert size={18}/><div><b>Mod demonstrativ</b><span>Fără acces securizat sau conexiune la baza de date.</span></div></div>
   <Link className="oa-return" to="/"><ArrowLeft size={17}/> Înapoi la magazin</Link>
  </aside>
  <main className="oa-main">
   <header className="oa-top"><div><span className="oa-kicker">ORTOMED PLUS S.R.L.</span><h1>{tabs.find(t=>t.id===tab)?.label}</h1></div><div className="oa-top-right"><NotificationCenter alerts={alerts.filter(a=>role==='admin'?a.audience==='admin':a.audience===`warehouse:${actingEmployee?.warehouseId}`)} onRead={ids=>setAlerts(old=>old.map(a=>ids.includes(a.id)?{...a,read:true}:a))} onOpen={a=>{if(a.location==='consignment'&&a.documentId){setOpenConsignmentDocument(a.documentId);setTab('consignment')}else if(a.location==='branchops')setTab('branchops');else if(a.location==='orders'){setTab('orders');if(a.documentId)openOrder(a.documentId)}else setTab('warehouses')}}/><span className="oa-demo">DEMO · date fictive</span><label className="oa-role-selector"><UserCog size={18}/><span>Angajat (simulare)</span><select aria-label="Angajat demonstrativ" value={actingEmployee?.id??''} onChange={e=>switchEmployee(e.target.value)}>{employees.filter(e=>e.status==='active').map(e=><option key={e.id} value={e.id}>{e.name} — {e.role==='admin'?'Admin':e.role==='branch'?'Vânzător filială':'Manager vânzări'}</option>)}</select></label><div className="oa-avatar">{(actingEmployee?.name??'??').split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase()}</div></div></header>
   <div className="oa-demo-access"><ShieldAlert size={18}/> Angajații, rolurile și jurnalul sunt simulate local. Nu există autentificare, permisiuni securizate sau jurnal rezistent la modificări; acestea vor fi implementate în backend.</div>
   <AdminPageHelp page={tab}/>
   {(role==='admin'||(role==='sales'&&!assignedToBranch))&&pendingWebOrders.length>0&&<section className="oa-new-orders" role="region" aria-label="Comenzi care necesită procesare">
    <div className="oa-new-orders-lead"><ShoppingBag size={23}/><div><strong>{pendingWebOrders.length} {pendingWebOrders.length===1?'comandă nouă':'comenzi noi'} — necesită procesare</strong><small>Comenzi nepreluate. Verificați disponibilitatea și treceți comanda la «În procesare». Datele reale de contact necesită backend.</small></div></div>
    <div className="oa-new-orders-actions"><button type="button" className="oa-primary" onClick={()=>{setTab('orders');openOrder(pendingWebOrders[0].id)}}>Deschide prima comandă · {pendingWebOrders[0].id}</button><button type="button" className="oa-outline" onClick={()=>setTab('orders')}>Vezi toate</button></div>
   </section>}

   {toast&&<div className="on-toast" role="status"><strong>ORTOMED · notificare</strong><span>{toast}</span><button type="button" aria-label="Închide notificarea" onClick={()=>setToast('')}>×</button></div>}
   {saved&&<div className="oa-notice" role="status"><Check size={17}/>{saved}<button aria-label="Close" onClick={()=>setSaved('')}><X size={16}/></button></div>}
   {tab==='overview'&&role==='admin'&&<StockDataDiagnostics items={items} onOpenStock={()=>setTab('products')}/>}
    {tab==='overview'&&role==='admin'&&<><p className="oa-intro">Indicatori calculați din comenzile demonstrative ale panoului. Nu reprezintă vânzările reale ORTOMED.</p>
    <section className="oa-metrics"><Metric icon={Wallet} label="Vânzări simulate" value={mdl(stats.revenue)}/><Metric icon={TrendingUp} label="Profit brut estimat" value={mdl(stats.profit)}/><Metric icon={BarChart3} label="Marjă brută" value={percent(stats.margin)}/><Metric icon={Package} label="Valoarea stocului" value={mdl(stats.inventory)}/></section>
    <div className="oa-two"><section className="oa-panel"><div className="oa-section-heading"><h2>Comenzi recente</h2><button onClick={()=>setTab('orders')}>Vezi toate →</button></div><div className="oa-table-scroll"><table><thead><tr><th>Număr</th><th>Client</th><th>Valoare</th><th>Status</th></tr></thead><tbody>{orders.map(o=><tr key={o.id}><td><button type="button" className="oa-order-link" onClick={()=>openOrder(o.id)}>{o.id}</button></td><td>{o.partner==='retail'?'Client retail':partnerById.get(o.partner)?.name||'Partener'}</td><td>{mdl(o.lines.reduce((s,l)=>s+l.unit*l.qty,0))}</td><td><Status status={o.status}/></td></tr>)}</tbody></table></div></section>
    <section className="oa-panel"><h2>Structura vânzărilor demo</h2><div className="oa-progress-list"><div><span>B2B</span><strong>{mdl(revenueByType.b2b)}</strong></div><div className="oa-progress"><span style={{width:`${stats.revenue?revenueByType.b2b/stats.revenue*100:0}%`}}/></div><div><span>Retail</span><strong>{mdl(revenueByType.retail)}</strong></div><div className="oa-progress retail"><span style={{width:`${stats.revenue?revenueByType.retail/stats.revenue*100:0}%`}}/></div></div><p className="oa-note">Marja = (venituri − costul mărfurilor) / venituri. Nu include chiria, salariile și taxele.</p></section></div>
   </>}
   {tab==='overview'&&role==='sales'&&<><section className="oa-metrics"><Metric icon={ClipboardList} label="Comenzi demo" value={String(orders.length)}/><Metric icon={ShoppingBag} label="Produse comandate" value={String(orders.reduce((s,o)=>s+o.lines.reduce((a,l)=>a+l.qty,0),0))}/></section><section className="oa-panel"><h2>Comenzi de procesat</h2><p>Managerul vânzări poate consulta clienții și procesa comenzile. Costurile, marjele și prețurile de achiziție nu sunt afișate.</p><button className="oa-primary" onClick={()=>setTab('orders')}>Deschide comenzile</button></section></>}
   {tab==='medici'&&role==='admin'&&<MedicalCollaboratorsPanel actor={actingEmployee?.name??'Administrator'} sales={branchSales} items={items} onAudit={logAction}/>}
   {tab==='customers'&&<CustomersPanel readOnly={role==='sales'} onAudit={(action,target,details)=>logAction(action,target,details)} partners={partners} orders={orders} onPartnerStatusChange={(id,status)=>{if(!adminOnly())return;logAction('PARTNER_STATUS',id,'Status: '+status);setPartners(old=>old.map(p=>p.id===id?{...p,status}:p))}} onOpenOrder={(id)=>{openOrder(id);}} onAddB2B={()=>{if(adminOnly())setEditPartner(emptyPartner())}}/>}
   {tab==='blogeditor'&&role==='admin'&&<BlogEditor onChange={(action,detail)=>{logAction(action,'Blog',detail);setSaved('Articolul a fost actualizat în acest browser (DEMO).')}}/>}
    {tab==='consignment'&&role==='admin'&&<ConsignmentPanel partners={partners} items={items} availableCentral={centralAvailable} entries={consignmentEntries} actor={actingEmployee?.name??'Administrator'} onPost={postConsignment} openDocumentId={openConsignmentDocument} onDocumentOpened={()=>setOpenConsignmentDocument(null)} partnerAlerts={alerts.filter(a=>a.audience.startsWith('partner:'))} onReadPartnerAlert={ids=>setAlerts(old=>old.map(a=>ids.includes(a.id)?{...a,read:true}:a))} onEditCentralStock={sku=>{const original=items.find(i=>i.id===sku);const p=products.find(p=>p.id===sku);if(!original||!p)return;setDraftItem({...original,stockBySize:original.stockBySize?{...original.stockBySize}:Object.fromEntries(p.sizes.map(s=>[s,0]))});setEditingItem(sku);}}/>}
    {tab==='reports'&&role==='admin'&&<PartnerWarehouseOverview partners={partners} entries={consignmentEntries} heading="Stocuri la parteneri — raport de consignație"/>}
    {tab==='reports'&&role==='admin'&&<ReportsPanel items={items} warehouses={warehouses} transfers={transfers} sales={branchSales} movements={movements} orders={orders} partners={partners} actor={actingEmployee?.name??'Administrator'} onApproveCentral={approveInventoryCentral} onAudit={logAction}/>}
   {tab==='guideeditor'&&role==='admin'&&<GuideEditor onChange={(action,detail)=>{logAction(action,'Ghidul pacientului',detail);setSaved('Ghidul pacientului a fost actualizat în acest browser (DEMO).')}}/>}
   {tab==='banners'&&role==='admin'&&<BannersPanel onChange={(action,detail)=>{logAction(action,'banner principal',detail);setSaved('Slide-urile au fost actualizate (DEMO).')}}/>}
   {tab==='categories'&&role==='admin'&&<CategoriesPanel onChange={(action,detail)=>{logAction(action,'categorii',detail);setSaved('Categoriile au fost actualizate (DEMO).')}}/>}
   {tab==='partners'&&<section className="oa-panel"><div className="oa-section-heading"><div><h2>Parteneri și reduceri individuale</h2><p>Reducerea se aplică prețului retail. Modificările sunt locale, nu sunt afișate partenerilor reali.</p></div><button className="oa-primary" onClick={()=>setEditPartner(emptyPartner())}><Plus size={17}/> Adaugă partener</button></div><div className="oa-table-scroll"><table><thead><tr><th>Companie</th><th>IDNO</th><th>Reducere</th><th>Preț din 1.000 MDL</th><th>Status</th><th>Acțiuni</th></tr></thead><tbody>{partners.map(p=><tr key={p.id}><td><strong>{p.name}</strong></td><td>{p.idno||'—'}</td><td><b className="oa-blue">−{p.discount}%</b></td><td>{mdl(1000*(1-p.discount/100))}</td><td><span className={'oa-chip '+(p.status==='active'?'good':'neutral')}>{p.status==='active'?'Activ':'Suspendat'}</span></td><td><button className="oa-outline" onClick={()=>setEditPartner({...p})}><Edit3 size={15}/> Editează</button></td></tr>)}</tbody></table></div><p className="oa-note">Exemplu: DIRIPIO-FARM are reducere demo de 25%. Pentru prețuri reale este necesar API-ul de pricing cu controlul marjei.</p></section>}
   {tab==='products'&&<section className="oa-panel"><div className="oa-section-heading"><div><h2>Produse, costuri și stocuri pe mărimi</h2><p>Fiecare mărime are stoc separat. Totalul este calculat automat. Date demonstrative salvate în acest browser.</p></div><div style={{display:'flex',gap:10,flexWrap:'wrap'}}><button className="oa-outline" onClick={()=>setTab('categories')}><Plus size={16}/> Categorii</button><button className="oa-primary" onClick={()=>setEditingProduct('__new__')}><Plus size={16}/> Adaugă produs</button><button className="oa-outline" onClick={()=>{setTab('movements');setMovementSku(products[0]?.id??'')}}><Truck size={16}/> Mișcări de stoc</button><button className="oa-outline" onClick={()=>downloadCsv('ortomed_stoc_pe_marimi_demo.csv',[['Cod','Produs','Mărime','Cantitate','Preț retail MDL','Cost MDL'],...products.flatMap(p=>{const item=itemById.get(p.id);return p.sizes.map(size=>[p.id,p.nameRo,size,hasSizeStock(item)?String(item?.stockBySize?.[size]??0):'NEALOCAT',String(p.price),String(item?.cost??0)])})])}><Download size={16}/> Export CSV pe mărimi</button></div></div>
<div className="oa-toolbar"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Caută după denumire sau cod SKU" aria-label="Caută produse"/></div>
<div className="oa-table-scroll"><table><thead><tr><th>Produs</th><th>Preț retail</th><th>Cost de achiziție</th><th>Marjă</th><th>Stoc total</th><th>Stoc pe mărimi</th><th>Acțiuni</th></tr></thead><tbody>{filtered.map(p=>{const i=itemById.get(p.id);const cost=i?.cost??0;const margin=p.price?(p.price-cost)/p.price*100:0;return <tr key={p.id}><td><div className="oa-product"><img src={p.image} alt=""/><span><strong>{p.nameRo}</strong><small>{p.id} · {categories.find(x=>x.id===p.category)?.ro??p.category}</small></span></div></td><td>{mdl(p.price)}{p.oldPrice&&p.oldPrice>p.price&&<small className="oa-block oa-red">Promo −{p.promoPercent??Math.round((1-p.price/p.oldPrice)*100)}%</small>}</td><td>{mdl(cost)}</td><td><span className={margin<15?'oa-red':'oa-green'}>{percent(margin)}</span></td><td><strong>{totalQuantity(i)} buc.</strong>{centralReservationSummary(p.id).some(x=>x.reserved>0)&&<small className="oa-block" style={{color:'#9b5a00'}}>Rezervat: {centralReservationSummary(p.id).reduce((n,x)=>n+x.reserved,0)} · Liber: {centralReservationSummary(p.id).reduce((n,x)=>n+x.available,0)}</small>}{!hasSizeStock(i)&&<small className="oa-block oa-red">Nerepartizat pe mărimi</small>}</td><td><div className="oa-size-list">{p.sizes.map(size=><span className={'oa-size-pill '+(hasSizeStock(i)&&(i?.stockBySize?.[size]??0)===0?'oa-size-zero':'')} key={size}><b>{size}</b> {hasSizeStock(i)?i?.stockBySize?.[size]??0:'—'}{usesSide(p.id)&&<small style={{display:"block",whiteSpace:"nowrap"}}>{i?.stockByVariant?SIDES.map(v=>v+": "+(i.stockByVariant?.[stockVariantKey(size,v)]??0)).join(" · "):"Părți: nealocate"}</small>}{centralReserved(p.id,size)>0&&<small title="Rezervat pentru comenzi online"> · R:{centralReserved(p.id,size)} · Liber:{centralAvailable(p.id,size)}</small>}</span>)}</div></td><td><div className="oa-stock-actions"><button className="oa-outline" onClick={()=>setEditingProduct(p.id)}><Edit3 size={15}/> Produs / promo</button><button className="oa-outline" onClick={()=>{setMovementSku(p.id);setTab('movements')}}><Truck size={15}/> Mișcări</button><button className="oa-outline" onClick={()=>{const original=i??{id:p.id,cost:0,stock:0,active:true};setEditingItem(p.id);setDraftItem({...original,stockBySize:original.stockBySize?{...original.stockBySize}:Object.fromEntries(p.sizes.map(size=>[size,0]))})}}><Edit3 size={15}/> Stoc pe mărimi / cost</button></div></td></tr>})}</tbody></table></div><p className="oa-note">Dacă apare „Nerepartizat pe mărimi”, stocul vechi nu poate fi asociat automat unei mărimi. Deschideți „Stoc pe mărimi / cost” și completați cantitățile reale. Un stoc 0 este marcat distinct.</p></section>}
   {tab==='central'&&role==='admin'&&<CentralWarehousePanel items={items} orders={orders} transfers={transfers} onGoProducts={()=>setTab('products')} onGoMovements={()=>setTab('movements')} onGoTransfers={()=>setTab('warehouses')} onGoReports={()=>setTab('reports')}/>}
   {tab==='central'&&role==='admin'&&<CentralDispatchPanel items={items} warehouses={warehouses} partners={partners} transfers={transfers} consignmentEntries={consignmentEntries} availableCentral={centralAvailable} onDispatchTransfer={dispatchBranchBatch} onDispatchConsignment={postConsignment} actor={actingEmployee?.name??'Administrator'} onOpenConsignmentAct={doc=>{setOpenConsignmentDocument(doc);setTab('consignment')}}/>}
   {tab==='central'&&role==='admin'&&<StockDocumentRegister transfers={transfers} consignmentEntries={consignmentEntries} movements={movements} partnerNames={Object.fromEntries(partners.map(p=>[p.id,p.name]))} warehouseNames={Object.fromEntries([['central','ORTOMED Bălți'],...warehouses.map(w=>[w.id,w.name])])} onOpenConsignment={doc=>{setOpenConsignmentDocument(doc);setTab('consignment')}}/>}
   {tab==='movements'&&<StockMovements items={items} movements={movements} onCommit={commitMovement} selectedSku={movementSku} onSelectSku={setMovementSku}/>}
   {tab==='branchops'&&<BranchOperationsPanel cashShifts={cashShifts} cashMovements={cashMovements} onOpenCashShift={openCashShift} onCloseCashShift={closeCashShift} onCashMovement={postCashMovement} centralStock={(sku,size)=>variantPhysical(items.find(i=>i.id===sku),sku,size)} centralReserved={(sku,size)=>centralReserved(sku,size)} warehouses={warehouses} transfers={transfers} items={items} sales={branchSales} warehouseId={assignedToBranch?(actingEmployee?.warehouseId??''):activeBranchId} employeeId={actingEmployee?.id??'demo'} employeeName={actingEmployee?.name??'Demo'} canChooseWarehouse={role==='admin'} onWarehouseChange={setActiveBranchId} onReceiveBatch={receiveBranchBatch} onRecordSale={recordBranchSale} onRecordMedicalSale={recordMedicalSaleBatch} onCustomerReturn={recordCustomerReturn} onReturnToCentral={dispatchBranchBatch} onlineOrders={orders.filter(o=>o.assignedWarehouseId&&o.assignedWarehouseId===(assignedToBranch?actingEmployee?.warehouseId:activeBranchId)).map(o=>({...o,buyer:demoContactByOrder[o.id]}))} onOnlineOrderStatus={changeBranchOrder}/>}
   {tab==='warehouses'&&role==='admin'&&<UnifiedTransitPanel transfers={transfers} warehouses={warehouses} partners={partners} consignmentEntries={consignmentEntries} onOpenAct={doc=>{setOpenConsignmentDocument(doc);setTab('consignment')}} onGoToConsignment={()=>setTab('consignment')}/>}
   {tab==='warehouses'&&role==='admin'&&<PartnerWarehouseOverview partners={partners} entries={consignmentEntries} heading="Depozite externe — parteneri în consignație"/>}
   {tab==='warehouses'&&<WarehousesPanel warehouses={warehouses} transfers={transfers} items={items} onCreateBranch={createBranch} onDispatchBatch={dispatchBranchBatch} onReceiveBatch={receiveBranchBatch} sales={branchSales}/>}

   {tab==='orders'&&<OrderOperationsPanel
    orders={orders.filter(o=>!archivedOrderIds.includes(o.id)).map(o=>({id:o.id,created:o.created,status:o.status,lines:o.lines,requestedSizes:o.requestedSizes}))}
    workflow={orderWorkflow}
    operators={employees.filter(e=>e.status==='active'&&(e.role==='admin'||e.role==='sales')).map(e=>({id:e.id,name:e.name}))}
    items={items.map(i=>({id:i.id,stockBySize:i.stockBySize,stockByVariant:i.stockByVariant,stock:i.stock}))}
    reserved={(sku,size,excludeOrderId)=>centralReserved(sku,size,excludeOrderId)}
    onOpen={openOrder}
    onUpdate={updateOrderWorkflow}
    onProcess={id=>changeOrder(id,'processing')}
    onCancel={role==='admin'?id=>changeOrder(id,'cancelled'):undefined}
    onDelete={role==='admin'?deleteOrder:undefined}
    onArchive={role==='admin'?toggleOrderArchive:undefined}
   />}
   {tab==='orders'&&<section className="oa-panel"><div className="oa-section-heading"><div><h2>Comenzi demonstrative</h2><p>{pendingWebOrders.length} comenzi noi necesită procesare. Apasă pe numărul comenzii sau pe „Detalii” pentru datele cumpărătorului, livrare, produse și observații.</p></div><div className="oa-orders-tools">{role==='admin'&&<label className="oa-archived-toggle"><input type="checkbox" checked={showArchivedOrders} onChange={e=>setShowArchivedOrders(e.target.checked)}/> Arată arhivate ({archivedOrderIds.length})</label>}<span className="oa-counter">{orders.length} comenzi demo</span></div></div><div className="oa-table-scroll"><table><thead><tr><th>Comandă</th><th>Client</th><th>Produse</th><th>Valoare</th>{role==='admin'&&<><th>Cost</th><th>Profit brut</th></>}<th>Depozit responsabil</th><th>Status</th><th>Acțiuni</th></tr></thead><tbody>{orders.filter(o=>showArchivedOrders||!archivedOrderIds.includes(o.id)).map(o=>{const value=o.lines.reduce((s,l)=>s+l.unit*l.qty,0);const cost=o.lines.reduce((s,l)=>s+(itemById.get(l.id)?.cost??0)*l.qty,0);return <tr key={o.id} className={'oa-order-row oa-order-row-'+o.status+(archivedOrderIds.includes(o.id)?' oa-order-row-archived':'')}><td><button type="button" className="oa-order-link" onClick={()=>openOrder(o.id)}>{o.id}</button>{o.status==='new'&&<span className="oa-urgent-chip">Nouă · urgent</span>}<small className="oa-block">{o.created}</small></td><td>{o.partner==='retail'?'Retail':partnerById.get(o.partner)?.name??'Partener B2B'}</td><td>{o.lines.reduce((s,l)=>s+l.qty,0)} buc.</td><td>{mdl(value)}</td>{role==='admin'&&<><td>{mdl(cost)}</td><td className={value-cost<0?'oa-red':'oa-green'}>{mdl(value-cost)}</td></>}<td>{o.assignedWarehouseId?(warehouses.find(w=>w.id===o.assignedWarehouseId)?.name??'Filială'):'Bălți · central'}</td><td><select className={'oa-status-select oa-status-'+o.status} disabled={Boolean(o.assignedWarehouseId)||archivedOrderIds.includes(o.id)||o.status==='cancelled'} value={o.status} aria-label={'Status '+o.id} onChange={(e:ChangeEvent<HTMLSelectElement>)=>changeOrder(o.id,e.target.value as Order['status'])}><option value="new">Nouă</option><option value="processing">În procesare</option><option value="shipped">Expediată</option><option value="completed">Finalizată</option><option value="cancelled" disabled={role!=='admin'||Boolean(o.assignedWarehouseId||o.centralShippedAt||o.fulfillmentStatus||archivedOrderIds.includes(o.id))}>Anulată</option></select></td><td><div className="oa-order-actions"><button className="oa-outline" type="button" onClick={()=>openOrder(o.id)}><FileText size={16}/> Detalii</button>{role==='admin'&&(archivedOrderIds.includes(o.id)?<button type="button" className="oa-order-archive" onClick={()=>toggleOrderArchive(o.id)}>Restabilește</button>:o.status==='new'||o.status==='processing'?<button type="button" className="oa-order-delete" onClick={()=>deleteOrder(o.id)} disabled={Boolean(o.assignedWarehouseId||o.fulfillmentStatus||o.centralShippedAt)} title="Ștergere disponibilă doar înainte de expediere și alocare"><Trash2 size={15}/> Șterge</button>:<button type="button" className="oa-order-archive" onClick={()=>toggleOrderArchive(o.id)}>Arhivează</button>)}</div></td></tr>})}</tbody></table></div><p className="oa-order-delete-note">Ștergerea este disponibilă numai pentru comenzi fără expediere sau alocare. Comenzile expediate/finalizate se arhivează, fără a șterge istoricul și fără a modifica stocurile.</p><p className="oa-note">Numerele, detaliile de contact și comenzile de mai sus sunt fictive. Modificările importante apar în centrul local de notificări DEMO. Nu se trimit notificări reale.</p></section>}
   {tab==='finance'&&<><section className="oa-metrics"><Metric icon={Wallet} label="Venituri" value={mdl(stats.revenue)}/><Metric icon={ShoppingBag} label="Cost mărfuri" value={mdl(stats.cogs)}/><Metric icon={TrendingUp} label="Profit brut" value={mdl(stats.profit)}/><Metric icon={BarChart3} label="Marjă brută" value={percent(stats.margin)}/></section><div className="oa-two"><section className="oa-panel"><h2>Profitabilitate pe produs (demo)</h2><div className="oa-table-scroll"><table><thead><tr><th>Cod</th><th>Retail</th><th>Cost</th><th>Profit/unitate</th><th>Marjă</th></tr></thead><tbody>{products.map(p=>{const cost=itemById.get(p.id)?.cost??0;return <tr key={p.id}><td>{p.id}</td><td>{mdl(p.price)}</td><td>{mdl(cost)}</td><td className={p.price-cost<0?'oa-red':'oa-green'}>{mdl(p.price-cost)}</td><td>{percent(p.price?(p.price-cost)/p.price*100:0)}</td></tr>})}</tbody></table></div></section><section className="oa-panel"><h2>Control reducere B2B</h2><p className="oa-note">Exemplu pentru un produs la preț retail 1.000 MDL, cost 700 MDL și marja minimă dorită de 15%.</p><div className="oa-finance-row"><span>Preț retail</span><strong>1.000,00 MDL</strong></div><div className="oa-finance-row"><span>Cost</span><strong>700,00 MDL</strong></div><div className="oa-finance-row"><span>Preț minim cu marjă 15%</span><strong>{mdl(700/(1-.15))}</strong></div><div className="oa-finance-row"><span>Reducere maximă</span><strong>{percent((1-(700/(1-.15))/1000)*100)}</strong></div><div className="oa-warning"><ShieldAlert size={19}/> În etapa următoare acest control va fi calculat pe fiecare produs și partener, pe server.</div></section></div></>}
   {tab==='audit'&&role==='admin'&&<section className="oa-panel"><div className="oa-section-heading"><div><h2>Jurnal de activitate · DEMO</h2><p>Data, ora, rolul și acțiunea. Ultimele 2.000 de evenimente, doar în acest browser. Ora afișată este locală.</p></div><button type="button" className="oa-outline" onClick={()=>downloadCsv('ortomed_jurnal_demo.csv',[['Data și ora (ISO)','Operator','Rol','Acțiune','Obiect','Detalii'],...audit.map(a=>[a.at,a.actor,a.role,(a.action==='ORDER_CANCELLED'?'Comandă anulată':a.action==='ORDER_DELETED'?'Comandă ștearsă':a.action==='ORDER_ARCHIVED'?'Comandă arhivată':a.action==='ORDER_RESTORED'?'Comandă restabilită':actionTitle[a.action]??a.action),a.target,a.details.startsWith('CONSIGNMENT_POST')?readableAudit(a.action,a.target,a.details):a.details])])}><Download size={16}/> Export CSV</button></div><div className="oa-table-scroll"><table><thead><tr><th>Data și ora</th><th>Operator</th><th>Acțiune</th><th>Obiect</th><th>Detalii</th></tr></thead><tbody>{audit.map(a=><tr key={a.id}><td>{new Date(a.at).toLocaleString('ro-MD')}</td><td>{a.actor}</td><td><strong>{(a.action==='ORDER_CANCELLED'?'Comandă anulată':a.action==='ORDER_DELETED'?'Comandă ștearsă':a.action==='ORDER_ARCHIVED'?'Comandă arhivată':a.action==='ORDER_RESTORED'?'Comandă restabilită':actionTitle[a.action]??a.action)}</strong></td><td>{a.action==='CONSIGNMENT_POST'&&consignmentEntries.some(e=>e.doc===a.target&&(e.type==='shipment'||e.type==='dispatch'))?<button type="button" className="oa-order-link" onClick={()=>{setOpenConsignmentDocument(a.target);setTab('consignment')}}>{a.target} · Deschide actul</button>:a.target}</td><td>{a.details}</td></tr>)}{audit.length===0&&<tr><td colSpan={5}>Nu există evenimente demo. Modificați statusul unei comenzi pentru primul exemplu.</td></tr>}</tbody></table></div><p className="oa-note">Jurnalul local poate fi modificat sau șters de utilizator și nu constituie o urmă de audit juridică. Nu stocați date sensibile în el.</p></section>}
   {tab==='settings'&&role==='admin'&&<><EmployeesPanel warehouses={warehouses} employees={employees} actingEmployeeId={actingEmployee?.id??''} onSave={saveEmployee}/><section className="oa-panel oa-settings"><h2>Alte setări demonstrative</h2><p>Nu există încă parole, autentificare, invitații prin email sau control al accesului pe server.</p><div className="oa-settings-cards"><div><Building2 size={23}/><strong>Companie</strong><span>ORTOMED PLUS S.R.L.</span></div><div><Truck size={23}/><strong>Livrare</strong><span>De configurat după integrarea backend-ului</span></div><div><FileText size={23}/><strong>Facturi și documente</strong><span>Conturile reale vor fi stocate pe server</span></div></div><button className="oa-danger" onClick={reset}><Trash2 size={17}/> Resetează datele demo</button></section></>}
  </main>
  {selectedOrder&&<div className="oa-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedOrderId(null)}}>
   <section className="oa-order-modal" role="dialog" aria-modal="true" aria-label={'Detalii comandă '+selectedOrder.id}>
    <div className="oa-order-modal-header"><div><span className="oa-demo">DEMO · date fictive</span><h2>Comanda {selectedOrder.id} <span className={'oa-order-status-badge oa-status-'+selectedOrder.status}>{selectedOrder.status==='new'?'Nouă':selectedOrder.status==='processing'?'În procesare':selectedOrder.status==='shipped'?'Expediată':selectedOrder.status==='cancelled'?'Anulată':'Finalizată'}</span>{archivedOrderIds.includes(selectedOrder.id)&&<span className="oa-order-status-badge oa-status-archived">Arhivată</span>}</h2><small>Data: {selectedOrder.created} · {selectedOrder.partner==='retail'?'Client retail':'Partener B2B'}</small></div><button type="button" className="oa-close-detail" onClick={()=>setSelectedOrderId(null)} aria-label="Închide detaliile"><X size={23}/></button></div>
    <div className="oa-order-modal-body">
     <div className="oa-order-note"><ShieldAlert size={18}/>Date demonstrative: adresele, telefoanele și comentariile reale vor fi preluate din comenzi după conectarea backend-ului.</div>
     <div className="oa-detail-grid">
      <section className="oa-detail-card"><h3><Users size={18}/> Date client</h3><DetailRow label="Client / companie" value={demoContactByOrder[selectedOrder.id]?.company??(partnerById.get(selectedOrder.partner)?.name??'Client neidentificat')}/><DetailRow label="IDNO" value={demoContactByOrder[selectedOrder.id]?.idno??'Nu este disponibil'}/><DetailRow label="Persoană de contact" value={demoContactByOrder[selectedOrder.id]?.contactName??'Nu este completat'}/><DetailRow label="Telefon" value={demoContactByOrder[selectedOrder.id]?.phone??'Nu este completat'}/><DetailRow label="Email" value={demoContactByOrder[selectedOrder.id]?.email??'Nu este completat'}/></section>
      <section className="oa-detail-card"><h3><Truck size={18}/> Livrare și plată</h3><DetailRow label="Metodă de livrare" value={demoContactByOrder[selectedOrder.id]?.delivery??'Nespecificată'}/><DetailRow label="Localitate" value={demoContactByOrder[selectedOrder.id]?.city??'Nespecificată'}/><DetailRow label="Adresa de livrare" value={demoContactByOrder[selectedOrder.id]?.address??'Nespecificată'}/><DetailRow label="Cod poștal" value={demoContactByOrder[selectedOrder.id]?.postal??'—'}/><DetailRow label="Metodă de plată" value={demoContactByOrder[selectedOrder.id]?.payment??'Nespecificată'}/><DetailRow label="Starea plății" value={demoContactByOrder[selectedOrder.id]?.paymentState??'Necunoscută'}/></section>
     </div>
     <section className="oa-detail-card"><h3><ClipboardList size={18}/> Produse comandate</h3><div className="oa-table-scroll"><table><thead><tr><th>Produs</th><th>Cod</th><th>Cantitate</th><th>Preț / buc.</th><th>Total</th></tr></thead><tbody>{selectedOrder.lines.map((l,index)=>{const p=products.find(x=>x.id===l.id);return <tr key={l.id+'-'+index}><td><div className="oa-product">{p&&<img src={p.image} alt=""/>}<span><strong>{p?.nameRo??'Produs necunoscut'}</strong><small>Mărime: {selectedOrder.requestedSizes?.[index]?.size??'neînregistrată în datele demo'}</small></span></div></td><td>{l.id}</td><td>{l.qty}</td><td>{mdl(l.unit)}</td><td><strong>{mdl(l.qty*l.unit)}</strong></td></tr>})}</tbody></table></div><div className="oa-order-total"><span>Total comandă (demo)</span><strong>{mdl(selectedOrder.lines.reduce((s,l)=>s+l.qty*l.unit,0))}</strong></div></section>
     <section className="oa-detail-card"><h3><Edit3 size={18}/> Confirmarea produselor și variantelor</h3>
      <p className="oa-note">Mărimea și partea comandată sunt afișate mai sus pentru fiecare poziție. Modificați numai după confirmarea telefonică a clientului. Stocul este verificat înainte de salvare.</p>
      <OrderLineEditor key={selectedOrder.id} orderId={selectedOrder.id} lines={selectedOrder.lines.map((l,i)=>({id:l.id,qty:l.qty,unit:l.unit,variant:selectedOrder.requestedSizes?.[i]?.size??''}))} products={products.map(p=>({id:p.id,name:p.nameRo,sizes:p.sizes,category:p.category,price:p.price}))} editable={role==='admin'&&!archivedOrderIds.includes(selectedOrder.id)&&!selectedOrder.assignedWarehouseId&&!selectedOrder.fulfillmentStatus&&!selectedOrder.centralShippedAt&&(selectedOrder.status==='new'||selectedOrder.status==='processing')} onSave={lines=>saveOrderLines(selectedOrder.id,lines)}/>
     </section>
     <section className="oa-detail-card"><h3><FileText size={18}/> Observații la comandă</h3><p className="oa-order-comment">{demoContactByOrder[selectedOrder.id]?.comment??'Nu sunt disponibile comentarii pentru această înregistrare.'}</p></section>
     <section className="oa-detail-card"><h3><Truck size={18}/> Depozitul care procesează comanda</h3>
       <p className="oa-note">Toate comenzile online intră inițial la depozitul central Bălți. Numai Administrator poate atribui o comandă unei filiale. Angajații filialei văd numai comenzile alocate lor.</p>
       <p><strong>Responsabil actual: {selectedOrder.assignedWarehouseId?(warehouses.find(w=>w.id===selectedOrder.assignedWarehouseId)?.name??selectedOrder.assignedWarehouseId):'ORTOMED Bălți — depozit central'}</strong></p>
       {selectedOrder.fulfillmentStatus&&<p>Etapa filialei: <strong>{selectedOrder.fulfillmentStatus==='assigned'?'Alocată':selectedOrder.fulfillmentStatus==='preparing'?'În pregătire':'Predată clientului'}</strong></p>}
       {role==='admin'&&selectedOrder.fulfillmentStatus!=='delivered'&&<div className="oa-route-form"><label>Redirecționează către filială<select value={routingBranch} onChange={e=>{setRoutingBranch(e.target.value);setRoutingError('')}}><option value="">— Alege filiala —</option>{warehouses.filter(w=>w.active).map(w=><option key={w.id} value={w.id}>{w.name} · {w.city}</option>)}</select></label>
       {selectedOrder.lines.map((l,i)=><div key={i} className="oa-route-line"><span><b>{l.id}</b> · {products.find(p=>p.id===l.id)?.nameRo??'Produs'} · {l.qty} buc.</span><label>Mărime<select value={routingSizes[i]??selectedOrder.requestedSizes?.[i]?.size??selectedOrder.fulfillmentLines?.[i]?.size??''} onChange={e=>{setRoutingSizes(prev=>({...prev,[i]:e.target.value}));setRoutingError('')}}><option value="">Alege mărimea</option>{variantOptions(l.id,products.find(p=>p.id===l.id)?.sizes??[]).map(size=><option key={size} value={size}>{size} · disponibil {routingBranch?branchAvailable(routingBranch,l.id,size,selectedOrder.id):'—'}</option>)}</select></label></div>)}
       {routingError&&<p role="alert" className="oa-route-error">{routingError}</p>}
       <div className="oa-route-actions"><button type="button" className="oa-primary" onClick={()=>routeOrder(selectedOrder)}>Atribuie comanda filialei</button>{selectedOrder.assignedWarehouseId&&<button type="button" className="oa-outline" onClick={()=>cancelRouting(selectedOrder)}>Retrage alocarea către filială</button>}</div>
       </div>}</section>
     <section className="oa-detail-card"><h3><ClipboardList size={18}/> Procesarea comenzii</h3><div className="oa-order-status-control"><label htmlFor="oa-detail-status">Statusul comenzii</label><select id="oa-detail-status" className={'oa-status-select oa-status-'+selectedOrder.status} disabled={Boolean(selectedOrder.assignedWarehouseId)||archivedOrderIds.includes(selectedOrder.id)||selectedOrder.status==='cancelled'} value={selectedOrder.status} onChange={e=>changeOrder(selectedOrder.id,e.target.value as Order['status'])}><option value="new">Nouă</option><option value="processing">În procesare</option><option value="shipped">Expediată</option><option value="completed">Finalizată</option><option value="cancelled" disabled={role!=='admin'||Boolean(selectedOrder.assignedWarehouseId||selectedOrder.centralShippedAt||selectedOrder.fulfillmentStatus||archivedOrderIds.includes(selectedOrder.id))}>Anulată</option></select></div><p className="oa-note">Istoricul complet al modificărilor, AWB-ul, factura și comentariile interne vor fi conectate la baza de date în etapa backend.</p></section>
    </div>
    <div className="oa-order-modal-footer">{role==='admin'&&(archivedOrderIds.includes(selectedOrder.id)?<button type="button" className="oa-order-archive" onClick={()=>toggleOrderArchive(selectedOrder.id)}>Restabilește din arhivă</button>:selectedOrder.status==='new'||selectedOrder.status==='processing'?<button type="button" className="oa-order-delete" onClick={()=>deleteOrder(selectedOrder.id)} disabled={Boolean(selectedOrder.assignedWarehouseId||selectedOrder.fulfillmentStatus||selectedOrder.centralShippedAt)}><Trash2 size={16}/> Șterge comanda</button>:<button type="button" className="oa-order-archive" onClick={()=>toggleOrderArchive(selectedOrder.id)}>Arhivează comanda</button>)}<button type="button" className="oa-primary" onClick={()=>setSelectedOrderId(null)}>Închide detaliile</button></div>
   </section>
  </div>}
  {editingProduct&&<ProductEditor key={editingProduct} product={editingProduct==='__new__'?null:products.find(p=>p.id===editingProduct)} initialCost={itemById.get(editingProduct)?.cost??0} initialStock={itemById.get(editingProduct)?.stock??0} initialStockBySize={itemById.get(editingProduct)?.stockBySize} initialActive={itemById.get(editingProduct)?.active??true} onClose={()=>setEditingProduct(null)} onSave={saveProduct}/>}
  {editPartner&&<div className="oa-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setEditPartner(null)}}><form className="oa-modal" onSubmit={savePartner} aria-label="Editare partener"><div className="oa-modal-head"><h2>{partners.some(p=>p.id===editPartner.id)?'Editare partener':'Partener nou'}</h2><button type="button" onClick={()=>setEditPartner(null)} aria-label="Închide"><X size={21}/></button></div><label>Denumirea companiei *<input required value={editPartner.name} onChange={e=>setPartnerField('name',e.target.value)} placeholder="Numele companiei"/></label><label>IDNO<input value={editPartner.idno} onChange={e=>setPartnerField('idno',e.target.value)} placeholder="IDNO"/></label><div className="oa-fields-two"><label>Reducere (%)<input type="number" min="0" max="90" step="0.5" value={editPartner.discount} onChange={e=>setPartnerField('discount',Math.min(90,Math.max(0,Number(e.target.value)||0)))}/></label><label>Status<div className="oa-select-wrap"><select value={editPartner.status} onChange={e=>setPartnerField('status',e.target.value as Partner['status'])}><option value="active">Activ</option><option value="paused">Suspendat</option></select><ChevronDown size={14}/></div></label></div><label>Persoană de contact<input value={editPartner.contact} onChange={e=>setPartnerField('contact',e.target.value)}/></label><label>Email<input type="email" value={editPartner.email} onChange={e=>setPartnerField('email',e.target.value)}/></label><div className="oa-mini-summary">La un preț retail de 1.000 MDL, partenerul plătește <strong>{mdl(1000*(1-editPartner.discount/100))}</strong>.</div><div className="oa-modal-actions"><button type="button" className="oa-outline" onClick={()=>setEditPartner(null)}>Anulează</button><button className="oa-primary" type="submit"><Save size={16}/> Salvează</button></div></form></div>}
  {editingItem&&draftItem&&<div className="oa-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget){setEditingItem(null);setDraftItem(null)}}}><form className="oa-modal" onSubmit={saveItem}><div className="oa-modal-head"><h2>Stoc pe mărimi · {editingItem}</h2><button type="button" onClick={()=>{setEditingItem(null);setDraftItem(null)}} aria-label="Închide"><X size={21}/></button></div><p>{products.find(p=>p.id===editingItem)?.nameRo}</p><label>Cost de achiziție / buc. (MDL)<input required type="number" min="0" step="0.01" value={draftItem.cost} onChange={e=>setDraftItem(p=>p?{...p,cost:Math.max(0,Number(e.target.value)||0)}:p)}/></label>
 {(!hasSizeStock(itemById.get(editingItem))&&totalQuantity(itemById.get(editingItem))>0)&&<div className="oa-warning"><ShieldAlert size={17}/> Stocul anterior: {totalQuantity(itemById.get(editingItem))} buc., fără repartizare pe mărimi. Introduceți cantitățile efective înainte de salvare; datele vechi nu sunt repartizate automat.</div>}
 <div className="oa-stock-modal-grid">{(products.find(p=>p.id===editingItem)?.sizes??[]).map(size=>usesSide(editingItem)?<div key={size} style={{gridColumn:'1 / -1',border:'1px solid #cad9e6',borderRadius:10,padding:12}}><strong>Mărime {size} · Total existent: {draftItem.stockBySize?.[size]??0} buc.</strong><p style={{fontSize:12,margin:'5px 0 10px'}}>Repartizați totalul existent pe trei variante. Nu se transferă automat în Universal.</p><div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:10}}>{SIDES.map(side=><label key={side}>{side}<input type="number" inputMode="numeric" min="0" max="999999" step="1" required value={draftItem.stockByVariant?.[stockVariantKey(size,side)]??0} onChange={e=>setDraftItem(prev=>prev?{...prev,stockByVariant:{...prev.stockByVariant,[stockVariantKey(size,side)]:e.target.value===''?NaN:Number(e.target.value)}}:prev)}/></label>)}</div><small>Repartizat: {SIDES.reduce((sum,v)=>sum+(draftItem.stockByVariant?.[stockVariantKey(size,v)]??0),0)} / {draftItem.stockBySize?.[size]??0}</small></div>:<label key={size}>Mărime {size}<input type="number" inputMode="numeric" required min="0" max="999999" step="1" value={draftItem.stockBySize?.[size]??0} onChange={e=>setDraftItem(prev=>prev?{...prev,stockBySize:{...prev.stockBySize,[size]:e.target.value===''?NaN:Number(e.target.value)}}:prev)}/>{(draftItem.stockBySize?.[size]??0)===0&&<small style={{color:'#bd4550'}}>Stoc epuizat</small>}</label>)}</div>
 <div className="oa-mini-summary">Total pe mărimi: <strong>{Number.isFinite(totalQuantity(draftItem))?totalQuantity(draftItem):'—'} buc.</strong><p>Valoarea stocului: <strong>{Number.isFinite(totalQuantity(draftItem))?mdl(totalQuantity(draftItem)*draftItem.cost):'—'}</strong></p></div>
 <div className="oa-warning"><ShieldAlert size={17}/> DEMO: evidența stocului pe mărimi se salvează local. În producție mișcările de stoc vor fi înregistrate pe loturi și documente, nu prin suprascrierea cantității.</div><div className="oa-modal-actions"><button type="button" className="oa-outline" onClick={()=>{setEditingItem(null);setDraftItem(null)}}>Anulează</button><button className="oa-primary" type="submit"><Save size={16}/> Salvează stocurile</button></div></form></div>}
 </div>;
}
function Metric({icon:Icon,label,value}:{icon:typeof Wallet;label:string;value:string}){return <div className="oa-metric"><div className="oa-metric-top"><span>{label}</span><span className="oa-metric-icon"><Icon size={22}/></span></div><strong>{value}</strong><small>Date demonstrative</small></div>}
function Status({status}:{status:Order['status']}){const map={new:'Nouă',processing:'În procesare',shipped:'Expediată',completed:'Finalizată',cancelled:'Anulată'};return <span className={'oa-chip '+(status==='completed'||status==='shipped'?'good':status==='new'?'neutral':status==='cancelled'?'danger':'blue')}>{map[status]}</span>}

function DetailRow({label,value}:{label:string;value:string}){return <div className="oa-detail-row"><span>{label}</span><strong>{value}</strong></div>}
