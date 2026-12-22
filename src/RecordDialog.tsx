import {useState,useEffect,useRef,type FormEvent} from 'react'
import {createPortal} from 'react-dom'
import {X,Plus,ClipboardList,Pill,Printer} from 'lucide-react'
import {api} from './Access'
import {Odontogram,toothHistory,currentStates,toothStates,type RecordEntry,type ToothEvent,type HistoryItem} from './Odontogram'

type Props={patient:{id:number,name:string},close:()=>void}
type RxLine={drug:string,dosage:string,duration:string}
type Prescription={id:number,patient:number,author:string,created:string,lines:RxLine[]}
const blankRx=():RxLine=>({drug:'',dosage:'',duration:''})

function ToothLog({items}:{items:HistoryItem[]}){
  return <ul>{items.map((item,i)=><li key={i}>
    <small>{new Date(item.created).toLocaleString('fr-FR')} · {item.author}</small>
    <b>{item.state}</b>{item.care&&<> — {item.care}</>}
  </li>)}</ul>
}

export function RecordDialog({patient,close}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const sheet=useRef<HTMLDialogElement>(null)
  const [entries,setEntries]=useState<RecordEntry[]>()
  const [editing,edit]=useState(false)
  const [dirty,setDirty]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,fail]=useState('')
  const [selected,select]=useState<number|null>(null)
  const [draft,setDraft]=useState<ToothEvent[]>([])
  const [pick,setPick]=useState('Non évaluée')
  const [care,setCare]=useState('')
  const [rxList,setRx]=useState<Prescription[]>()
  const [rxEdit,setRxEdit]=useState(false)
  const [rxDraft,setRxDraft]=useState<RxLine[]>([blankRx()])
  const [printRx,setPrint]=useState<Prescription>()
  const latest=entries?.[0]
  const history=toothHistory(entries??[])
  const current=currentStates(history)
  const shown=new Map(current)
  for(const change of draft) shown.set(change.tooth,change.state)
  const active=selected!==null?history.get(selected)??[]:[]
  const chosen=draft.find(c=>c.tooth===selected)
  useEffect(()=>{
    dialog.current?.showModal()
    api('record?patient='+patient.id).then(setEntries).catch(e=>fail(e.message))
    api('prescriptions?patient='+patient.id).then(setRx).catch(e=>fail(e.message))
  },[patient.id])
  useEffect(()=>{
    if(!printRx) return
    sheet.current?.showModal()
    const timer=setTimeout(()=>window.print(),150)
    return ()=>clearTimeout(timer)
  },[printRx])
  function cancel(exit:boolean){
    if(busy||dirty&&!confirm('Abandonner les modifications non enregistrées ?'))return
    if(exit) return close()
    edit(false);setDirty(false);setDraft([]);fail('');select(null)
    setRxEdit(false);setRxDraft([blankRx()])
  }
  function startEdit(){
    setDraft([]);setPick(selected===null?'Non évaluée':current.get(selected)??'Non évaluée');setCare('');fail('');edit(true)
  }
  const pending=editing&&selected!==null&&(pick!==(chosen?.state??current.get(selected)??'Non évaluée')||care!==(chosen?.care??''))
  if(pending&&selected!==null)shown.set(selected,pick)
  function choose(tooth:number|null){
    if(selected===tooth)return
    if(pending)apply()
    select(tooth)
    if(tooth===null){setPick('Non évaluée');setCare('');return}
    const existing=draft.find(c=>c.tooth===tooth)
    setPick(existing?.state??current.get(tooth)??'Non évaluée')
    setCare(existing?.care??'')
  }
  function apply(){
    if(selected===null) return
    setDraft(list=>[...list.filter(c=>c.tooth!==selected),{tooth:selected,state:pick,care}])
    setDirty(true)
  }
  function removeDraft(tooth:number){
    setDraft(list=>list.filter(c=>c.tooth!==tooth))
    if(selected===tooth){setPick(current.get(tooth)??'Non évaluée');setCare('')}
    setDirty(true)
  }
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const changes=pending&&selected!==null?[...draft.filter(c=>c.tooth!==selected),{tooth:selected,state:pick,care}]:draft
    const fields=Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true);fail('')
    try{
      const data=await api('record',{...fields,patient:patient.id,previous:latest?.id??0,teeth:changes})
      setEntries(data);edit(false);setDirty(false);setDraft([]);select(null);setPick('Non évaluée');setCare('')
    }catch(e){fail(e instanceof Error?e.message:'Enregistrement impossible')}
    finally{setBusy(false)}
  }
  function startRx(){
    setRxDraft([blankRx()]);fail('');setRxEdit(true)
  }
  function changeRx(i:number,key:keyof RxLine,value:string){
    setRxDraft(list=>list.map((line,index)=>index===i?{...line,[key]:value}:line))
  }
  async function saveRx(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    setBusy(true);fail('')
    try{
      setRx(await api('prescriptions',{patient:patient.id,lines:rxDraft}))
      setRxEdit(false);setRxDraft([blankRx()])
    }catch(e){fail(e instanceof Error?e.message:'Enregistrement impossible')}
    finally{setBusy(false)}
  }
  return <>
  <dialog className="record" ref={dialog} aria-labelledby="record-title" onCancel={e=>{e.preventDefault();cancel(true)}}>
    <div className="line"><ClipboardList/><h2 id="record-title">{patient.name}</h2>
      <button aria-label="Fermer le dossier" onClick={()=>cancel(true)}><X/></button></div>
    <small>Dossier médical nº {patient.id} · Données fictives uniquement</small>
    {!entries&&!error&&<p>Ouverture du dossier…</p>}
    {entries&&!editing&&<>
      <div className="clinical">
        <div><strong>Allergies</strong><p>{latest?.allergies||'Non renseignées'}</p></div>
        <div><strong>Antécédents</strong><p>{latest?.history||'Non renseignés'}</p></div>
      </div>
      <section className="odontogram-box">
        <h3>Odontogramme</h3>
        <Odontogram states={shown} selected={selected} onSelect={choose}/>
        {selected===null
          ? <small>Sélectionne une dent pour voir son historique de soins.</small>
          : <div className="tooth-detail">
              <strong>Dent {selected} <span className="chip" data-state={shown.get(selected)??'Non évaluée'}>{shown.get(selected)??'Non évaluée'}</span></strong>
              {active.length===0?<small>Aucun soin enregistré pour cette dent.</small>:<ToothLog items={active}/>}
            </div>}
      </section>
      <div className="actions">
        <button className="primary" disabled={rxEdit} onClick={startEdit}><Plus/>Nouvelle consultation</button>
        {!rxEdit&&<button className="outline" onClick={startRx}><Pill/>Nouvelle ordonnance</button>}
      </div>
      <h3>Historique des consultations ({entries.length})</h3>
      {!latest&&<p>Aucune consultation enregistrée.</p>}
      {entries.map(entry=><section key={entry.id}>
        <small>{new Date(entry.created).toLocaleString('fr-FR')} · {entry.author}</small>
        <p>{entry.notes}</p>
        {entry.plan&&<><strong>Plan de traitement</strong><p>{entry.plan}</p></>}
        {entry.teeth&&entry.teeth.length>0&&<p><strong>Dents : </strong>{entry.teeth.map(t=>`${t.tooth} ${t.state}${t.care?` (${t.care})`:''}`).join(' · ')}</p>}
        <details><summary>Allergies et antécédents à cette date</summary>
          <p>Allergies — {entry.allergies||'Non renseignées'}</p>
          <p>Antécédents — {entry.history||'Non renseignés'}</p>
        </details>
      </section>)}
      <h3>Ordonnances ({rxList?.length??0})</h3>
      {rxEdit
        ? <form onSubmit={saveRx}>
            {rxDraft.map((line,i)=><div key={i} className="rx-line">
              <label>Médicament<input value={line.drug} maxLength={120} required onChange={e=>changeRx(i,'drug',e.target.value)}/></label>
              <label>Posologie<input value={line.dosage} maxLength={120} required onChange={e=>changeRx(i,'dosage',e.target.value)}/></label>
              <label>Durée<input value={line.duration} maxLength={60} required onChange={e=>changeRx(i,'duration',e.target.value)}/></label>
              <button type="button" aria-label="Retirer ce médicament" disabled={rxDraft.length===1}
                onClick={()=>setRxDraft(list=>list.filter((_,index)=>index!==i))}><X/></button>
            </div>)}
            <button type="button" className="outline" onClick={()=>setRxDraft(list=>[...list,blankRx()])}><Plus/>Ajouter un médicament</button>
            <small>Ordonnance fictive. Vérifier chaque ligne avant tout usage.</small>
            <div className="actions"><button type="button" disabled={busy} onClick={()=>{setRxEdit(false);setRxDraft([blankRx()]);fail('')}}>Annuler</button>
              <button className="primary" disabled={busy}>{busy?'Enregistrement…':'Enregistrer l’ordonnance'}</button></div>
          </form>
        : <>
            {!rxList&&<p>Chargement des ordonnances…</p>}
            {rxList&&rxList.length===0&&<p>Aucune ordonnance enregistrée.</p>}
            {rxList?.map(rx=><section key={rx.id} className="rx-item">
              <small>{new Date(rx.created).toLocaleString('fr-FR')} · {rx.author}</small>
              <ol>{rx.lines.map((line,i)=><li key={i}><b>{line.drug}</b> — {line.dosage} · {line.duration}</li>)}</ol>
              <button className="outline" onClick={()=>setPrint(rx)}><Printer/>Imprimer</button>
            </section>)}
          </>}
    </>}
    {editing&&<form onSubmit={save} onChange={()=>setDirty(true)}>
      <label>Allergies<textarea rows={2} name="allergies" maxLength={500} defaultValue={latest?.allergies}/></label>
      <label>Antécédents<textarea rows={2} name="history" maxLength={1500} defaultValue={latest?.history}/></label>
      <label>Observations et soins réalisés (obligatoire)<textarea rows={4} name="notes" required maxLength={3000}/></label>
      <label>Plan de traitement<textarea rows={2} name="plan" maxLength={1500}/></label>
      <div className="odontogram-box">
        <h3>Odontogramme</h3>
        <Odontogram states={shown} selected={selected} onSelect={choose} modified={draft.map(t=>t.tooth)}/>
        {selected===null
          ? <small>Sélectionne une dent pour indiquer son état ou un soin réalisé.</small>
          : <div className="tooth-detail">
              <strong>Dent {selected}</strong>
              {active.length>0&&<ToothLog items={active}/>}
              <div className="line">
                <label>État<select value={pick} onChange={e=>setPick(e.target.value)}>{toothStates.map(s=><option key={s}>{s}</option>)}</select></label>
                <label>Soin réalisé (facultatif)<input value={care} maxLength={300} onChange={e=>setCare(e.target.value)}
                  onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();apply()}}}/></label>
              </div>
              <div className="actions">
                {(chosen||pending)&&<button type="button" disabled={busy} onClick={()=>removeDraft(selected)}>Retirer</button>}
                <button type="button" className="primary" disabled={busy} onClick={apply}>Ajouter à la consultation</button>
              </div>
            </div>}
        {pending&&<small>La dent sélectionnée sera ajoutée en changeant de dent ou en enregistrant la consultation.</small>}
        {draft.length>0&&<p className="draft-list"><strong>Dents modifiées ({draft.length}) : </strong>{draft.map(c=>`${c.tooth} ${c.state}${c.care?` (${c.care})`:''}`).join(' · ')}</p>}
      </div>
      <small>Chaque enregistrement ajoute une consultation datée. Les entrées précédentes sont conservées.</small>
      <div className="actions"><button type="button" disabled={busy} onClick={()=>cancel(false)}>Annuler</button>
        <button className="primary" disabled={busy}>Enregistrer la consultation</button></div>
    </form>}
    {error&&<p role="alert">{error}</p>}
  </dialog>
  {printRx&&createPortal(
    <dialog className="record print-sheet" ref={sheet} aria-labelledby="sheet-title" onCancel={e=>{e.preventDefault();setPrint(undefined)}}>
      <div className="line"><Pill/><h2 id="sheet-title">Ordonnance</h2></div>
      <p><strong>AS Dentaire</strong> · Cabinet dentaire · Données fictives</p>
      <p>Patient : <strong>{patient.name}</strong> · Dossier nº {patient.id}</p>
      <small>{new Date(printRx.created).toLocaleString('fr-FR')} · {printRx.author}</small>
      <ol>{printRx.lines.map((line,i)=><li key={i}><b>{line.drug}</b><br/>{line.dosage} — {line.duration}</li>)}</ol>
      <p className="no-print"><small>Prototype d’essai. Ne pas utiliser pour une vraie prescription.</small></p>
      <div className="actions no-print"><button type="button" className="outline" onClick={()=>setPrint(undefined)}>Fermer</button>
        <button type="button" className="primary" onClick={()=>window.print()}><Printer/>Imprimer</button></div>
    </dialog>,document.body)}
  </>
}
