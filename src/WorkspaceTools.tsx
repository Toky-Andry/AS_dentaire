import {useEffect,useRef,useState} from 'react'
import {Sun,Moon,Monitor,MessageCircleQuestion,ArrowUp,ArrowRight,X} from 'lucide-react'
import {help,pages,type AccessLevel} from './help'
import './workspace.css'

const modes=[['light','Clair',Sun],['dark','Sombre',Moon],['auto','Automatique',Monitor]] as const
const system=window.matchMedia('(prefers-color-scheme: dark)')
const key='enify.theme'
function preference(){
  try{return modes.find(([id])=>id===localStorage.getItem(key))?.[0]??'auto'}
  catch{return 'auto'}
}
function applyTheme(mode:string){
  document.documentElement.dataset.theme=(mode==='auto'?system.matches:mode==='dark')?'dark':'light'
}
let current=preference()
applyTheme(current)
system.addEventListener('change',()=>applyTheme(current))

export function Appearance(){
  const [mode,setMode]=useState(current)
  return <div className="appearance" role="group" aria-label="Apparence">
    {modes.map(([id,title,Icon])=><button key={id} title={title} aria-label={title} aria-pressed={mode===id}
      onClick={()=>{
        current=id
        setMode(id)
        applyTheme(id)
        try{localStorage.setItem(key,id)}catch{/* Le thème reste actif pour cette session. */}
      }}><Icon/></button>)}
  </div>
}

type Turn={question:string}&ReturnType<typeof help>
export function Assistant({access,go}:{access:AccessLevel,go:(page:keyof typeof pages)=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const log=useRef<HTMLDivElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const [turns,setTurns]=useState<Turn[]>([])
  useEffect(()=>{
    if(log.current)log.current.scrollTop=log.current.scrollHeight
  },[turns])
  function ask(value:string){
    const question=value.trim()
    if(!question)return
    setTurns(prev=>[...prev.slice(-9),{question,...help(question,access)}])
    if(input.current){input.current.value='';input.current.focus()}
  }
  return <>
    <button className="ask-nify primary" aria-haspopup="dialog" aria-label="Nify Assistant" title="Nify Assistant"
      onClick={()=>{dialog.current?.showModal();input.current?.focus()}}><MessageCircleQuestion/></button>
    <dialog className="nify" aria-labelledby="nify-title" ref={dialog} onClose={()=>{
      setTurns([])
      if(input.current)input.current.value=''
    }}>
      <div className="line"><MessageCircleQuestion/><h2 id="nify-title">Nify Assistant</h2>
        <button aria-label="Fermer l’aide" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <small>Guide hors ligne · Conversation effacée à la fermeture</small>
      <div ref={log} role="log" aria-label="Conversation">
        <p>Salama ! Que veux-tu faire dans e-Nify ?</p>
        <div className="prompts">{['Ajouter un patient','Rendez-vous','Créer une facture',access==='staff'?'Salle d’attente':'Prothèse · Solonify'].map(q=>
          <button key={q} onClick={()=>ask(q)}>{q}</button>)}</div>
        {turns.map(({question,answer,page},i)=><div key={i}>
          <div className="question">{question}</div>
          <p>{answer}</p>
          {page&&<button className="link" onClick={()=>{dialog.current?.close();go(page)}}>Ouvrir · {pages[page]}<ArrowRight/></button>}
        </div>)}
      </div>
      <small>Aide au logiciel uniquement. Ne saisis aucune donnée patient.</small>
      <form onSubmit={e=>{e.preventDefault();ask(input.current?.value??'')}}>
        <input ref={input} maxLength={220} autoComplete="off" spellCheck={false} aria-label="Question sur e-Nify" placeholder="Comment faire une facture ?"/>
        <button className="primary" aria-label="Envoyer"><ArrowUp/></button>
      </form>
    </dialog>
  </>
}
