import {useEffect,useRef,useState,type FormEvent} from 'react'
import {ChevronLeft,ChevronRight,Plus,RefreshCw,X} from 'lucide-react'
import {api} from './Access'

type Entry={id:number,day:string,kind:'income'|'expense',label:string,category:string,amount:number,author:string,cancelled:string|null,cancelledBy:string|null}
type Report={month:string,entries:Entry[]}
const ar=(n:number)=>n.toLocaleString('fr-FR')+' Ar'
const today=()=>new Date(Date.now()+10800000).toISOString().slice(0,10)
const dayLabel=(day:string)=>new Date(day+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long'})
const errorText=(e:unknown)=>e instanceof Error?e.message:'Service indisponible'

export function totals(entries:Entry[]){
  let income=0,expense=0
  for(const e of entries){
    if(e.cancelled)continue
    if(e.kind==='income')income+=e.amount
    else expense+=e.amount
  }
  return {income,expense,net:income-expense}
}

export function Ledger({report,day,select,cancel,busy}:{report:Report,day:string,select:(day:string)=>void,cancel:(id:number)=>void,busy:boolean}){
  const {month,entries}=report
  const start=new Date(month+'-01T12:00:00')
  const count=new Date(start.getFullYear(),start.getMonth()+1,0).getDate()
  const byDay=new Map<string,Entry[]>()
  for(const entry of entries){
    const list=byDay.get(entry.day)??[]
    list.push(entry)
    byDay.set(entry.day,list)
  }
  const days=Array.from({length:count},(_,i)=>{
    const date=month+'-'+String(i+1).padStart(2,'0')
    return {date,...totals(byDay.get(date)??[])}
  })
  const max=Math.max(1,...days.flatMap(d=>[d.income,d.expense]))
  const visible=day?byDay.get(day)??[]:entries
  const {income,expense,net}=totals(visible)
  return <>
    <div className="line period"><strong>{day?dayLabel(day):'Mois entier'}</strong>
      {month===today().slice(0,7)&&<button onClick={()=>select(today())}>Aujourd’hui</button>}
      {day&&<button onClick={()=>select('')}>Voir tout le mois</button>}
    </div>
    <div className="cashTotals" aria-live="polite">
      <article><small>Recettes encaissées</small><b>{ar(income)}</b></article>
      <article><small>Dépenses réglées</small><b>{ar(expense)}</b></article>
      <article><small>Solde de la période</small><b>{ar(net)}</b></article>
    </div>
    <article>
      <div className="line"><h2>Activité du mois</h2><small className="keyIn">Recettes</small><small className="keyOut">Dépenses</small></div>
      <div className="chartScroll"><div className="cashChart">
        {days.map(({date,income,expense},i)=>{
          const description=dayLabel(date)+' · Recettes '+ar(income)+' · Dépenses '+ar(expense)
          return <button key={date} title={description} aria-label={description} aria-pressed={day===date} onClick={()=>select(date===day?'':date)}>
            <svg viewBox="0 0 20 100" preserveAspectRatio="none" aria-hidden="true">
              {[income,expense].map((amount,j)=>{
                const height=amount?Math.max(1,amount/max*98):0
                return <rect key={j} x={1+j*10} y={100-height} width="8" height={height} rx="2" fill={j?'#ce773a':'#08796e'}/>
              })}
            </svg>{i+1}
          </button>
        })}
      </div></div>
      <small>Choisis un jour pour afficher ses totaux et ses mouvements.</small>
    </article>
    <article><h2>Journal des mouvements</h2>
      {!visible.length&&<p>Aucun mouvement sur cette période.</p>}
      {visible.map(e=><div key={e.kind+e.id} className="row">
        <small>{e.day.slice(8)}/{e.day.slice(5,7)}</small>
        <div className="grow"><strong>{e.label}</strong>
          <small>{e.category} · {e.author}{e.cancelled?' · Annulée par '+e.cancelledBy:''}</small></div>
        {e.cancelled?<s>{ar(e.amount)}</s>:<b className={e.kind}>{e.kind==='income'?'+':'−'} {ar(e.amount)}</b>}
        {e.kind==='expense'&&!e.cancelled&&<button disabled={busy} className="outline" onClick={()=>cancel(e.id)}>Annuler</button>}
      </div>)}
    </article>
  </>
}

export function Finance(){
  const [month,setMonth]=useState(today().slice(0,7))
  const [day,select]=useState('')
  const [report,setReport]=useState<Report>()
  const [error,fail]=useState('')
  const [busy,lock]=useState(false)
  const [open,show]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const version=useRef(0)
  async function load(){
    const token=++version.current
    fail('')
    try{
      const result=await api('finance?month='+month)
      if(version.current===token)setReport(result)
    }catch(e){if(version.current===token){setReport(undefined);fail(errorText(e))}}
  }
  useEffect(()=>{void load()},[month])
  useEffect(()=>{if(open)dialog.current?.showModal()},[open])
  function move(step:number){
    const d=new Date(month+'-01T12:00:00Z')
    d.setUTCMonth(d.getUTCMonth()+step)
    setMonth(d.toISOString().slice(0,7));select('')
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const data=Object.fromEntries(new FormData(e.currentTarget))
    const date=String(data.day)
    lock(true);fail('')
    try{
      await api('expenses',{...data,amount:Number(data.amount)})
      show(false);select(date);setMonth(date.slice(0,7))
      if(date.startsWith(month))await load()
    }catch(e){fail(errorText(e))}
    finally{lock(false)}
  }
  async function cancel(id:number){
    if(!confirm('Annuler cette dépense ? Elle restera visible dans le journal et sera exclue des totaux.'))return
    lock(true);fail('')
    try{await api('expenses/cancel',{id});await load()}
    catch(e){fail(errorText(e))}
    finally{lock(false)}
  }
  return <div className="finance">
    <div className="line">
      <button disabled={busy} aria-label="Mois précédent" onClick={()=>move(-1)}><ChevronLeft/></button>
      <strong className="cap">{new Date(month+'-01T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}</strong>
      <button disabled={busy||month>=today().slice(0,7)} aria-label="Mois suivant" onClick={()=>move(1)}><ChevronRight/></button>
      <button disabled={busy} aria-label="Actualiser" onClick={()=>void load()}><RefreshCw/></button>
      <button className="primary" disabled={busy} onClick={()=>{fail('');show(true)}}><Plus/>Nouvelle dépense</button>
    </div>
    {error&&!open&&<p role="alert">{error}</p>}
    {report?.month===month?<Ledger report={report} day={day} select={select} cancel={cancel} busy={busy}/>:!error&&<p>Chargement…</p>}
    {open&&<dialog ref={dialog} aria-labelledby="expenseTitle" onCancel={e=>{e.preventDefault();if(!busy)show(false)}}>
      <div className="line"><h2 id="expenseTitle">Nouvelle dépense</h2><button disabled={busy} aria-label="Fermer" onClick={()=>show(false)}><X/></button></div>
      <form onSubmit={submit}>
        <label>Date du règlement<input name="day" type="date" max={today()} defaultValue={day&&day<=today()?day:today()} required/></label>
        <label>Catégorie<select name="category">{['Fournitures','Laboratoire','Loyer','Personnel','Entretien','Autre'].map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Libellé<input name="label" maxLength={120} required placeholder="Ex. Achat de gants"/></label>
        <label>Montant (Ar)<input name="amount" type="number" min="1" max="1000000000" step="1" required/></label>
        {error&&<p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Enregistrer la dépense</button>
      </form>
    </dialog>}
  </div>
}
