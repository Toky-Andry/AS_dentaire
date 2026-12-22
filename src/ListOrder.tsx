import {ArrowDownWideNarrow} from 'lucide-react'

export type Order='recent'|'oldest'|'name'
const names=new Intl.Collator('fr',{numeric:true,sensitivity:'base'})

// The API returns newest first. Only reorder the filtered list for an explicit choice.
export function orderRows<T extends {id:number,name:string}>(rows:T[],order:Order){
  if(order==='recent')return rows
  if(order==='oldest')return [...rows].reverse()
  return [...rows].sort((a,b)=>names.compare(a.name,b.name)||b.id-a.id)
}

export function ListOrder({label,order,change}:{label:string,order:Order,change:(value:Order)=>void}){
  return <div className="list-order">
    <ArrowDownWideNarrow aria-hidden="true"/>
    <select aria-label={label} value={order} onChange={e=>change(e.target.value as Order)}>
      <option value="recent">Plus récents d’abord</option>
      <option value="oldest">Plus anciens d’abord</option>
      <option value="name">Patient de A à Z</option>
    </select>
  </div>
}
