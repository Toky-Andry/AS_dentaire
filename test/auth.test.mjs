import {test} from 'node:test'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {createApp} from '../server.mjs'
import {openStore} from '../backend/store.mjs'
import {sessions} from '../backend/auth.mjs'

const admin={login:'Admin',password:'exemple fictif de test'}
const staff={login:'Ana',password:'mot de passe de test',role:'Accueil'}
async function client(t,demo=false){
  const server=createApp(openStore(':memory:'),0,demo)
  t.after(()=>server.close())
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
  assert.equal(root.user.role,'Administrateur')
  assert.equal((await request('setup','',admin)).status,409)
  assert.equal((await request('accounts',root.key,{...staff,role:'Administrateur'})).status,400)
  const account=await (await request('accounts',root.key,staff)).json()
  assert.deepEqual(Object.keys(account).sort(),['active','id','login','role'])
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
  assert.equal(service.current(key,false).role,'Administrateur')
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
  const note={patient:1,previous:0,author:'autre',notes:'Note confidentielle',plan:'Prochaine séance',allergies:'Non renseignées',history:''}
  for(const token of [reception,adminKey]){
    assert.equal((await request('record?patient=1',token)).status,403)
    assert.equal((await request('record',token,note)).status,403)
  }
  const [first]=await (await request('record',key,note)).json()
  assert.equal(first.author,dentist.login)
  assert.equal((await request('record',key,note)).status,400)
  assert.equal((await request('record',key,{...note,patient:3})).status,400)
  const second={...note,previous:first.id,allergies:'Exemple fictif',notes:'Suivi'}
  assert.equal((await request('record',key,second)).status,200)
  const list=await (await request('record?patient=1',key)).json()
  assert.equal(list.length,2)
  assert.equal(list[0].allergies,second.allergies)
  assert.deepEqual(list[1],first)
  assert.deepEqual(await (await request('record?patient=2',key)).json(),[])
  assert.doesNotMatch(await (await request('state?day=2026-12-21',reception)).text(),/confidentielle|allergies/)
})
