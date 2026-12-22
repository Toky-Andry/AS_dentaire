import {PhoneInput} from './PhoneInput'
import {formatPhone,matchesPhone} from './phone'
import {ListOrder,orderRows,type Order} from './ListOrder'
import {useEffect,useRef,useState, type FormEvent} from 'react'
import {createRoot} from 'react-dom/client'
import {createPortal} from 'react-dom'
import {CalendarDays,Users,ChevronLeft,ChevronRight,Plus,Search,X,UserPlus,CalendarPlus,Clock3,CheckCheck,HardDrive,SquarePen,ArrowRight,CalendarCheck2,Printer} from 'lucide-react'
import './style.css'
import {Notifications,type Destination} from './Notifications'
import {Appearance,Assistant} from './WorkspaceTools'
import {RecordDialog} from './RecordDialog'
import {Access,Team,api,roleLabel,type Session} from './Access'
import {LockKeyhole,UsersRound} from 'lucide-react'
import {Dashboard} from './Dashboard'
import {Stock} from './Stock'
import {Backups} from './Backups'
import {DatabaseBackup,Package,Settings} from 'lucide-react'
import {ClinicSettings,ClinicHeader,defaultClinic,type Clinic} from './Clinic'
import {Finance} from './Finance'
import {Wallet} from 'lucide-react'
import {Billing} from './Billing'
import {PanelLeftClose,PanelLeftOpen,LayoutDashboard,Armchair,Receipt} from 'lucide-react'

type Patient={id:number,name:string,phone:string,address:string}
export type Visit={day:string,id:number,patient:number,name:string,phone:string,start:number,duration:number,reason:string,status:string}
export type State={patients:Patient[],visits:Visit[],upcoming:Visit[]}
const iso=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const today=()=>iso(new Date())
const parse=(day:string)=>new Date(day+'T12:00:00')
const label=(d:Date,options:Intl.DateTimeFormatOptions)=>d.toLocaleDateString('fr-FR',options)
const clock=(m:number)=>[Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':')
const statuses=['Prévu','En attente','En consultation','Terminé','Annulé']
const normalize=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s-]/g,'')

function Calendar({day,select}:{day:string,select:(day:string)=>void}){
  const [month,setMonth]=useState(day.slice(0,7))
  useEffect(()=>setMonth(day.slice(0,7)),[day])
  const first=parse(month+'-01')
  const move=(n:number)=>setMonth(iso(new Date(first.getFullYear(),first.getMonth()+n,1)).slice(0,7))
  const offset=(first.getDay()+6)%7
  return <article><div className="line"><strong className="cap">{label(first,{month:'long',year:'numeric'})}</strong>
    <button aria-label="Mois précédent" onClick={()=>move(-1)}><ChevronLeft/></button><button aria-label="Mois suivant" onClick={()=>move(1)}><ChevronRight/></button></div>
    <div className="grid">{['Lu','Ma','Me','Je','Ve','Sa','Di'].map(x=><small key={x}>{x}</small>)}
    {Array.from({length:42},(_,i)=>{
      const d=new Date(first.getFullYear(),first.getMonth(),1+i-offset)
      const key=iso(d)
      return <button key={key} aria-label={key} className={key===day?'primary':key===today()?'now':d.getMonth()!==first.getMonth()?'dim':''} onClick={()=>select(key)}>{d.getDate()}</button>
    })}</div></article>
}

function App({user,logout}:Session){
  const [alertTarget,target]=useState<Destination>()
  const [alertId,bump]=useState(0)
  const [compact,collapse]=useState(false)
  const [day,setDay]=useState(today)
  const [screen,navigate]=useState<'home'|'agenda'|'patients'|'waiting'|'billing'|'stock'|'finance'|'team'|'backups'|'settings'>('home')
  useEffect(()=>{target(t=>t?.page===screen?t:undefined)},[screen])
  const canManage=!user||user.role==='Dentiste'
  const canStock=canManage
  const patientsPage=screen==='patients'
  const waiting=screen==='waiting'
  const [edit,setEdit]=useState<Visit>()
  function go(view:typeof screen,date=today()){
    navigate(view)
    setDay(date)
    fail('')
  }
  const [state,setState]=useState<State>({patients:[],visits:[],upcoming:[]})
  const [order,setOrder]=useState<Order>('recent')
  const [query,search]=useState('')
  const [modal,show]=useState<'patient'|'visit'|null>(null)
  const [record,viewRecord]=useState<Patient>()
  const [person,choose]=useState<Patient>()
  const [error,fail]=useState('')
  const [busy,lock]=useState(false)
  const [ready,setReady]=useState(false)
  const [clinic,setClinic]=useState<Clinic>(defaultClinic)
  const [printing,setPrinting]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const daySheet=useRef<HTMLDialogElement>(null)
  const generation=useRef(0)
  async function refresh(date:string){
    const version=++generation.current
    try{
      const result=await api('state?day='+date)
      if(version===generation.current){setState(result);setReady(true)}
    }catch{if(version===generation.current){setReady(false);fail('Service local indisponible. Relance e-Nify puis actualise la fenêtre.')}}
  }
  useEffect(()=>{setReady(false);fail('');void refresh(day)},[day])
  useEffect(()=>{api('clinic').then(setClinic).catch(()=>{})},[])
  useEffect(()=>{if(modal) dialog.current?.showModal()},[modal])
  useEffect(()=>{if(printing) daySheet.current?.showModal()},[printing])
  const {patients,visits}=state
  function open(kind:'patient'|'visit',p?:Patient){
    setEdit(undefined);choose(p);fail('');show(kind)
  }
  function shift(n:number){
    const d=parse(day);d.setDate(d.getDate()+n);setDay(iso(d))
  }
  async function save(path:string,data:Record<string,unknown>){
    lock(true);fail('')
    try{
      await api(path,data)
      show(null)
      if(path==='visits') {go('agenda',String(data.day))}
      if(path==='patients') {setOrder('recent');search('');navigate('patients')}
      if(path!=='visits'||data.day===day) await refresh(day)
    }catch(e){fail(e instanceof Error?e.message:'Erreur locale')}
    finally{lock(false)}
  }
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const data=Object.fromEntries(new FormData(e.currentTarget))
    if(modal==='patient') return void save('patients',{...data,id:person?.id})
    const [h,m]=String(data.time).split(':').map(Number)
    void save('visits',{...data,id:edit?.id,start:h*60+m,patient:edit?.patient??Number(data.patient),duration:Number(data.duration)})
  }
  const active=visits.filter(v=>v.status!=='Annulé')
  const visible=waiting?active.filter(v=>['En attente','En consultation'].includes(v.status)):visits
  const filtered=orderRows(patients.filter(p=>normalize(p.name+' '+p.address+' '+p.id).includes(normalize(query))||matchesPhone(p.phone,query)),order)
  const addPatient=<button disabled={!ready} className="primary" onClick={()=>open('patient')}><UserPlus/>Nouveau patient</button>
  const addVisit=<button disabled={!ready} className="primary" onClick={()=>open('visit')}><Plus/>Rendez-vous</button>
  return <>
    <aside className={compact?'compact':''} aria-label="Navigation du cabinet">
      <div className="brand"><svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 8C8 1 3 12 8 21S11 35 14 35C18 35 16 23 20 23S22 35 26 35C29 35 27 30 32 21S32 1 20 8Z"/><path d="M15 6Q20 11 25 11"/></svg>e-Nify</div>
      <button className="nav-toggle" aria-expanded={!compact} title={compact?'Développer le menu':'Réduire le menu'} aria-label={compact?'Développer le menu':'Réduire le menu'} onClick={()=>collapse(!compact)}>{compact?<PanelLeftOpen/>:<PanelLeftClose/>}</button>
      <small>CABINET</small>
      <button title="Tableau de bord" aria-current={screen==='home'?'page':undefined} className={screen==='home'?'selected':''} onClick={()=>go('home')}><LayoutDashboard/>Tableau de bord</button>
      <button title="Agenda" aria-current={screen==='agenda'?'page':undefined} className={screen==='agenda'?'selected':''} onClick={()=>go('agenda',day)}><CalendarDays/>Agenda</button>
      <button title="Salle d’attente" aria-current={waiting?'page':undefined} className={waiting?'selected':''} onClick={()=>go('waiting')}><Armchair/>Salle d’attente</button>
      <button title="Patients" aria-current={patientsPage?'page':undefined} className={patientsPage?'selected':''} onClick={()=>navigate('patients')}><Users/>Patients</button>
      <small>GESTION</small>
      <button title="Facturation" aria-current={screen==='billing'?'page':undefined} className={screen==='billing'?'selected':''} onClick={()=>go('billing')}><Receipt/>Facturation</button>
      {canStock&&<button title="Stocks" aria-current={screen==='stock'?'page':undefined} className={screen==='stock'?'selected':''} onClick={()=>navigate('stock')}><Package/>Stocks</button>}
      {canManage&&<button title="Finances" aria-current={screen==='finance'?'page':undefined} className={screen==='finance'?'selected':''} onClick={()=>navigate('finance')}><Wallet/>Finances</button>}
      {canManage&&<small>CONFIGURATION</small>}
      {user?.role==='Dentiste'&&<button title="Personnel" aria-current={screen==='team'?'page':undefined} className={screen==='team'?'selected':''} onClick={()=>navigate('team')}><UsersRound/>Personnel</button>}
      {user?.role==='Dentiste'&&<button title="Sauvegardes" aria-current={screen==='backups'?'page':undefined} className={screen==='backups'?'selected':''} onClick={()=>navigate('backups')}><DatabaseBackup/>Sauvegardes</button>}
      {canManage&&<button title="Paramètres" aria-current={screen==='settings'?'page':undefined} className={screen==='settings'?'selected':''} onClick={()=>navigate('settings')}><Settings/>Paramètres</button>}
      <Appearance/>
      {user?<footer className="profile"><div><strong>{user.name||user.login}</strong><small>{roleLabel(user.role)}{user.name?` · ${user.login}`:''}</small></div>
        <button onClick={logout} title="Fermer la session"><LockKeyhole/>Déconnexion</button></footer>:<footer><HardDrive/> Démo en mémoire</footer>}
    </aside>
    <main>
      <div className="notice-bar"><div className="warning">{document.documentElement.dataset.demo==='true'?'Démo temporaire · Les modifications disparaissent à l’arrêt du serveur':'Version d’essai · Utilise uniquement des données fictives'}</div>
        <Notifications open={destination=>{
          target(destination);bump(n=>n+1);go(destination.page,destination.day)
          if(destination.page==='agenda'&&destination.day===day)void refresh(day)
        }}/>
      </div>
      <header><div><h1>{{backups:'Sauvegardes',stock:'Stocks',finance:'Finances',team:'Personnel',settings:'Paramètres du cabinet',home:'Tableau de bord',patients:'Patients',agenda:'Agenda',waiting:'Salle d’attente',billing:'Facturation'}[screen]}</h1>
      {screen!=='backups'&&screen!=='team'&&screen!=='settings'&&!patientsPage&&screen!=='billing'&&screen!=='stock'&&screen!=='finance'&&<small className="cap">{label(parse(day),{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</small>}</div>
      {screen!=='backups'&&screen!=='team'&&screen!=='settings'&&screen!=='billing'&&screen!=='stock'&&screen!=='finance'&&<div className="actions">{screen==='home'&&<button className="outline" disabled={!ready} onClick={()=>open('patient')}><UserPlus/>Nouveau patient</button>}{patientsPage?addPatient:addVisit}</div>}</header>
      {error&&!modal&&<p role="alert">{error}</p>}
      {screen==='stock'&&canStock?<Stock key={alertId} admin={canManage} initialFilter={alertTarget?.filter}/>:screen==='finance'&&canManage?<Finance/>:screen==='backups'&&user?.role==='Dentiste'?<Backups/>:screen==='team'&&user?.role==='Dentiste'?<Team/>:screen==='settings'&&canManage?<ClinicSettings clinic={clinic} saved={setClinic}/>:ready&&(screen==='billing'?<Billing key={alertId} initialPending={alertTarget?.page==='billing'} patients={patients} clinic={clinic}/>:screen==='home'?<Dashboard state={state} busy={busy} openAgenda={date=>go('agenda',date||today())}
        waiting={()=>go('waiting')} openPatients={()=>navigate('patients')} add={()=>open(patients.length?'visit':'patient')}
        change={(id,status)=>void save('status',{id,status})}/>:patientsPage?<article>
        <div className="line patient-search"><Search/><input type="search" placeholder="Nom, téléphone, adresse ou dossier" aria-label="Rechercher un patient" value={query} onChange={e=>search(e.target.value)}/><small>{filtered.length} résultat{filtered.length===1?'':'s'}</small>
          <ListOrder label="Trier les patients" order={order} change={setOrder}/></div>
        {filtered.length===0&&<div className="empty"><Users/><h2>{patients.length?'Aucun résultat':'Ajoute ton premier patient'}</h2>{!patients.length&&addPatient}</div>}
        {filtered.map(p=><div className="row" key={p.id}><span className="avatar">{p.name[0].toUpperCase()}</span><div className="grow"><strong>{p.name}</strong><small>Dossier #{p.id} · {formatPhone(p.phone)||'Sans téléphone'}</small>{p.address&&<small>{p.address}</small>}</div>
          {(!user||user.role==='Dentiste')&&<button className="link" onClick={()=>viewRecord(p)}>Dossier médical</button>}
          <button aria-label={'Modifier '+p.name} onClick={()=>open('patient',p)}><SquarePen/></button><button onClick={()=>open('visit',p)}><CalendarPlus/>Planifier</button></div>)}
      </article>:<div className="layout">
        <section>
          <article>
            {waiting?<h2>Patients présents</h2>:<div className="line day"><button aria-label="Jour précédent" onClick={()=>shift(-1)}><ChevronLeft/></button><button aria-label="Jour suivant" onClick={()=>shift(1)}><ChevronRight/></button>
            <strong className="cap">{label(parse(day),{weekday:'long',day:'numeric',month:'long'})}</strong>
            <button className="outline" onClick={()=>setDay(today())}>Aujourd’hui</button>
            {!waiting&&<button className="outline no-print" onClick={()=>setPrinting(true)}><Printer/>Imprimer</button>}</div>}
            {waiting&&!visible.length&&<div className="empty"><Armchair/><h2>La salle est vide</h2><p>Indique l’arrivée d’un patient depuis l’agenda.</p><button className="outline" onClick={()=>go('agenda')}>Voir l’agenda</button></div>}
            {!waiting&&visits.length===0&&<div className="empty"><CalendarCheck2/><h2>Journée disponible</h2><p>{patients.length?'Aucun rendez-vous pour cette date.':'Crée une première fiche pour planifier une visite.'}</p>{patients.length?addVisit:addPatient}</div>}
            {visible.map(v=><div className="row" key={v.id}><div className="time"><strong>{clock(v.start)}</strong><small>{clock(v.start+v.duration)}</small></div>
              <div className="grow"><strong>{v.name}</strong><small>{v.reason} · {v.duration} min</small></div>
              {v.status==='Prévu'&&<button aria-label={'Déplacer le rendez-vous de '+v.name} title="Modifier le rendez-vous" onClick={()=>{open('visit',patients.find(p=>p.id===v.patient));setEdit(v)}}><SquarePen/></button>}
              <select className={'s'+statuses.indexOf(v.status)} aria-label={'Statut de '+v.name} value={v.status} disabled={busy||v.status==='Annulé'} onChange={e=>{
                const status=e.target.value
                if(status!=='Annulé'||confirm('Annuler définitivement ce rendez-vous ?')) void save('status',{status,id:v.id})
              }}>{statuses.map(s=><option key={s}>{s}</option>)}</select></div>)}
          </article>
        </section>
        <section>{!waiting&&<Calendar day={day} select={setDay}/>}
          <article><strong>Résumé de la journée</strong>
            <div className="metric"><CalendarDays/>Rendez-vous<b>{active.length}</b></div>
            <div className="metric"><Clock3/>En attente<b>{active.filter(v=>v.status==='En attente').length}</b></div>
            <div className="metric"><CheckCheck/>Terminés<b>{active.filter(v=>v.status==='Terminé').length}</b></div>
          </article>
          <button className="outline wide" onClick={()=>open('patient')}><UserPlus/>Nouveau patient<ArrowRight/></button>
        </section>
      </div>)}
    </main>
    <Assistant go={go} access={!user?'demo':canManage?'dentist':'staff'}/>
    {record&&<RecordDialog patient={record} clinic={clinic} close={()=>viewRecord(undefined)}/>}
    {printing&&createPortal(<dialog className="record print-sheet" ref={daySheet} aria-labelledby="day-title" onCancel={e=>{e.preventDefault();setPrinting(false)}}>
      <div className="voucher">
        <ClinicHeader clinic={clinic}/>
        <h2 id="day-title">Rendez-vous du {label(parse(day),{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</h2>
        <small>{active.length} rendez-vous</small>
        {active.length===0?<p>Aucun rendez-vous pour cette date.</p>:
          <ol>{[...active].sort((a,b)=>a.start-b.start).map(v=><li key={v.id}>
            <b>{clock(v.start)}–{clock(v.start+v.duration)}</b> · {v.name}{v.phone?` · ${formatPhone(v.phone)}`:''}<br/>{v.reason} · {v.duration} min · {v.status}</li>)}</ol>}
        <div className="doc-footer"><small>Document de démonstration · Sans valeur comptable</small></div>
      </div>
      <div className="actions no-print"><button onClick={()=>setPrinting(false)}>Fermer</button><button className="primary" onClick={()=>window.print()}><Printer/>Imprimer</button></div>
    </dialog>,document.body)}
    {modal&&<dialog ref={dialog} onCancel={()=>show(null)} aria-labelledby="title">
      <div className="line"><h2 id="title">{modal==='visit'?(edit?'Modifier le rendez-vous':'Nouveau rendez-vous'):person?'Modifier la fiche':'Nouveau patient'}</h2><button aria-label="Fermer" onClick={()=>show(null)}><X/></button></div>
      {error&&<p role="alert">{error}</p>}
      {modal==='visit'&&!patients.length?<><p>Crée une fiche patient avant de réserver le créneau.</p>{addPatient}</>:<form key={modal} onSubmit={submit}>
        {modal==='patient'?<>
          <label>Nom et prénom<input name="name" required minLength={2} maxLength={100} defaultValue={person?.name}/></label>
          <PhoneInput initial={person?.phone}/>
          <label>Adresse (facultative)<input name="address" maxLength={300} placeholder="Lot, quartier, ville" defaultValue={person?.address}/></label>
        </>:<>
          <label>Patient<select disabled={!!edit} required name="patient" defaultValue={person?.id??''}><option value="">Choisir un patient</option>{patients.map(p=><option key={p.id} value={p.id}>{p.name} · #{p.id}</option>)}</select></label>
          <label>Date<input type="date" name="day" required defaultValue={day}/></label>
          <div className="line"><label>Heure<input name="time" type="time" required defaultValue={edit?clock(edit.start):'09:00'}/></label>
          <label>Durée<select name="duration" defaultValue={edit?.duration??30}>{[15,30,45,60,90,120].map(n=><option key={n} value={n}>{n} min</option>)}</select></label></div>
          <label>Motif<input name="reason" maxLength={100} required defaultValue={edit?.reason??'Consultation'}/></label>
        </>}
        <button className="primary" disabled={busy}>Enregistrer</button>
      </form>}
    </dialog>}
  </>
}
createRoot(document.getElementById('root')!).render(<Access>{session=><App {...session}/>}</Access>)
