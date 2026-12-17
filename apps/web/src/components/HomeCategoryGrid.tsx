import {Link} from 'react-router-dom';
import './HomeCategoryGrid.css';

export type HomeCategory={name:string;href:string;image?:string|null;count?:number};
type Props={categories:HomeCategory[];missingLabel?:string};

/** Displays only actual category-product images received from the catalog. */
export default function HomeCategoryGrid({categories,missingLabel='Fără fotografie'}:Props){
 return <div className="om-home-categories-grid" aria-label="Categorii de produse">
  {categories.map(category=><Link
   className="om-home-category-card"
   to={category.href}
   key={category.href}
   aria-label={`${category.name}${category.count!==undefined?` (${category.count})`:''}`}
  >
   <div className="om-home-category-media">
    {category.image?<img src={category.image} alt={category.name} loading="lazy"/>:<span className="om-home-category-empty">{missingLabel}</span>}
   </div>
   <div className="om-home-category-footer">
    <span className="om-home-category-title">{category.name}</span>
    {category.count!==undefined&&<span className="om-home-category-count">{category.count}</span>}
   </div>
  </Link>)}
 </div>;
}
