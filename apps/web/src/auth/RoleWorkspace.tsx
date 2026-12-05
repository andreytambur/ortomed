import {useEffect,useState} from 'react';
import {api} from './api';
import type {BranchListResponse} from './api';
import type {AuthResponse,AuthRole} from './api';

const moduleDescriptions:Record<AuthRole,{heading:string;summary:string;modules:{title:string;description:string;permission?:string}[]}>= {
 admin:{heading:'Panou administrator',summary:'Controlul conturilor și al drepturilor. Vânzările la tejghea sunt conectate la PostgreSQL; alte operațiuni sunt încă în integrare.',modules:[
  {title:'Utilizatori și roluri',description:'Conturi, roluri, filiale și medici asociați — funcțional prin PostgreSQL.',permission:'users:manage'},
  {title:'Filiale și locații',description:'Creați sau editați locații. Angajații sunt asociați cu un ID stabil și verificat de server.',permission:'users:manage'},
  {title:'Casă și ture',description:'Deschidere și închidere tură, numerar și încasări din vânzările API.',permission:'cash:write'},
  {title:'Vânzări și comenzi',description:'Vânzări la tejghea prin API; comenzile online se vor integra separat.',permission:'sales:write'},
  {title:'Catalog și stocuri',description:'Catalog, variante și corecții de stoc prin PostgreSQL. Transferurile, vânzările și retururile sunt integrate.',permission:'stock:manage'},
  {title:'Transferuri între filiale',description:'Expediere, tranzit și confirmarea recepției prin API și PostgreSQL.'},
  {title:'Informări către medici',description:'Mesaje despre produse și priorități vizibile doar medicilor selectați.',permission:'bulletins:write'},
  {title:'Medici și salarizare',description:'Registru de medici și estimarea confidențială a componentei variabile din vânzările recomandate.',permission:'medical:payroll'}]},
 sales:{heading:'Spațiu manager vânzări',summary:'Vizualizați drepturile de gestionare; operațiunile reale vor fi activate numai după migrarea lor pe server.',modules:[
  {title:'Comenzi și clienți',description:'În pregătire: procesare comenzi prin API cu audit.',permission:'orders:write'},
  {title:'Vânzări',description:'Vânzări la tejghea în filiala asociată, cu tură deschisă.',permission:'sales:write'},
  {title:'Catalog și stocuri',description:'Vizualizare stoc disponibil pe locație.'},
  {title:'Casă și ture',description:'Activ prin PostgreSQL, cu încasări din vânzările API.',permission:'cash:write'},
  {title:'Transferuri între filiale',description:'Vizualizarea și confirmarea transferurilor recepționate la filiala atribuită.'}]},
 branch:{heading:'Spațiu vânzător',summary:'Contul este asociat unei singure filiale. Vânzările din alte locații nu vor fi permise.',modules:[
  {title:'Vânzare la tejghea',description:'Activ: numai filiala atribuită și numai cu tură de casă deschisă.',permission:'sales:write'},
  {title:'Comenzi',description:'În pregătire: procesare doar pentru filiala atribuită.',permission:'orders:write'},
  {title:'Catalog și stocuri',description:'Vizualizarea stocului atribuit, fără drept de modificare.'},
  {title:'Casă și ture',description:'Activ prin PostgreSQL: ture și operațiuni de numerar. Retururile sunt integrate în PostgreSQL.',permission:'cash:write'}]},
 doctor:{heading:'Cabinet medic consultant',summary:'Cont personal: numai datele medicului asociat, fără acces la vânzările altor colaboratori.',modules:[
  {title:'Informări ORTOMED',description:'Mesaje publicate de administrator pentru acest medic. Telegram va fi conectat ulterior.',permission:'bulletins:read'},
  {title:'Raport personal',description:'Activ prin PostgreSQL: numai vânzările și estimările proprii, filtrate de server după ID medic.',permission:'medical:self'}]}
};

export default function RoleWorkspace({session,onUsers,onBranches,onCash,onInventory,onTransfers,onSales,onMedical,onBulletins}:{session:AuthResponse;onUsers:()=>void;onBranches:()=>void;onCash:()=>void;onInventory:()=>void;onTransfers:()=>void;onSales:()=>void;onMedical:()=>void;onBulletins:()=>void}){
 const {user,permissions}=session;
 const [branchName,setBranchName]=useState<string|null>(null);
 useEffect(()=>{let active=true;if(user.branchId){api<BranchListResponse>('/api/branches').then(r=>{if(active)setBranchName(r.branches.find(b=>b.id===user.branchId)?.name||null)}).catch(()=>{})}return()=>{active=false}},[user.branchId]);
 const view=moduleDescriptions[user.role];
 return <>
  <section className="om-auth-panel om-role-hero"><div className="om-role-overline">ORTOMED · Spațiu pe roluri</div><h2>{view.heading}</h2><p>{view.summary}</p>
   <div className="om-role-facts"><span><strong>Rol:</strong> {user.role==='branch'?'Vânzător filială':user.role==='sales'?'Manager vânzări':user.role==='doctor'?'Medic consultant':'Administrator'}</span>
   {user.branchId&&<span><strong>Filială atribuită:</strong> {branchName||user.branchId}</span>}
   {user.doctorId&&<span><strong>ID medic:</strong> {user.doctorId}</span>}
   <span><strong>Autentificare:</strong> PostgreSQL / API</span></div>
  </section>
  <div className="om-role-grid">{view.modules.filter(m=>!m.permission||permissions.includes(m.permission)).map(m=><section key={m.title} className="om-auth-panel om-role-card"><div className="om-role-card-head"><h3>{m.title}</h3><span className={['Utilizatori și roluri','Filiale și locații','Casă și ture','Catalog și stocuri','Transferuri între filiale','Vânzări','Vânzare la tejghea','Vânzări și comenzi','Medici și salarizare','Raport personal','Informări ORTOMED','Informări către medici'].includes(m.title)?'om-role-ready':'om-role-pending'}>{['Utilizatori și roluri','Filiale și locații','Casă și ture','Catalog și stocuri','Transferuri între filiale','Vânzări','Vânzare la tejghea','Vânzări și comenzi','Medici și salarizare','Raport personal','Informări ORTOMED','Informări către medici'].includes(m.title)?'Activ':'Integrare API'}</span></div><p>{m.description}</p>{(m.title==='Vânzări' || m.title==='Vânzare la tejghea' || m.title==='Vânzări și comenzi')&&permissions.includes('sales:write')&&<button type="button" className="om-role-action" onClick={onSales}>Deschide vânzările</button>}{(m.title==='Medici și salarizare'||m.title==='Raport personal')&&<button type="button" className="om-role-action" onClick={onMedical}>Deschide raportul</button>}{(m.title==='Informări ORTOMED'||m.title==='Informări către medici')&&<button type="button" className="om-role-action" onClick={onBulletins}>Deschide informările</button>}{m.title==='Utilizatori și roluri'&&<button type="button" className="om-role-action" onClick={onUsers}>Deschide gestionarea</button>}{m.title==='Filiale și locații'&&<button type="button" className="om-role-action" onClick={onBranches}>Deschide filialele</button>}{m.title==='Casă și ture'&&<button type="button" className="om-role-action" onClick={onCash}>Deschide casa</button>}{m.title==='Transferuri între filiale'&&<button type="button" className="om-role-action" onClick={onTransfers}>Deschide transferurile</button>}{m.title==='Catalog și stocuri'&&<button type="button" className="om-role-action" onClick={onInventory}>Deschide catalogul</button>}</section>)}</div>
  <section className="om-auth-panel om-role-safety"><h3>Separarea datelor și a drepturilor</h3><p>Acest spațiu utilizează sesiunea și permisiunile trimise de server. Niciun modul DEMO bazat pe localStorage nu este disponibil ca operațiune securizată. Accesul la date comerciale reale se va activa doar după implementarea verificărilor API pentru fiecare acțiune și locație.</p></section>
 </>
}
