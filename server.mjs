import {createServer} from 'node:http'
import {readFileSync, mkdirSync, existsSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {reservePort} from './backend/port.mjs'
import {openStore, InputError} from './backend/store.mjs'
import {sessions, AccessError} from './backend/auth.mjs'

export function createApp(store, port=0, demo=false, server=createServer()) {
  const token=randomUUID()
  const auth=sessions(store.accounts)
  const assets = {
    '/app.js':['text/javascript',readFileSync('dist/app.js')],
    '/app.css':['text/css',readFileSync('dist/app.css')],
    '/':['text/html',`<!doctype html><html lang="fr" data-demo="${demo}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="session" content="${token}"><title>e-Nify</title><link rel="stylesheet" href="/app.css"><script defer src="/app.js"></script></head><body><div id="root"></div></body></html>`]
  }
  server.on('request',async(req,res)=>{
    const reply=(code,data,type='application/json')=>{
      res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"})
      res.end(type==='application/json'?JSON.stringify(data):data)
    }
    const host='127.0.0.1:'+server.address().port
    if(req.headers.host!==host) return reply(403,{})
    let url
    try {url=new URL(req.url,'http://'+host)} catch {return reply(400,{})}
    if(req.method==='GET' && Object.hasOwn(assets,url.pathname)){
      const [type,data]=assets[url.pathname]
      return reply(200,data,type)
    }
    if(req.headers['x-session']!==token) return reply(403,{error:'Relance la fenêtre du logiciel.'})
    try {
      const path=url.pathname
      const key=req.headers.authorization?.match(/^Bearer ([\w-]+)$/)?.[1]
      if(req.method==='GET'){
        if(path==='/access') return reply(200,{setup:!demo&&store.accounts.first(),demo})
        const user=demo?null:auth.current(key,path!=='/notifications' && (path!=='/session' || url.searchParams.get('active')==='1'))
        if(path==='/notifications')return reply(200,store.notifications(demo||user.role==='Dentiste'))
        if(path==='/session') return reply(200,{user})
        if(path==='/record'){
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
          return reply(200,store.record(Number(url.searchParams.get('patient'))))
        }
        if(path==='/backups'){
          if(demo||user.role!=='Dentiste'||!store.backups)return reply(403,{error:'Sauvegardes indisponibles.'})
          return reply(200,await store.backups.list())
        }
        if(path==='/stock'){
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès au stock refusé.'})
          return reply(200,store.stock.snapshot())
        }
        if(path==='/finance'){
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
          return reply(200,store.finance(url.searchParams.get('month')))
        }
        if(path==='/invoices'){
          const patient=url.searchParams.get('patient')
          return reply(200,store.invoices(patient===null?undefined:Number(patient)))
        }
        if(path==='/acts') return reply(200,store.acts(Number(url.searchParams.get('patient'))))
        if(path==='/prescriptions'){
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
          return reply(200,store.prescriptions(Number(url.searchParams.get('patient'))))
        }
        if(path==='/clinic') return reply(200,store.clinic())
        if(path==='/state') return reply(200,store.state(url.searchParams.get('day')))
        if(path==='/accounts' && user?.role==='Dentiste') return reply(200,store.accounts.list())
        return reply(403,{error:'Accès réservé au dentiste.'})
      }
      if(req.method!=='POST'||req.headers.origin!=='http://'+host) return reply(403,{})
      let body=''
      req.setEncoding('utf8')
      for await(const chunk of req) {
        body+=chunk
        if(body.length>(path==='/record'?150000:path==='/invoices'?24000:4096)) return reply(413,{error:'Formulaire trop long.'})
      }
      const data=JSON.parse(body)
      if(!data || typeof data!=='object') return reply(400,{})
      if(!demo&&(path==='/setup'||path==='/login')){
        const session=await auth.start(data,path==='/setup')
        if(path==='/setup'&&store.backups)void run()
        return reply(200,session)
      }
      if(path==='/logout'){auth.logout(key);return reply(200,{})}
      const user=demo?null:auth.current(key)
      const actor=demo?'Démo':user.name||user.login
      if(path==='/accounts/name'){
        if(user?.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
        store.accounts.rename(data)
        return reply(200,{})
      }
      if(path==='/accounts'||path==='/accounts/active'){
        if(user?.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
        if(path==='/accounts') return reply(200,await store.accounts.create(data))
        store.accounts.toggle(data)
        auth.revoke(data.id)
        return reply(200,{})
      }
      switch(path){
        case '/backups':
        case '/backups/restore':
          if(demo||user.role!=='Dentiste'||!store.backups)return reply(403,{error:'Accès refusé.'})
          try{
            if(path==='/backups/restore')return reply(200,await store.backups.restore(data.name))
            await store.backups.save()
            return reply(200,await store.backups.list())
          }catch{return reply(400,{error:'Opération impossible. Vérifie la clé, l’archive et l’espace disponible.'})}
        case '/stock':
          if(!demo&&user.role!=='Dentiste')
            return reply(403,{error:'Opération de stock non autorisée.'})
          return reply(200,store.stock.save(data,actor))
        case '/expenses':
        case '/expenses/cancel':
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
          return reply(200,path==='/expenses'?store.expense(data,actor):store.cancelExpense(data,actor))
        case '/clinic':
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
          return reply(200,store.saveClinic(data))
        case '/record':
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
          return reply(200,store.consult(data,actor))
        case '/invoices': return reply(200,store.invoice(data,actor))
        case '/payments': return reply(200,store.payment(data,actor))
        case '/prescriptions':
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
          return reply(200,store.prescription(data,actor))
        case '/prescriptions/cancel':
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé au dentiste.'})
          return reply(200,store.cancelPrescription(data,actor,demo?null:user.id))
        case '/patients': return reply(200,{id:store.savePatient(data)})
        case '/visits': return reply(200,{id:store.book(data)})
        case '/status': store.status(data); return reply(200,{})
        default: return reply(404,{})
      }
    }catch(e){
      if(e instanceof AccessError) return reply(e.status,{error:e.message})
      if(e instanceof InputError || e instanceof SyntaxError) return reply(400,{error:e instanceof InputError?e.message:'Format invalide'})
      return reply(500,{error:'Erreur locale de stockage'})
    }
  })
  let interval
  const run=()=>store.backups.automatic().catch(()=>console.error('Échec de la sauvegarde automatique.'))
  if(store.backups&&!demo){
    const schedule=()=>{
      void run()
      interval=setInterval(run,2*60*60*1000)
      interval.unref()
    }
    if(server.listening)schedule()
    else server.once('listening',schedule)
  }
  server.on('close',()=>{
    clearInterval(interval)
    const pending=store.backups?.pending()
    if(pending)pending.then(()=>store.close(),()=>store.close())
    else store.close()
  })
  return server.listening?server:server.listen(port,'127.0.0.1')
}

export async function startLocal(open,port=47821){
  const server=await reservePort(port)
  let store
  try{
    store=open()
    return createApp(store,port,false,server)
  }catch(error){
    server.close()
    store?.close()
    throw error
  }
}

if(import.meta.main){
  try{
    const server=await startLocal(()=>{
      mkdirSync('data',{recursive:true})
      if(existsSync('data/prototype.sqlite')&&!existsSync('data/cabinet.dpapi')){
        throw Error('Clé Windows absente. Pour une ancienne base en clair, arrêtez le serveur, sauvegardez data et lancez npm run migrate. Pour une base déjà chiffrée, récupérez la clé ou restaurez une archive.')
      }
      return openStore('data/prototype.sqlite','data')
    })
    launch(server)
  }catch(e){
    console.error('Ouverture impossible.',e.message)
    process.exitCode=1
  }
}

export function launch(server){
  const ready=()=>{
    const url='http://127.0.0.1:'+server.address().port
    console.log('e-Nify — '+url+' — Ctrl+C pour arrêter')
    if(process.argv.includes('--desktop')){
      const edge=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].map(root=>root+'/Microsoft/Edge/Application/msedge.exe').find(p=>existsSync(p))
      if(edge) spawn(edge,['--app='+url],{stdio:'ignore'})
    }
  }
  if(server.listening)ready()
  else server.once('listening',ready)
}
