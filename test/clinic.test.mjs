import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {build} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {openStore,InputError} from '../backend/store.mjs'
import {createApp} from '../server.mjs'

test('Paramètres du cabinet : valeurs par défaut, validation et persistance',t=>{
  const dir=mkdtempSync(join(tmpdir(),'as-clinic-'))
  const path=join(dir,'test.sqlite')
  t.after(()=>rmSync(dir,{recursive:true}))
  const db=openStore(path)
  assert.deepEqual({...db.clinic()},{name:'Cabinet dentaire',address:'',phone:''})
  for(const data of [{name:''},{name:'A'},{name:'x'.repeat(101)},{name:'Cabinet',phone:'abc'},{name:'Cabinet',phone:'123'},{name:'Cabinet',address:'x'.repeat(301)}]){
    assert.throws(()=>db.saveClinic(data),InputError)
  }
  const saved=db.saveClinic({name:'Cabinet Fictif',address:'1 rue Test\nAntananarivo',phone:'020 00 000 00'})
  assert.deepEqual(saved,{name:'Cabinet Fictif',address:'1 rue Test\nAntananarivo',phone:'+261 20 00 000 00'})
  db.saveClinic({name:'Cabinet Fictif',address:'',phone:''})
  assert.deepEqual({...db.clinic()},{name:'Cabinet Fictif',address:'',phone:''})
  db.close()
  const reopened=openStore(path)
  assert.equal(reopened.clinic().name,'Cabinet Fictif')
  reopened.close()
})

test('En-tête des documents et modification réservée à l’administrateur',async t=>{
  await build({entryPoints:['src/Clinic.tsx'],outfile:'dist/test-clinic.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {ClinicHeader,defaultClinic}=await import('../dist/test-clinic.mjs')
  assert.equal(defaultClinic.name,'Cabinet dentaire')
  const plain=renderToStaticMarkup(createElement(ClinicHeader,{}))
  assert.match(plain,/Cabinet dentaire/)
  const view=renderToStaticMarkup(createElement(ClinicHeader,{clinic:{name:'Cabinet Fictif',address:'1 rue Test',phone:'020 00 000 00'}}))
  assert.match(view,/Cabinet Fictif/)
  assert.match(view,/1 rue Test/)
  assert.match(view,/\+261 20 00 000 00/)
  const server=createApp(openStore(':memory:'))
  t.after(()=>server.close())
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const html=await (await fetch(origin)).text()
  const token=html.match(/name="session" content="([^"]+)"/)[1]
  const headers={origin,'x-session':token}
  const post=(path,data,h=headers)=>fetch(origin+path,{method:'POST',headers:h,body:JSON.stringify(data)})
  const login=await post('/setup',{login:'admin',password:'phrase de test uniquement'})
  headers.authorization='Bearer '+(await login.json()).key
  assert.equal((await (await fetch(origin+'/clinic',{headers})).json()).name,'Cabinet dentaire')
  assert.equal((await post('/clinic',{name:'Cabinet Fictif',address:'',phone:''})).status,200)
  assert.equal((await post('/clinic',{name:''})).status,400)
  assert.equal((await (await fetch(origin+'/clinic',{headers})).json()).name,'Cabinet Fictif')
  assert.equal((await post('/accounts',{login:'assistant',password:'phrase de test uniquement',role:'Assistant'})).status,200)
  const second=await post('/login',{login:'assistant',password:'phrase de test uniquement'})
  const other={...headers,authorization:'Bearer '+(await second.json()).key}
  assert.equal((await post('/clinic',{name:'Autre'},other)).status,403)
  assert.equal((await (await fetch(origin+'/clinic',{headers:other})).json()).name,'Cabinet Fictif')
})
