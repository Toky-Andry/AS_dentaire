import {useState} from 'react'
import dental from '../dental.json'

export type ToothEvent={tooth:number,state:string,care:string}
export type RecordEntry={id:number,author:string,created:string,history:string,allergies:string,notes:string,plan:string,teeth:ToothEvent[]}
export type HistoryItem=ToothEvent & {created:string,author:string}
export const toothStates=dental.states
export function toothHistory(entries:RecordEntry[]){
  const history=new Map<number,HistoryItem[]>()
  for(const entry of entries){
    for(const change of entry.teeth??[]){
      const list=history.get(change.tooth)??[]
      list.push({...change,created:entry.created,author:entry.author})
      history.set(change.tooth,list)
    }
  }
  return history
}
export function currentStates(history:Map<number,HistoryItem[]>){
  const states=new Map<number,string>()
  for(const [n,list] of history) if(list.length) states.set(n,list[0].state)
  return states
}

type Props={
  states:Map<number,string>
  selected:number|null
  onSelect?:(n:number|null)=>void
  modified?:number[]
}
const shapes=[
  'M10 36 Q7 31 10 22 L14 5 Q16 0 18 5 L22 22 Q25 31 22 36 Q16 39 10 36Z',
  'M7 30 Q6 26 10 20 L14 4 Q16 0 18 4 L22 20 Q26 26 25 30 L16 39Z',
  'M6 34 Q4 29 8 21 L10 5 Q11 1 13 5 L16 17 L20 5 Q23 1 23 6 L24 21 Q29 29 26 34 Q22 40 16 36 Q10 40 6 34Z',
  'M3 33 Q1 27 5 20 L5 6 Q6 1 9 5 L14 17 Q16 21 18 17 L23 5 Q26 1 27 6 L27 20 Q31 27 29 33 Q25 40 16 36 Q7 40 3 33Z'
]
function toothKind(n:number){
  const pos=n%10
  return pos<=2?0:pos===3?1:pos<6&&n<50?2:3
}

export function Odontogram({states,selected,onSelect,modified=[]}:Props){
  const [primary,setPrimary]=useState((selected??0)>50)
  const rows=primary?dental.primary:dental.permanent
  const state=(n:number)=>states.get(n)??'Non évaluée'
  function switchSet(milk:boolean){
    if(milk===primary)return
    setPrimary(milk)
    onSelect?.(null)
  }
  return <div className="odontogram">
    <div className="chartHead">
      {['Permanentes','Dents de lait'].map((title,i)=>
        <button key={title} type="button" aria-pressed={primary===Boolean(i)} onClick={()=>switchSet(Boolean(i))}>{title}</button>)}
    </div>
    <div className="archScroll">
      <div className={'arches'+(primary?' milk':'')}>
        <div className="sides"><small>Droite du patient</small><small>Gauche du patient</small></div>
        {rows.map((row,index)=><div key={index} role="group" aria-label={index?'Arcade inférieure':'Arcade supérieure'} className={'arch '+(index?'lower':'upper')}>
          {row.map(n=>{
            const kind=toothKind(n)
            const changed=modified.includes(n)
            const caption='Dent '+n+' : '+state(n)+(changed?' · modifiée':'')
            return <button key={n} type="button" aria-label={caption} title={caption} aria-pressed={selected===n}
              data-state={state(n)} className={'tooth'+(selected===n?' selected-tooth':'')+(changed?' modified':'')+(n===row[row.length/2]?' gap':'')} onClick={()=>onSelect?.(n)}>
              <svg viewBox="0 0 32 42" aria-hidden="true" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
                <path d={shapes[kind]}/>
                <path d={kind<2?'M10 24 Q16 27 22 24':'M6 23 Q16 26 26 23'} fill="none" opacity=".65"/>
                {state(n)==='Implant'&&<path d="M16 6V22M12 9H20M12 14H20M12 19H20" strokeWidth="2"/>}
                {state(n)==='Absente'&&<path d="M3 8L29 34M29 8L3 34" strokeWidth="2.5"/>}
              </svg><small>{n}</small>
            </button>
          })}
        </div>)}
      </div>
    </div>
    <div className="legend">{dental.states.map(s=><small key={s} data-state={s}><i/>{s}</small>)}</div>
  </div>
}
