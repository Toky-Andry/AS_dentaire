import {useEffect,useRef,useState} from 'react'
import {Bell,CalendarClock,ChevronRight,Receipt,Package,CalendarX,RefreshCw,X} from 'lucide-react'
import {api} from './Access'

type Snapshot={day:string,visits:number,unpaid:number,stock?:{empty:number,low:number,soon:number,expired:number}}
export type Destination={page:'agenda'|'stock'|'billing',filter?:number,day?:string}
export function Notifications({open}:{open:(destination:Destination)=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [snapshot,set]=useState<Snapshot>()
  const [error,fail]=useState(false)
  const [refresh,reload]=useState(0)
  useEffect(()=>{
    let generation=0
    async function load(){
      if(document.hidden)return
      const id=++generation
      try{
        const data=await api('notifications')
        if(generation===id){set(data);fail(false)}
      }catch{if(generation===id)fail(true)}
    }
    void load()
    const timer=setInterval(load,60000)
    document.addEventListener('visibilitychange',load)
    window.addEventListener('alerts-changed',load)
    return ()=>{
      generation++
      clearInterval(timer)
      document.removeEventListener('visibilitychange',load)
      window.removeEventListener('alerts-changed',load)
    }
  },[refresh])
  const s=snapshot?.stock
  const categories:{icon:typeof Bell,label:string,count?:number,target:Destination}[]=[
    {icon:CalendarClock,label:'Rendez-vous dans l’heure · aujourd’hui',count:snapshot?.visits,target:{page:'agenda',day:snapshot?.day}},
    {icon:Receipt,label:'Factures avec solde à régler · Ar',count:snapshot?.unpaid,target:{page:'billing'}},
    {icon:CalendarX,label:'Articles avec lots périmés',count:s?.expired,target:{page:'stock',filter:4}},
    {icon:Package,label:'Articles en rupture',count:s?.empty,target:{page:'stock',filter:1}},
    {icon:Package,label:'Articles en stock faible',count:s?.low,target:{page:'stock',filter:2}},
    {icon:CalendarClock,label:'Articles à péremption proche · 30 jours',count:s?.soon,target:{page:'stock',filter:3}}
  ]
  const items=categories.filter(item=>item.count)
  const update=()=>reload(n=>n+1)
  return <>
    <button className="notice-bell outline" aria-label="Notifications" title="Notifications" aria-haspopup="dialog"
      onClick={()=>{update();dialog.current?.showModal()}}>
      <Bell/>{error?<b>!</b>:items.length>0&&<b aria-label="Rubriques en alerte">{items.length}</b>}
    </button>
    <dialog ref={dialog} className="notices" aria-labelledby="notice-title">
      <div className="line"><Bell/><h2 id="notice-title">Notifications</h2>
        <button aria-label="Actualiser les notifications" onClick={update}><RefreshCw/></button>
        <button aria-label="Fermer les notifications" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      {error?<p role="alert">Notifications indisponibles. Réessaie dans un instant.</p>:!snapshot?<p>Chargement…</p>:!items.length?<p>Aucune alerte pour le moment.</p>:
        items.map(({icon:Icon,label,count,target})=><button className="notice-entry" key={label} onClick={()=>{
          dialog.current?.close()
          open(target)
        }}><Icon/><span>{label}</span><b>{count}</b><ChevronRight/></button>)}
      <small>Actualisation automatique chaque minute. La cloche indique le nombre de rubriques en alerte.</small>
    </dialog>
  </>
}
