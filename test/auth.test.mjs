import {test} from 'node:test'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {createApp} from '../server.mjs'
import {openStore} from '../backend/store.mjs'
import {sessions} from '../backend/auth.mjs'

const admin={login:'Admin',password:'exemple fictif de test'}
const staff={login:'Ana',password:'mot de passe de test',role:'Assistant'}
async function client(t,demo=false,store=openStore(':memory:')){
  const server=createApp(store,0,demo)
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const html=await (await fetch(origin)).text()
  const token=html.match(/name="session" content="([^"]+)"/)[1]
  return (path,key='',data)=>fetch(origin+'/'+path,{
    headers:{origin,'x-session':token,authorization:'Bearer '+key},
    method:data?'POST':'GET',body:JSON.stringify(data)
  })
}

test('Premier lancement, création limitée, permissions et révocation',async t=>{
  const request=await client(t)
  assert.equal((await (await request('access')).json()).setup,true)
  assert.equal((await request('patients','',{name:'Exemple',phone:''})).status,401)
  assert.equal((await request('setup','',{...admin,password:'abc'})).status,400)
  const root=await (await request('setup','',admin)).json()
  assert.equal(root.user.role,'Dentiste')
  assert.equal((await request('setup','',admin)).status,409)
  assert.equal((await request('accounts',root.key,{...staff,role:'Administrateur'})).status,400)
  const account=await (await request('accounts',root.key,staff)).json()
  assert.deepEqual(Object.keys(account).sort(),['active','id','login','name','role'])
  assert.equal((await request('accounts',root.key,staff)).status,409)
  assert.equal((await request('login','',{...staff,password:'mauvais exemple'})).status,401)
  const {key}=await (await request('login','',staff)).json()
  assert.equal((await request('state?day=2026-12-21',key)).status,200)
  assert.equal((await request('accounts',key)).status,403)
  assert.equal((await request('accounts',key,staff)).status,403)
  const toggle=(id,active)=>request('accounts/active',root.key,{id,active})
  assert.equal((await toggle(root.user.id,false)).status,400)
  assert.equal((await toggle(account.id,false)).status,200)
  assert.equal((await request('session',key)).status,401)
  assert.equal((await request('login','',staff)).status,401)
  assert.equal((await toggle(account.id,true)).status,200)
  assert.equal((await request('session',key)).status,401)
  assert.equal((await request('login','',staff)).status,200)
  await request('logout',root.key,{})
  assert.equal((await request('accounts',root.key)).status,401)
})
test('Nom affiché du compte repris sur les factures, reçus, ordonnances et consultations',async t=>{
  const request=await client(t)
  const login=async (path,data)=>(await (await request(path,'',data)).json()).key
  const root=await login('setup',{...admin,name:'Dr Rakoto'})
  const dentist={...staff,role:'Dentiste',login:'dentiste1',name:'Dr Rasoa'}
  assert.equal((await request('accounts',root,dentist)).status,200)
  const key=await login('login',{login:dentist.login,password:dentist.password})
  await request('patients',root,{name:'Patient Exemple',phone:''})
  const [invoice]=await (await request('invoices',root,{patient:1,currency:'MGA',lines:[{label:'Soin fictif',amount:10000}],initialPayment:{amount:10000,method:'Espèces'}})).json()
  assert.equal(invoice.author,'Dr Rakoto')
  assert.equal(invoice.payments[0].author,'Dr Rakoto')
  const [note]=await (await request('record',key,{patient:1,previous:0,notes:'Soin fictif',plan:'',allergies:'',history:'',teeth:[]})).json()
  assert.equal(note.author,'Dr Rasoa')
  const [rx]=await (await request('prescriptions',key,{patient:1,lines:[{drug:'Paracétamol',presentation:'',dosage:'1 comprimé',duration:'1 jour'}]})).json()
  assert.equal(rx.author,'Dr Rasoa')
  const data={patient:1,id:rx.id,reason:'Doublon',author:'Faux nom',cancelledAt:'hier'}
  await request('accounts',root,staff)
  const assistant=await login('login',staff)
  assert.equal((await request('prescriptions/delete',root,data)).status,404)
  assert.equal((await request('prescriptions/cancel','',data)).status,401)
  assert.equal((await request('prescriptions/cancel',assistant,data)).status,403)
  const [cancelled]=await (await request('prescriptions/cancel',root,data)).json()
  assert.equal(cancelled.author,'Dr Rasoa')
  assert.equal(cancelled.cancelledBy,'Dr Rakoto')
  assert.ok(Number.isFinite(Date.parse(cancelled.cancelledAt)))
  assert.equal((await request('prescriptions/cancel',key,data)).status,400)
  assert.deepEqual(await (await request('prescriptions?patient=1',key)).json(),[cancelled])
})

test('Modification du nom affiché réservée au dentiste',async t=>{
  const request=await client(t)
  const setup=await (await request('setup','',{...admin,name:'Dr Rakoto'})).json()
  const root=setup.key
  const account=await (await request('accounts',root,staff)).json()
  const {key}=await (await request('login','',staff)).json()
  assert.equal((await request('accounts/name',key,{id:account.id,name:'Dr X'})).status,403)
  assert.equal((await request('accounts/name','',{id:account.id,name:'Dr X'})).status,401)
  assert.equal((await request('accounts/name',root,{id:account.id,name:'x'.repeat(81)})).status,400)
  assert.equal((await request('accounts/name',root,{id:9999,name:'Dr X'})).status,400)
  assert.equal((await request('accounts/name',root,{id:account.id,name:'Dr Rasoa'})).status,200)
  assert.equal((await (await request('login','',staff)).json()).user.name,'Dr Rasoa')
  assert.equal((await request('accounts/name',root,{id:setup.user.id,name:'Dr Soa'})).status,200)
  assert.equal((await (await request('session',root)).json()).user.name,'Dr Soa')
})

test('Démo accessible sans création de compte',async t=>{
  const request=await client(t,true)
  assert.deepEqual(await (await request('access')).json(),{demo:true,setup:false})
  assert.equal((await request('state?day=2026-12-21')).status,200)
  assert.equal((await request('accounts')).status,403)
  assert.equal((await request('setup','',admin)).status,404)
})
test('Expiration sur horloge simulée et limitation des tentatives',async t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  let now=0
  const service=sessions(db.accounts,()=>now)
  const {key}=await service.start(admin,true)
  now=899999
  assert.equal(service.current(key,false).role,'Dentiste')
  now=900000
  assert.throws(()=>service.current(key),{status:401})
  for(let i=0;i<8;i++) await assert.rejects(service.start({},false),{status:400})
  await assert.rejects(service.start(admin,false),{status:429})
  now+=60001
  assert.equal((await service.start(admin,false)).user.login,'admin')
})

test('Dossier clinique réservé au dentiste, versionné et isolé par patient',async t=>{
  const request=await client(t)
  const login=async (path,data)=>(await (await request(path,'',data)).json()).key
  const adminKey=await login('setup',admin)
  const dentist={...staff,role:'Dentiste',login:'dentiste1'}
  for(const account of [staff,dentist])assert.equal((await request('accounts',adminKey,account)).status,200)
  const reception=await login('login',staff)
  const key=await login('login',dentist)
  for(const name of ['Exemple A','Exemple B']) await request('patients',reception,{name,phone:''})
  for(const path of ['finance?month=2026-12','stock','accounts','backups']){
    assert.equal((await request(path,reception)).status,403)
  }
  assert.equal((await request('expenses',reception,{})).status,403)
  assert.equal((await request('expenses/cancel',reception,{id:1})).status,403)
  for(const token of [adminKey,key]) assert.equal((await request('finance?month=2026-12',token)).status,200)
  const note={patient:1,previous:0,author:'autre',notes:'Note confidentielle',plan:'Prochaine séance',allergies:'Non renseignées',history:''}
  assert.equal((await request('record?patient=1',reception)).status,403)
  assert.equal((await request('record',reception,note)).status,403)
  assert.equal((await request('prescriptions?patient=1',reception)).status,403)
  const [first]=await (await request('record',key,note)).json()
  assert.equal(first.author,dentist.login)
  assert.equal((await request('record',key,note)).status,400)
  assert.equal((await request('record',key,{...note,patient:3})).status,400)
  const second={...note,previous:first.id,allergies:'Exemple fictif',notes:'Suivi'}
  assert.equal((await request('record',key,second)).status,200)
  const options=await (await request('acts?patient=1',reception)).json()
  assert.equal(options.length,2)
  assert.equal(options[0].label,'Prochaine séance')
  assert.equal(options[1].consultation,first.id)
  const invoice={patient:1,currency:'MGA',lines:[{...options[0],amount:5000}]}
  const attempts=await Promise.all([request('invoices',reception,invoice),request('invoices',key,invoice)])
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,400])
  assert.equal((await request('acts?patient=3',reception)).status,400)
  const list=await (await request('record?patient=1',key)).json()
  assert.equal(list.length,2)
  assert.equal(list[0].allergies,second.allergies)
  assert.deepEqual(list[1],first)
  assert.deepEqual(await (await request('record?patient=2',key)).json(),[])
  assert.equal((await request('record?patient=1',adminKey)).status,200)
  assert.doesNotMatch(await (await request('state?day=2026-12-21',reception)).text(),/confidentielle|allergies/)
})

test('Accès aux stocks selon le rôle, auteur déterminé par la session',async t=>{
  const request=await client(t)
  const login=async (path,data)=>(await (await request(path,'',data)).json()).key
  const root=await login('setup',admin)
  const dentist={...staff,role:'Dentiste',login:'dentiste1'}
  for(const account of [staff,dentist])await request('accounts',root,account)
  const reception=await login('login',staff)
  const key=await login('login',dentist)
  assert.equal((await request('stock',reception)).status,403)
  const product={kind:'product',name:'Exemple',unit:'boîtes',threshold:1}
  const {id}=await (await request('stock',key,product)).json()
  assert.equal((await request('notifications',key)).status,200)
  assert.equal((await (await request('notifications',key)).json()).stock.empty,1)
  assert.equal('stock' in await (await request('notifications',reception)).json(),false)
  const {lot}=await (await request('stock',key,{kind:'receive',product:id,quantity:5,code:'A'})).json()
  const snapshot=async()=> (await request('stock',key)).json()
  const version=(await snapshot()).products[0].lots[0].version
  const data={kind:'use',lot,version,quantity:1,author:'Autre'}
  assert.equal((await request('stock',reception,data)).status,403)
  const responses=await Promise.all([request('stock',key,data),request('stock',key,data)])
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,400])
  assert.equal((await snapshot()).moves[0].author,dentist.login)
})

test('Migration des anciens rôles vers Dentiste et Assistant',async t=>{
  const {DatabaseSync}=await import('node:sqlite')
  const {mkdtempSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const dir=mkdtempSync(join(tmpdir(),'asd-roles-'))
  const path=join(dir,'old.sqlite')
  const old=new DatabaseSync(path)
  old.exec(`CREATE TABLE accounts(id INTEGER PRIMARY KEY,login TEXT UNIQUE NOT NULL,role TEXT NOT NULL,
    salt BLOB NOT NULL,digest BLOB NOT NULL,active INTEGER NOT NULL DEFAULT 1);
    INSERT INTO accounts VALUES(1,'chef','Administrateur',x'00',x'00',1),(2,'dentiste','Dentiste',x'00',x'00',1),(3,'accueil','Accueil',x'00',x'00',1);`)
  old.close()
  const db=openStore(path)
  try{
    assert.deepEqual(db.accounts.list().map(a=>[a.login,a.role]),[['chef','Dentiste'],['dentiste','Dentiste'],['accueil','Assistant']])
  }finally{
    db.close()
    rmSync(dir,{recursive:true})
  }
})

test('Sauvegardes accessibles uniquement au dentiste',async t=>{
  const {mkdtempSync,rmSync}=await import('node:fs')
  const {join}=await import('node:path')
  const {tmpdir}=await import('node:os')
  const dir=mkdtempSync(join(tmpdir(),'asd-api-'))
  const store=openStore(join(dir,'test.sqlite'),dir)
  const request=await client(t,false,store)
  t.after(()=>rmSync(dir,{recursive:true}))
  const root=await (await request('setup','',admin)).json()
  await store.backups.pending()
  const {names}=await (await request('backups',root.key)).json()
  assert.equal(names.length,1)
  await request('accounts',root.key,staff)
  const {key}=await (await request('login','',staff)).json()
  assert.equal((await request('backups',key)).status,403)
  assert.equal((await request('backups',key,{})).status,403)
  assert.equal((await request('backups/restore',key,{name:names[0]})).status,403)
  assert.equal((await request('backups',root.key,{})).status,200)
  assert.equal((await request('backups/restore',root.key,{name:names[0]})).status,200)
})
