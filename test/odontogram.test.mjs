import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {openStore} from '../backend/store.mjs'

test('Odontogramme : rendu des 32 dents, états courants et historique par dent',async t=>{
  await build({entryPoints:['src/Odontogram.tsx'],outfile:'dist/test-odontogram.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {Odontogram,toothHistory,currentStates}=await import('../dist/test-odontogram.mjs')
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const patient=db.savePatient({name:'Patient Démo',phone:''})
  db.consult({patient,previous:0,allergies:'',history:'',notes:'Première visite',plan:'',
    teeth:[{tooth:36,state:'Obturée',care:'Composite'},{tooth:16,state:'Carie',care:''}]},'Dentiste')
  const first=db.record(patient)
  db.consult({patient,previous:first[0].id,allergies:'',history:'',notes:'Contrôle',plan:'',
    teeth:[{tooth:36,state:'Couronne',care:'Céramique'}]},'Dentiste')
  const entries=db.record(patient)
  const history=toothHistory(entries)
  const current=currentStates(history)
  assert.equal(current.get(36),'Couronne')
  assert.equal(current.get(16),'Carie')
  assert.equal(current.has(11),false)
  assert.deepEqual(history.get(36).map(h=>h.state),['Couronne','Obturée'])
  assert.deepEqual(history.get(16).map(h=>h.care),[''])
  const view=renderToStaticMarkup(createElement(Odontogram,{states:current,selected:36}))
  assert.equal((view.match(/aria-label="Dent /g)??[]).length,32)
  assert.match(view,/aria-label="Dent 36 : Couronne"/)
  assert.match(view,/aria-label="Dent 16 : Carie"/)
  assert.match(view,/aria-label="Dent 11 : Non évaluée"/)
  assert.equal((view.match(/selected-tooth/g)??[]).length,1)
  assert.match(view,/aria-pressed="true"/)
  assert.match(view,/Obturée/)
  const milk=renderToStaticMarkup(createElement(Odontogram,{states:new Map([[51,'Carie']]),selected:51}))
  const numbers=[...milk.matchAll(/aria-label="Dent (\d+) :/g)].map(m=>Number(m[1]))
  assert.deepEqual(numbers,[55,54,53,52,51,61,62,63,64,65,85,84,83,82,81,71,72,73,74,75])
  assert.match(milk,/Dent 51 : Carie/)
  assert.match(milk,/Dent 85 : Non évaluée/)
  assert.doesNotMatch(milk,/Dent 36 :/)
})

test('Odontogramme : refus des dents invalides ou en double et persistance des soins',t=>{
  const folder=mkdtempSync(join(tmpdir(),'asd-tooth-'))
  t.after(()=>rmSync(folder,{recursive:true}))
  const path=join(folder,'test.sqlite')
  const db=openStore(path)
  const patient=db.savePatient({name:'Patient Démo',phone:''})
  const base={patient,previous:0,allergies:'',history:'',notes:'Visite',plan:''}
  for(const teeth of [[{tooth:99,state:'Carie',care:''}],[{tooth:36,state:'Inconnue',care:''}],
    [{tooth:36,state:'Carie',care:''},{tooth:36,state:'Saine',care:''}]])
    assert.throws(()=>db.consult({...base,teeth},'Dentiste'),/dent|État/)
  db.consult({...base,teeth:[{tooth:36,state:'Obturée',care:'Composite'}]},'Dentiste')
  db.close()
  const reopened=openStore(path)
  try {
    const entries=reopened.record(patient)
    assert.equal(entries.length,1)
    assert.deepEqual(entries[0].teeth,[{tooth:36,state:'Obturée',care:'Composite'}])
  } finally {reopened.close()}
})

test('Dentition mixte et annulation intégrale lorsque le soin est invalide',t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const patient=db.savePatient({name:'Exemple B',phone:''})
  const base={patient,previous:0,allergies:'',history:'',notes:'Visite fictive',plan:''}
  const teeth=[{tooth:11,state:'Saine',care:''},{tooth:51,state:'Absente',care:'Exemple'}]
  assert.throws(()=>db.consult({...base,teeth:[...teeth,{tooth:65,state:'Carie',care:'x'.repeat(301)}]},'Démo'))
  assert.deepEqual(db.record(patient),[])
  const [first]=db.consult({...base,teeth},'Démo')
  assert.deepEqual(first.teeth,teeth)
  const [second,original]=db.consult({...base,previous:first.id,teeth:[{tooth:11,state:'Non évaluée',care:''}]},'Démo')
  assert.deepEqual(original,first)
  assert.equal(second.teeth[0].state,'Non évaluée')
})
import {devices,toggleTooth} from '../src/device.ts'
test('Solonify sur plusieurs dents, historique et facturation unique après la pose',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'enify-device-'))
  const file=join(folder,'test.sqlite')
  let db=openStore(file,folder)
  t.after(()=>{db.close();rmSync(folder,{recursive:true})})
  const patient=db.savePatient({name:'Test dispositif',phone:''})
  const base={patient,previous:0,allergies:'',history:'',notes:'Exemple',plan:'Pose de prothèse amovible partielle'}
  const device={type:devices[0],teeth:[14,16],done:false}
  for(const teeth of [[],[14,14],[14,41],[99],[14,54]])assert.throws(()=>db.consult({...base,device:{...device,teeth}},'Test'))
  assert.throws(()=>db.consult({...base,device:{...device,type:devices[1]}},'Test'))
  const [planned]=db.consult({...base,device,teeth:[{tooth:14,state:'Absente',care:''}]},'Test')
  assert.deepEqual(db.acts(patient),[])
  db.consult({...base,previous:planned.id,device:{...device,done:true}},'Test')
  db.close()
  db=openStore(file,folder)
  const records=db.record(patient)
  assert.deepEqual(records[0].device.teeth,[16,14])
  assert.equal(records[0].device.done,true)
  const acts=db.acts(patient)
  assert.equal(acts.length,1)
  assert.match(acts[0].label,/partielle · 16, 14/)
  const bill={patient,currency:'MGA',lines:[{...acts[0],amount:120000}]}
  db.invoice(bill,'Test')
  assert.throws(()=>db.invoice(bill,'Test'),/déjà facturé/)
  assert.deepEqual(db.acts(patient),[])
  await build({entryPoints:['src/Odontogram.tsx'],outfile:'dist/test-device.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {toothHistory,currentStates,Odontogram}=await import('../dist/test-device.mjs')
  const history=toothHistory(records)
  assert.match(history.get(16)[0].care,/Réalisé/)
  assert.equal(currentStates(history).get(14),'Absente')
  assert.equal(currentStates(history).has(16),false)
  const selection=toggleTooth(toggleTooth([14,15],16),15)
  const view=renderToStaticMarkup(createElement(Odontogram,{states:currentStates(history),selected:null,selection,onArcade:()=>{}}))
  assert.equal((view.match(/selected-tooth/g)??[]).length,2)
  assert.match(view,/Toute l’arcade supérieure/)
})
