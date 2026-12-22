import {deviceLabel,type Device} from './device'
import {useId,useState} from 'react'
import dental from '../dental.json'

export type ToothEvent={tooth:number,state:string,care:string}
export type RecordEntry={id:number,author:string,created:string,history:string,allergies:string,notes:string,plan:string,device?:Device|null,teeth:ToothEvent[]}
export type HistoryItem=ToothEvent & {created:string,author:string}
export const toothStates=dental.states
export function toothHistory(entries:RecordEntry[]){
  const history=new Map<number,HistoryItem[]>()
  for(const entry of entries){
    if(entry.device)for(const tooth of entry.device.teeth){
      const list=history.get(tooth)??[]
      list.push({tooth,state:'',care:(entry.device.done?'Réalisé':'Prévu')+' · '+deviceLabel(entry.device),created:entry.created,author:entry.author})
      history.set(tooth,list)
    }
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
  for(const [n,list] of history) {
    const latest=list.find(item=>item.state)
    if(latest)states.set(n,latest.state)
  }
  return states
}

type Props={
  states:Map<number,string>
  selected:number|null
  onSelect?:(n:number|null)=>void
  modified?:number[]
  selection?:number[]
  onArcade?:(row:number[])=>void
}
// Crown and root silhouettes, in order from incisors to molars.
const roots=[
  'M13 34 C15 20 14 5 20 3 C25 3 24 22 27 34Z',
  'M12 35 C15 20 13 3 20 1 C26 3 24 20 28 35Z',
  'M9 35 C12 24 8 5 13 4 Q16 3 20 23 Q26 1 29 5 C32 8 27 25 31 35Z',
  'M6 35 C10 20 2 5 8 4 C13 2 14 20 20 21 C25 20 26 2 32 4 C37 6 30 24 34 35Z'
]
const crowns=[
  'M10 39 Q10 29 20 30 Q30 29 30 39 L32 54 Q32 60 28 60 Q20 59 12 60 Q8 60 8 54Z',
  'M8 43 Q9 30 20 30 Q31 30 32 43 L33 51 Q33 54 20 62 Q7 54 7 51Z',
  'M6 40 Q8 29 20 31 Q32 29 34 40 C39 54 31 64 21 58 C11 64 2 54 6 40Z',
  'M3 41 Q6 29 20 31 Q34 29 37 41 C41 54 34 63 26 59 Q20 63 14 59 C6 63 -1 54 3 41Z'
]
function ToothArt({kind,state}:{kind:number,state:string}){
  const id=useId()
  return <svg viewBox="0 0 40 66" aria-hidden="true" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round">
    <defs>
      <linearGradient id={id}>
        <stop stopColor="#6f8da4" stopOpacity=".32"/>
        <stop offset=".32" stopColor="white" stopOpacity=".38"/>
        <stop offset=".68" stopColor="white" stopOpacity="0"/>
        <stop offset="1" stopColor="#446276" stopOpacity=".25"/>
      </linearGradient>
    </defs>
    {state==='Implant'?<g fill="#bad1df"><path d="M17 4H23L27 33H13Z"/><path d="M15 10L25 8M14 16L26 14M13 22L27 20M12 28L28 26"/></g>:
      <path d={roots[kind]} fill="#e7e0d3" stroke="#948c80"/>}
    <path d={crowns[kind]} fill="var(--enamel)"/>
    <path d={crowns[kind]} fill={'url(#'+id+')'} stroke="none"/>
    <path d={kind>1?'M11 38 Q15 35 21 36 M14 58 Q17 54 16 48 M26 58 Q23 54 24 48':'M15 38 Q14 42 14 50'} fill="none" strokeLinecap="round" opacity=".44"/>
    {state==='Absente'&&<path d="M4 28L36 60M36 28L4 60" stroke="#833b38" strokeWidth="3"/>}
  </svg>
}
function toothKind(n:number){
  const pos=n%10
  return pos<=2?0:pos===3?1:pos<6&&n<50?2:3
}

export function Odontogram({states,selected,onSelect,modified=[],selection,onArcade}:Props){
  const [primary,setPrimary]=useState((selection?.[0]??selected??0)>50)
  const rows=primary?dental.primary:dental.permanent
  const state=(n:number)=>states.get(n)??'Non évaluée'
  function switchSet(milk:boolean){
    if(milk===primary)return
    setPrimary(milk)
    if(!selection)onSelect?.(null)
  }
  return <div className="odontogram">
    <div className="chartHead">
      {['Permanentes','Dents de lait'].map((title,i)=>
        <button key={title} type="button" aria-pressed={primary===Boolean(i)} onClick={()=>switchSet(Boolean(i))}>{title}</button>)}
    </div>
    {onArcade&&<div className="arch-tools">
      {rows.map((row,i)=><button key={i} type="button" className="outline" onClick={()=>onArcade(row)}>
        {i?'Toute l’arcade inférieure':'Toute l’arcade supérieure'}
      </button>)}
    </div>}
    <div className="archScroll">
      <div className={'arches'+(primary?' milk':'')}>
        <div className="sides"><small>Droite du patient</small><small>Gauche du patient</small></div>
        {rows.map((row,index)=><div key={index} role="group" aria-label={index?'Arcade inférieure':'Arcade supérieure'} className={'arch '+(index?'lower':'upper')}>
          <span className="arch-caption">{index?'Arcade inférieure':'Arcade supérieure'}</span>
          {row.map(n=>{
            const kind=toothKind(n)
            const marked=selection?selection.includes(n):selected===n
            const changed=modified.includes(n)
            const caption='Dent '+n+' : '+state(n)+(changed?' · modifiée':'')
            return <button key={n} type="button" aria-label={caption} title={caption} aria-pressed={marked}
              data-state={state(n)} className={'tooth'+(marked?' selected-tooth':'')+(changed?' modified':'')+(n===row[row.length/2]?' gap':'')} onClick={()=>onSelect?.(n)}>
              <ToothArt kind={kind} state={state(n)}/><small>{n}</small>
            </button>
          })}
        </div>)}
      </div>
    </div>
    <div className="legend">{dental.states.map(s=><small key={s} data-state={s}><i/>{s}</small>)}</div>
  </div>
}
