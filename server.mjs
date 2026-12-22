import {createServer} from 'node:http'
import {readFileSync, mkdirSync, existsSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {openStore, InputError} from './backend/store.mjs'
import {sessions, AccessError} from './backend/auth.mjs'

export function createApp(store, port=0, demo=false) {
  const token=randomUUID()
  const auth=sessions(store.accounts)
  const assets = {
    '/app.js':['text/javascript',readFileSync('dist/app.js')],
    '/app.css':['text/css',readFileSync('dist/app.css')],
    '/':['text/html',`<!doctype html><html lang="fr" data-demo="${demo}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="session" content="${token}"><title>AS Dentaire</title><link rel="stylesheet" href="/app.css"><script defer src="/app.js"></script></head><body><div id="root"></div></body></html>`]
  }
  const server=createServer(async(req,res)=>{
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
        const user=demo?null:auth.current(key,path!=='/session' || url.searchParams.get('active')==='1')
        if(path==='/session') return reply(200,{user})
        if(path==='/record'){
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé aux dentistes.'})
          return reply(200,store.record(Number(url.searchParams.get('patient'))))
        }
        if(path==='/invoices'){
          const patient=url.searchParams.get('patient')
          return reply(200,store.invoices(patient===null?undefined:Number(patient)))
        }
        if(path==='/prescriptions'){
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé aux dentistes.'})
          return reply(200,store.prescriptions(Number(url.searchParams.get('patient'))))
        }
        if(path==='/state') return reply(200,store.state(url.searchParams.get('day')))
        if(path==='/accounts' && user?.role==='Administrateur') return reply(200,store.accounts.list())
        return reply(403,{error:'Accès réservé à l’administrateur.'})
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
      if(!demo&&(path==='/setup'||path==='/login')) return reply(200,await auth.start(data,path==='/setup'))
      if(path==='/logout'){auth.logout(key);return reply(200,{})}
      const user=demo?null:auth.current(key)
      if(path==='/accounts'||path==='/accounts/active'){
        if(user?.role!=='Administrateur') return reply(403,{error:'Accès réservé à l’administrateur.'})
        if(path==='/accounts') return reply(200,await store.accounts.create(data))
        store.accounts.toggle(data)
        auth.revoke(data.id)
        return reply(200,{})
      }
      switch(path){
        case '/record':
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé aux dentistes.'})
          return reply(200,store.consult(data,demo?'Démo':user.login))
        case '/invoices': return reply(200,store.invoice(data,demo?'Démo':user.login))
        case '/payments': return reply(200,store.payment(data,demo?'Démo':user.login))
        case '/prescriptions':
          if(!demo&&user.role!=='Dentiste') return reply(403,{error:'Accès réservé aux dentistes.'})
          return reply(200,store.prescription(data,demo?'Démo':user.login))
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
  server.on('close',()=>store.close())
  return server.listen(port,'127.0.0.1')
}

if(import.meta.main){
  mkdirSync('data',{recursive:true})
  const server=createApp(openStore('data/prototype.sqlite'),47821)
  launch(server)
}

export function launch(server){
  server.on('listening',()=>{
    const url='http://127.0.0.1:'+server.address().port
    console.log('AS Dentaire — '+url+' — Ctrl+C pour arrêter')
    if(process.argv.includes('--desktop')){
      const edge=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].map(root=>root+'/Microsoft/Edge/Application/msedge.exe').find(p=>existsSync(p))
      if(edge) spawn(edge,['--app='+url],{stdio:'ignore'})
    }
  })
}
