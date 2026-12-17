import {Link} from 'react-router-dom';
import {Activity, Bone, Footprints, Hand, HeartPulse, Package, PersonStanding, ShieldPlus, Shirt, Waves} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import './HomeCategoryGrid.css';

export type HomeCategory={name:string;href:string;image?:string|null;count?:number};
type Props={categories:HomeCategory[];missingLabel?:string};

function categoryIcon(name:string):LucideIcon{
 const n=name.toLocaleLowerCase('ro').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 if(/bran[tț]ur|talpi|plantar|picior/.test(n))return Footprints;
 if(/ciorap|compres/.test(n))return Waves;
 if(/genunch/.test(n))return Activity;
 if(/glezn/.test(n))return Footprints;
 if(/cervical|gat|cap/.test(n))return PersonStanding;
 if(/mana|deget|incheietur/.test(n))return Hand;
 if(/cot|brat/.test(n))return Bone;
 if(/lombar|spate|coloan/.test(n))return ShieldPlus;
 if(/toracic|piept/.test(n))return HeartPulse;
 if(/umar/.test(n))return Shirt;
 return Package;
}

/** Reuses the real category data, photo URLs, and links supplied by Home.tsx. */
export default function HomeCategoryGrid({categories,missingLabel='Fără fotografie'}:Props){
 return <div className="om-home-categories-grid" aria-label="Categorii de produse">
  {categories.map(category=>{
   const Icon=categoryIcon(category.name);
   return <Link className="om-home-category-card" to={category.href} key={category.href} aria-label={category.name}>
    <span className="om-home-category-media">
     {category.image?<img src={category.image} alt={category.name} loading="lazy"/>:<span className="om-home-category-empty">{missingLabel}</span>}
    </span>
    <span className="om-home-category-info">
     <Icon className="om-home-category-icon" size={27} strokeWidth={1.8} aria-hidden="true"/>
     <span className="om-home-category-title">{category.name}</span>
    </span>
   </Link>;
  })}
 </div>;
}
