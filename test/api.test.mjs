import {test} from 'node:test'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {createApp,startLocal} from '../server.mjs'
import {openStore} from '../backend/store.mjs'

test('API locale, protection de session et réservation',async t=>{
  const server=createApp(openStore(':memory:'))
  t.after(()=>server.close())
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const html=await (await fetch(origin)).text()
  assert.ok(html.includes('<title>e-Nify</title>'))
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
  const [invoice]=await (await post('/invoices',{patient:id,currency:'MGA',lines:[{label:'Test',amount:68000}]})).json()
  const deposit={id:invoice.id,method:'Espèces',amount:20000,expectedBalance:68000,author:'Autre'}
  const attempts=await Promise.all([post('/payments',deposit),post('/payments',deposit)])
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,400])
  const [updated]=await (await fetch(origin+'/invoices',{headers})).json()
  assert.equal(updated.balance,48000)
  assert.equal(updated.payments[0].author,'admin')
  assert.equal((await post('/invoices/status',{id:invoice.id,status:'Payée'})).status,404)
})

test('Un deuxième lancement laisse la base fermée et le serveur initial accessible',async t=>{
  const server=await startLocal(()=>openStore(':memory:'),0)
  const port=server.address().port
  let opened=false
  await assert.rejects(startLocal(()=>{opened=true;return openStore(':memory:')},port),e=>
    e.cause?.code==='EADDRINUSE'&&e.message.includes('Ctrl+C'))
  assert.equal(opened,false)
  const url='http://127.0.0.1:'+port
  assert.equal((await fetch(url)).status,200)
  await new Promise(resolve=>server.close(resolve))
  await assert.rejects(startLocal(()=>{throw Error('Base indisponible')},port),/Base indisponible/)
  const restarted=await startLocal(()=>openStore(':memory:'),port)
  t.after(()=>restarted.close())
  assert.equal((await fetch(url)).status,200)
})
