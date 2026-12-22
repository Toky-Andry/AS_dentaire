import {CalendarDays,Users,Clock3,CheckCheck,ArrowUpRight,CalendarPlus,Armchair} from 'lucide-react'
import type {Visit,State} from './main'

type Props={
  state:State
  openAgenda:(day:string)=>void
  openPatients:()=>void
  waiting:()=>void
  add:()=>void
  change:(id:number,status:string)=>void
  busy:boolean
}

export function Dashboard({state,openAgenda,openPatients,waiting,add,change,busy}:Props){
  const {patients,visits,upcoming}=state
  const active=visits.filter(v=>v.status!=='Annulé')
  const queue=active.filter(v=>v.status==='En attente')
  const ongoing=active.filter(v=>v.status==='En consultation')
  const finished=active.filter(v=>v.status==='Terminé')
  const remaining=active.filter(v=>v.status==='Prévu')
  const next=remaining[0]
  const cards=[
    {title:'Rendez-vous',count:active.length,icon:CalendarDays,action:()=>openAgenda('')},
    {title:'En attente',count:queue.length,icon:Clock3,action:waiting},
    {title:'Terminés',count:finished.length,icon:CheckCheck,action:()=>openAgenda('')},
    {title:'Dossiers patients',count:patients.length,icon:Users,action:openPatients}
  ]
  function visitRow(v:Visit){
    const next=v.status==='Prévu'?'En attente':v.status==='En attente'?'En consultation':'Terminé'
    return <div className="row" key={v.id}>
      <div className="time"><strong>{String(Math.floor(v.start/60)).padStart(2,'0')}:{String(v.start%60).padStart(2,'0')}</strong><small>{v.duration} min</small></div>
      <div className="grow"><strong>{v.name}</strong><small>{v.reason}</small></div>
      <button className="outline" disabled={busy} onClick={()=>change(v.id,next)}>
        {next==='En attente'?'Arrivée':next==='En consultation'?'Commencer':'Terminer'}
      </button>
    </div>
  }
  return <>
    <section className="day-overview" aria-label="Avancement de la journée">
      <div>
        <small>PROCHAIN RENDEZ-VOUS PRÉVU</small>
        {next?<><h2>{String(Math.floor(next.start/60)).padStart(2,'0')} h {String(next.start%60).padStart(2,'0')} · {next.name}</h2>
          <span>{next.reason} · {next.duration} min</span></>:<h2>Aucun rendez-vous à venir aujourd’hui</h2>}
      </div>
      <div className="day-progress">
        <strong>{finished.length} / {active.length} terminés</strong>
        <progress value={finished.length} max={active.length||1} aria-label="Rendez-vous terminés"/>
        <button onClick={()=>openAgenda('')}>Voir l’agenda <ArrowUpRight/></button>
      </div>
    </section>
    <div className="cards">{cards.map(({title,count,icon:Icon,action})=>
      <button key={title} onClick={action}><Icon/><span><small>{title}</small><b>{count}</b></span></button>
    )}</div>
    <div className="layout">
      <section>
        <article>
          <div className="line"><h2>Programme du jour</h2><button className="link" onClick={()=>openAgenda('')}>Agenda <ArrowUpRight/></button></div>
          {!remaining.length&&!ongoing.length&&!queue.length&&<div className="empty">
            <CalendarPlus/><h2>{finished.length?'Journée terminée':'Aucune visite en cours ou prévue'}</h2>
            <p>{patients.length?'Tu peux réserver un nouveau créneau.':'Commence par créer un dossier pour planifier une visite.'}</p>
            <button className="primary" onClick={add}>{patients.length?'Planifier une visite':'Créer un dossier'}</button>
          </div>}
          {[[ongoing,'En consultation'],[queue,'En attente'],[remaining,'À recevoir']].map(([rows,title])=>{
            const list=rows as Visit[]
            return list.length>0&&<div key={String(title)}><h3>{String(title)}</h3>{list.map(visitRow)}</div>
          })}
        </article>
      </section>
      <section>
        <article className="queue"><Armchair/><h2>Salle d’attente</h2>
          <p>{queue.length?queue.map(v=>v.name).join(' · '):'Personne en attente'}</p>
          <button onClick={waiting}>Ouvrir la salle <ArrowUpRight/></button>
        </article>
        <article><h2>Après aujourd’hui</h2>
          {!upcoming.length&&<p>Aucune visite planifiée.</p>}
          {upcoming.map(v=><button key={v.id} className="upcoming" onClick={()=>openAgenda(v.day)}>
            <span>{v.day.slice(8)}/{v.day.slice(5,7)}</span><div className="grow">{v.name}<small>{Math.floor(v.start/60)} h {String(v.start%60).padStart(2,'0')} · {v.reason}</small></div><ArrowUpRight/>
          </button>)}
        </article>
      </section>
    </div>
  </>
}
