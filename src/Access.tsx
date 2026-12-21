import {useEffect,useState,type FormEvent,type ReactNode} from 'react'
import {LockKeyhole,ShieldCheck,UserPlus,ArrowRight} from 'lucide-react'

type User={id:number,login:string,role:string,active:number}
export type Session={user:User|null,logout:()=>void}

let key=''
export async function api(path:string,data?:unknown){
  const session=key
  const res=await fetch('/'+path,{
    method:data?'POST':'GET',
    headers:{
      'X-Session':document.querySelector<HTMLMetaElement>('meta[name=session]')!.content,
      'Content-Type':'application/json',
      ...(session?{Authorization:'Bearer '+session}:{})
    },
    body:JSON.stringify(data)
  })
  if(session&&session===key&&(res.status===401||res.status===403&&path.startsWith('session'))){
    window.dispatchEvent(new Event('expired'))
  }
  const value=await res.json()
  if(!res.ok) throw Error(value.error||'Demande refusée')
  return value
}

function Fields({create}:{create:boolean}){
  return <>
    <label>Identifiant<input name="login" autoComplete="username" required minLength={3} maxLength={40} autoCapitalize="none" spellCheck={false}/></label>
    <label>Mot de passe<input name="password" type="password" autoComplete={create?'new-password':'current-password'} required minLength={12} maxLength={128}/>
      {create&&<small>12 à 128 caractères</small>}</label>
    {create&&<label>Confirmer le mot de passe<input name="confirmation" type="password" autoComplete="new-password" required maxLength={128}/></label>}
  </>
}

function values(form:HTMLFormElement){
  const data=new FormData(form)
  if(data.has('confirmation')&&data.get('password')!==data.get('confirmation')) throw Error('Les mots de passe ne correspondent pas.')
  data.delete('confirmation')
  return Object.fromEntries(data)
}
const message=(e:unknown)=>e instanceof Error?e.message:'Service local indisponible'

export function Access({children}:{children:(session:Session)=>ReactNode}){
  const [mode,setMode]=useState<'loading'|'setup'|'login'|'demo'|'open'>('loading')
  const [user,setUser]=useState<User|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{
    api('access').then(result=>setMode(result.demo?'demo':result.setup?'setup':'login'))
      .catch(()=>setError('Service indisponible. Redémarre le logiciel puis actualise la page.'))
  },[])
  function logout(reason=''){
    void api('logout',{}).catch(()=>{})
    key=''
    setUser(null)
    setMode('login')
    setError(reason)
  }
  useEffect(()=>{
    if(mode!=='open')return
    let last=Date.now(),lastPing=last
    const expire=()=>logout('Session verrouillée. Reconnecte-toi pour continuer.')
    const check=()=>{
      const now=Date.now()
      if(now-last>=900000) return expire()
      if(now-lastPing>=30000){
        const active=last>lastPing
        lastPing=now
        const pendingKey=key
        void api(active?'session?active=1':'session').catch(()=>{if(key&&key===pendingKey)expire()})
      }
    }
    const activity=()=>{
      if(Date.now()-last>=900000) return expire()
      last=Date.now()
    }
    const timer=setInterval(check,5000)
    const events=['pointerdown','keydown','scroll','input']
    events.forEach(name=>window.addEventListener(name,activity,true))
    window.addEventListener('expired',expire)
    document.addEventListener('visibilitychange',check)
    return ()=>{
      clearInterval(timer)
      events.forEach(name=>window.removeEventListener(name,activity,true))
      window.removeEventListener('expired',expire)
      document.removeEventListener('visibilitychange',check)
    }
  },[mode])
  if(mode==='demo'||mode==='open')return children({user,logout:()=>logout()})
  const setup=mode==='setup'
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    setBusy(true);setError('')
    try{
      const result=await api(mode,values(event.currentTarget))
      key=result.key
      setUser(result.user)
      setMode('open')
    }catch(e){setError(message(e))}
    finally{setBusy(false)}
  }
  return <div className="access">
    <article>
      <div className="brand"><ShieldCheck/>AS Dentaire</div>
      {mode==='loading'?<p>Ouverture du cabinet…</p>:<>
        <h1>{setup?'Configurer le cabinet':'Connexion'}</h1>
        <p>{setup?'Crée le premier compte administrateur. Conserve tes identifiants, la récupération du mot de passe n’est pas disponible.':'Saisis tes identifiants pour ouvrir ton espace de travail.'}</p>
        <form onSubmit={submit}>
          <Fields create={setup}/>
          <button className="primary" disabled={busy}>{busy?'Vérification…':setup?'Créer mon compte':'Se connecter'}<ArrowRight/></button>
        </form>
      </>}
      {error&&<p role="alert">{error}</p>}
      <div className="warning">Version d’essai · Données fictives uniquement</div>
    </article>
  </div>
}

export function Team(){
  const [users,setUsers]=useState<User[]>([])
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const refresh=()=>api('accounts').then(setUsers)
  useEffect(()=>{void refresh().catch(e=>setError(message(e)))},[])
  async function update(form?:HTMLFormElement,user?:User){
    setBusy(true);setError('')
    try{
      if(form){
        await api('accounts',values(form))
        form.reset()
      }else if(user) await api('accounts/active',{id:user.id,active:!user.active})
      await refresh()
    }catch(e){setError(message(e))}
    finally{setBusy(false)}
  }
  return <>
    {error&&<p role="alert">{error}</p>}
    <div className="layout">
      <article className="staff">
        <h2>Comptes du cabinet</h2>
        <p>Accueil et Dentiste peuvent gérer les patients et les rendez-vous. Seul l’administrateur peut gérer les comptes.</p>
        {users.map(u=><div key={u.id} className="row">
          <span className="avatar">{u.login[0].toUpperCase()}</span>
          <div className="grow"><strong>{u.login}</strong><small>{u.role} · {u.active?'Actif':'Désactivé'}</small></div>
          {u.role==='Administrateur'?<LockKeyhole/>:<button className="outline" disabled={busy} onClick={()=>{
            if(!u.active||confirm('Désactiver le compte '+u.login+' et fermer ses sessions ?')) void update(undefined,u)
          }}>{u.active?'Désactiver':'Réactiver'}</button>}
        </div>)}
      </article>
      <article><h2>Nouveau compte</h2>
        <form onSubmit={e=>{e.preventDefault();void update(e.currentTarget)}}>
          <label>Rôle<select name="role"><option>Accueil</option><option>Dentiste</option></select></label>
          <Fields create/>
          <button className="primary" disabled={busy}><UserPlus/>Créer le compte</button>
        </form>
      </article>
    </div>
  </>
}
