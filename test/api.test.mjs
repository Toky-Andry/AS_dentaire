import {test} from 'node:test'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {createApp} from '../server.mjs'
import {openStore} from '../backend/store.mjs'

test('API locale, protection de session et réservation',async t=>{
  const server=createApp(openStore(':memory:'))
  t.after(()=>server.close())
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const html=await (await fetch(origin)).text()
  const token=html.match(/name="session" content="([^"]+)"/)[1]
  const headers={origin,'x-session':token}
  const post=(path,data)=>fetch(origin+path,{method:'POST',headers,body:JSON.stringify(data)})
  const url=origin+'/state?day=2026-12-22'
  assert.equal((await fetch(url)).status,403)
  assert.equal((await fetch(origin+'/app.js')).status,200)
  assert.equal((await fetch(url,{headers})).status,401)
  const login=await post('/setup',{login:'admin',password:'phrase de test uniquement'})
  assert.equal(login.status,200)
  headers.authorization='Bearer '+(await login.json()).key
  const {id}=await (await post('/patients',{name:'Test Exemple',phone:''})).json()
  const visit={patient:id,day:'2026-12-22',start:600,duration:45,reason:'Essai'}
  assert.equal((await post('/visits',visit)).status,200)
  assert.equal((await post('/visits',visit)).status,400)
  assert.equal((await fetch(url,{headers}).then(r=>r.json())).visits[0].name,'Test Exemple')
})
