import {devices,deviceLabel,toggleTooth,type Device} from './device'
import dental from '../dental.json'
import {useState,useEffect,useRef,type FormEvent} from 'react'
import {createPortal} from 'react-dom'
import {X,Plus,ClipboardList,Pill,Printer,Ban} from 'lucide-react'
import {api} from './Access'
import {Odontogram,toothHistory,currentStates,toothStates,type RecordEntry,type ToothEvent,type HistoryItem} from './Odontogram'
import {PrescriptionLineFields,type RxLine} from './PrescriptionFields'
import {treatmentPlans,careOptions} from './ConsultationFields'
import {EditableChoice} from './ProductFields'
import {ClinicHeader,doctorName,defaultClinic,type Clinic} from './Clinic'

type Props={patient:{id:number,name:string},clinic?:Clinic,close:()=>void}
type Prescription={id:number,patient:number,author:string,created:string,lines:RxLine[],
  cancelledAt:string|null,cancelledBy:string|null,cancelReason:string|null}

export function CancellationNotice({rx}:{rx:Prescription}){
  if(!rx.cancelledAt)return null
  return <div className="rx-cancelled">
    <strong>Ordonnance annulée · Ne pas délivrer</strong>
    <div>Le {new Date(rx.cancelledAt).toLocaleString('fr-FR',{timeZone:'Indian/Antananarivo'})} par {rx.cancelledBy}</div>
    <div>Motif — {rx.cancelReason}</div>
  </div>
}

export function PrescriptionSheet({printRx,patient,clinic=defaultClinic}:Pick<Props,'patient'|'clinic'>&{printRx:Prescription}){
  return <>
      <div className="line"><Pill/><h2 id="sheet-title">Ordonnance nº {printRx.id}</h2></div>
      <ClinicHeader clinic={clinic}/>
      <p>Patient : <strong>{patient.name}</strong> · Dossier nº {patient.id}</p>
      <small>{new Date(printRx.created).toLocaleString('fr-FR')} · {printRx.author}</small>
      <CancellationNotice rx={printRx}/>
      <ol>{printRx.lines.map((line,i)=><li key={i}>{printRx.cancelledAt&&<strong>ANNULÉE · </strong>}<b>{line.drug}</b>{line.presentation&&<> ({line.presentation})</>}<br/>{line.dosage} — {line.duration}</li>)}</ol>
      <div className="doc-footer">
        <p className="no-print"><small>Prototype d’essai. Ne pas utiliser pour une vraie prescription.</small></p>
        {!printRx.cancelledAt&&<div className="doc-sign"><small>Le chirurgien-dentiste</small><strong>{doctorName(printRx.author)}</strong></div>}
      </div>
  </>
}

function CancelPrescription({rx,patient,close,saved}:{rx:Prescription,patient:Props['patient'],close:()=>void,saved:(list:Prescription[])=>void}){
  const modal=useRef<HTMLDialogElement>(null)
  const [reason,setReason]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,fail]=useState('')
  useEffect(()=>{modal.current?.showModal()},[])
  async function submit(e:FormEvent){
    e.preventDefault()
    if(busy||!reason.trim())return
    setBusy(true)
    try{
      saved(await api('prescriptions/cancel',{patient:patient.id,id:rx.id,reason}))
    }catch(e){fail(e instanceof Error?e.message:'Annulation impossible');setBusy(false)}
  }
  return <dialog ref={modal} className="rx-confirm" aria-labelledby="cancel-title" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <h2 id="cancel-title">Annuler l’ordonnance nº {rx.id} ?</h2>
    <p><strong>{patient.name}</strong> · {new Date(rx.created).toLocaleDateString('fr-FR')}</p>
    <p>Cette annulation est définitive. L’original et le motif resteront visibles dans le dossier et sur les réimpressions.</p>
    <form onSubmit={submit}>
      <label>Motif de l’annulation<textarea autoFocus required maxLength={300} rows={3} disabled={busy} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="actions">
        <button type="button" disabled={busy} onClick={close}>Retour</button>
        <button className="rx-confirm-button" disabled={busy||!reason.trim()}>Confirmer l’annulation</button>
      </div>
    </form>
  </dialog>
}
const blankRx=():RxLine=>({drug:'',presentation:'',dosage:'',duration:''})

const planFor=(type:string)=>type==='Bridge fixe'?'Pose de bridge':'Pose de '+type.toLowerCase()

function ToothLog({items}:{items:HistoryItem[]}){
  return <ul>{items.map((item,i)=><li key={i}>
    <small>{new Date(item.created).toLocaleString('fr-FR')} · {item.author}</small>
    {item.state&&<b>{item.state}</b>}{item.state&&item.care&&" — "}{item.care}
  </li>)}</ul>
}

export function RecordDialog({patient,clinic=defaultClinic,close}:Props){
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
  const [device,setDevice]=useState<Device|null>(null)
  const [groupMode,group]=useState(false)
  const [groupError,warn]=useState('')
  const [care,setCare]=useState('')
  const [plan,setPlan]=useState('')
  const [rxList,setRx]=useState<Prescription[]>()
  const [rxEdit,setRxEdit]=useState(false)
  const [rxDraft,setRxDraft]=useState<RxLine[]>([blankRx()])
  const [cancelling,setCancelling]=useState<Prescription>()
  const [printRx,setPrint]=useState<Prescription>()
  const [filter,setFilter]=useState('')
  const latest=entries?.[0]
  const query=filter.trim().replace(/-/g,'/')
  const onDate=(value:string)=>!query||new Date(value).toLocaleDateString('fr-FR').includes(query)
  const visibleEntries=entries?.filter(e=>onDate(e.created))??[]
  const visibleRx=rxList?.filter(r=>onDate(r.created))??[]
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
  function beginDevice(type=devices[0]){
    if(pending)apply()
    setDevice(prev=>prev?{...prev,type,done:prev.type===type&&prev.done}:{type,teeth:selected===null?[]:[selected],done:false})
    select(null);group(true);setDirty(true);warn('')
  }
  function markDevice(positions:number[]){
    if(!device)return
    const row=[...dental.primary,...dental.permanent].find(r=>positions.every(n=>r.includes(n)))
    if(!row){
      warn('Un appareil concerne une seule arcade. Vide la sélection avant de changer d’arcade ou de dentition.')
      return
    }
    setDevice({...device,teeth:row.filter(n=>positions.includes(n))});warn('');setDirty(true)
  }
  function startEdit(){
    setDevice(null);group(false);warn('')
    setDraft([]);setPick(selected===null?'Non évaluée':current.get(selected)??'Non évaluée');setCare('');setPlan(latest?.device?'':latest?.plan??'');fail('');edit(true)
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
    if(device&&!device.teeth.length){group(true);warn('Sélectionne au moins une dent ou retire l’appareil.');return}
    const changes=pending&&selected!==null?[...draft.filter(c=>c.tooth!==selected),{tooth:selected,state:pick,care}]:draft
    const fields=Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true);fail('')
    try{
      const data=await api('record',{...fields,patient:patient.id,previous:latest?.id??0,teeth:changes,device})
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
  async function printCurrent(id:number){
    setBusy(true);fail('')
    try{
      const list:Prescription[]=await api('prescriptions?patient='+patient.id)
      setRx(list)
      const current=list.find(rx=>rx.id===id)
      if(!current)throw Error('Ordonnance introuvable')
      setPrint(current)
    }catch(e){fail(e instanceof Error?e.message:'Impression impossible')}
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
      {(entries.length>0||(rxList?.length??0)>0)&&
        <div className="record-filters">
          <label>Filtrer par date (jj/mm/aaaa)
            <input type="search" value={filter} placeholder="Ex. 22/12/2026" onChange={e=>setFilter(e.target.value)}/></label>
        </div>}
      <h3>Historique des consultations ({visibleEntries.length}{query&&visibleEntries.length!==entries.length?` sur ${entries.length}`:''})</h3>
      {!latest&&<p className="recordEmpty">Aucune consultation enregistrée.</p>}
      {query&&latest&&entries.length>0&&visibleEntries.length===0&&<p className="recordEmpty">Aucune consultation à cette date.</p>}
      {visibleEntries.map(entry=>{
        const day=new Date(entry.created)
        return <section key={entry.id} className="consult-card">
          <div className="consult-head">
            <span className="consult-date">{day.toLocaleDateString('fr-FR')}</span>
            <small>{day.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})} · {entry.author}</small>
          </div>
          <p className="consult-notes">{entry.notes}</p>
          {entry.plan&&<div className="consult-plan"><small>Plan de traitement</small><p>{entry.plan}</p></div>}
          {entry.device&&<div className="device-summary"><strong>{entry.device.done?'Réalisé':'Prévu'}</strong> {deviceLabel(entry.device)}</div>}
          {entry.teeth&&entry.teeth.length>0&&<div className="tooth-tags">
            {entry.teeth.map(t=><span key={t.tooth} className="chip" data-state={t.state}>{t.care?`Dent ${t.tooth} · ${t.care}`:`Dent ${t.tooth} · ${t.state}`}</span>)}
          </div>}
          <details><summary>Allergies et antécédents à cette date</summary>
            <p>Allergies — {entry.allergies||'Non renseignées'}</p>
            <p>Antécédents — {entry.history||'Non renseignés'}</p>
          </details>
        </section>
      })}
      <h3>Ordonnances ({visibleRx.length}{query&&visibleRx.length!==(rxList?.length??0)?` sur ${rxList?.length??0}`:''})</h3>
      {rxEdit
        ? <form className="rx-form" onSubmit={saveRx}>
            <small>La présentation indique la forme et le conditionnement. La posologie précise la dose et la fréquence des prises. Chaque champ accepte une saisie libre.</small>
            {rxDraft.map((line,i)=><div key={i} className="rx-line">
              <PrescriptionLineFields line={line} change={(key,value)=>changeRx(i,key,value)}/>
              <button type="button" aria-label={'Retirer le médicament nº '+(i+1)} disabled={rxDraft.length===1}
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
            {query&&rxList&&rxList.length>0&&visibleRx.length===0&&<p>Aucune ordonnance à cette date.</p>}
            {visibleRx.map(rx=><section key={rx.id} className="rx-item">
              <small>Ordonnance nº {rx.id} · {new Date(rx.created).toLocaleString('fr-FR')} · {rx.author}</small>
              <CancellationNotice rx={rx}/>
              <ol>{rx.lines.map((line,i)=><li key={i}><b>{line.drug}</b>{line.presentation&&<> ({line.presentation})</>} — {line.dosage} · {line.duration}</li>)}</ol>
              <div className="actions">
                <button className="outline" disabled={busy} onClick={()=>void printCurrent(rx.id)}><Printer/>{rx.cancelledAt?'Imprimer la copie annulée':'Imprimer'}</button>
                {!rx.cancelledAt&&<button className="outline danger" disabled={busy} onClick={()=>setCancelling(rx)}><Ban/>Annuler l’ordonnance</button>}
              </div>
            </section>)}
          </>}
    </>}
    {editing&&<form className="consult-form" onSubmit={save} onChange={()=>setDirty(true)}>
      <label>Allergies<textarea rows={2} name="allergies" maxLength={500} defaultValue={latest?.allergies}/></label>
      <label>Antécédents<textarea rows={2} name="history" maxLength={1500} defaultValue={latest?.history}/></label>
      <label>Observations et soins réalisés (obligatoire)<textarea rows={4} name="notes" required maxLength={3000}/></label>
      <EditableChoice name="plan" label="Plan de traitement" hint="Choisir ou saisir un plan" max={300}
        options={treatmentPlans} value={plan} set={setPlan} required={false}
        choose={value=>{
          const type=devices.find(d=>value===planFor(d))
          if(type)beginDevice(type)
        }}/>
      <div className="odontogram-box">
        <h3>Odontogramme</h3>
        <div className="chart-mode">
          <button type="button" aria-pressed={!groupMode} onClick={()=>group(false)}>Dent par dent</button>
          <button type="button" aria-pressed={groupMode} onClick={()=>beginDevice(device?.type)}>Prothèse · Solonify</button>
        </div>
        {device&&<div className="device-panel">
          <div className="device-fields">
            <label>Appareil<select value={device.type} onChange={e=>{
              const type=e.target.value
              if(plan===planFor(device.type))setPlan(planFor(type))
              setDevice({...device,type,done:false});warn('')
            }}>
              {devices.map(d=><option key={d}>{d}</option>)}
            </select></label>
            <label>Statut<select value={device.done?'done':'plan'} onChange={e=>setDevice({...device,done:e.target.value==='done'})}>
              <option value="plan">Prévu</option><option value="done">Réalisé</option>
            </select></label>
          </div>
          <small>{device.done?'Un seul acte sera proposé à la facturation pour cet appareil.':'Appareil prévu, exclu de la facturation.'}</small>
          <div className="selection-tools">
            <strong aria-live="polite">{device.teeth.length? 'Dents ('+device.teeth.length+') · '+device.teeth.join(', '):'Aucune dent sélectionnée'}</strong>
            {!!device.teeth.length&&<button type="button" onClick={()=>markDevice([])}>Vider</button>}
            <button type="button" className="outline danger" onClick={()=>{
              if(plan===planFor(device.type))setPlan('')
              setDevice(null);group(false);warn('')
            }}>Retirer l’appareil</button>
          </div>
          {groupMode&&<small>Clique sur chaque dent concernée. Un second clic la retire. L’état des dents reste inchangé.</small>}
          {groupError&&<p role="alert">{groupError}</p>}
        </div>}
        <Odontogram states={shown} selected={selected} modified={draft.map(t=>t.tooth)}
          selection={groupMode?device?.teeth:undefined} onArcade={groupMode?markDevice:undefined}
          onSelect={groupMode&&device?n=>{if(n!==null)markDevice(toggleTooth(device.teeth,n))}:choose}/>
        {groupMode?null:selected===null
          ? <small>Sélectionne une dent pour indiquer son état ou un soin réalisé.</small>
          : <div className="tooth-detail">
              <strong>Dent {selected}</strong>
              {active.length>0&&<ToothLog items={active}/>}
              <div className="line">
                <label>État<select value={pick} onChange={e=>setPick(e.target.value)}>{toothStates.map(s=><option key={s}>{s}</option>)}</select></label>
                <EditableChoice name="care" label="Soin réalisé (facultatif)" hint="Choisir ou saisir un soin" max={300}
                  options={careOptions} value={care} set={setCare} required={false}/>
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
  {cancelling&&<CancelPrescription rx={cancelling} patient={patient} close={()=>setCancelling(undefined)}
    saved={list=>{setRx(list);setCancelling(undefined);fail('')}}/>}
  {printRx&&createPortal(
    <dialog className="record print-sheet" ref={sheet} aria-labelledby="sheet-title" onCancel={e=>{e.preventDefault();setPrint(undefined)}}>
      <PrescriptionSheet printRx={printRx} patient={patient} clinic={clinic}/>
      <div className="actions no-print"><button type="button" className="outline" onClick={()=>setPrint(undefined)}>Fermer</button>
        <button type="button" className="primary" onClick={()=>void printCurrent(printRx.id)} disabled={busy}><Printer/>Imprimer</button></div>
    </dialog>,document.body)}
  </>
}
