import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openStore,InputError} from '../backend/store.mjs'

const day='2026-12-21'
const patient={name:'Patient Exemple',phone:'032 00 000 00'}
const visit={day,patient:1,start:540,duration:30,reason:'Contrôle'}
function setup(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  db.savePatient(patient)
  return db
}
test('Notifications du jour, limites horaires et soldes en ariary',t=>{
  const db=setup(t)
  const id=db.book(visit)
  const read=(h,m)=>db.notifications(false,new Date(2026,11,21,h,m))
  assert.equal(read(7,59).visits,0)
  assert.equal(read(8,0).visits,1)
  assert.equal(read(9,0).visits,1)
  assert.equal(read(9,1).visits,0)
  db.status({id,status:'En attente'})
  assert.deepEqual(read(8,30),{day,visits:0,unpaid:0})
  const [bill]=db.invoice({patient:1,currency:'MGA',lines:[{label:'Test',amount:100}]},'Test')
  const pay=expectedBalance=>db.payment({id:bill.id,method:'Espèces',amount:50,expectedBalance},'Test')
  pay(100)
  assert.equal(read(8,30).unpaid,1)
  pay(50)
  assert.equal(read(8,30).unpaid,0)
})
test('Création, modification et détection de doublon',t=>{
  const db=setup(t)
  assert.throws(()=>db.savePatient(patient),InputError)
  db.savePatient({...patient,id:1,name:'Exemple Modifié'})
  assert.equal(db.state(day).patients[0].name,'Exemple Modifié')
})
test('Refus des chevauchements, créneaux adjacents et jours différents acceptés',t=>{
  const db=setup(t)
  db.book(visit)
  for(const start of [525,540,555]) assert.throws(()=>db.book({...visit,start}),/occupé/)
  db.book({...visit,start:570})
  db.book({...visit,day:'2026-12-22'})
  assert.equal(db.state(day).visits.length,2)
})
test('Annulation et nouvelle réservation',t=>{
  const db=setup(t)
  const id=db.book(visit)
  db.status({id,status:'En attente'})
  db.status({id,status:'Annulé'})
  db.book(visit)
  assert.throws(()=>db.status({id,status:'Prévu'}),InputError)
})
test('Validation des champs',t=>{
  const db=setup(t)
  for(const edit of [{day:'2026-02-30'},{patient:2},{duration:0},{start:1430},{reason:''}])
    assert.throws(()=>db.book({...visit,...edit}),InputError)
})
test('Données conservées après réouverture de SQLite',t=>{
  const folder=mkdtempSync(join(tmpdir(),'asd-test-'))
  t.after(()=>rmSync(folder,{recursive:true}))
  const path=join(folder,'test.sqlite')
  const db=openStore(path)
  db.savePatient(patient)
  db.book(visit)
  db.close()
  const reopened=openStore(path)
  try {assert.equal(reopened.state(day).visits[0].name,patient.name)}
  finally {reopened.close()}
})
test('Déplacement atomique, refus des collisions et des changements de patient',t=>{
  const db=setup(t)
  const id=db.book(visit)
  db.book({...visit,start:600})
  assert.throws(()=>db.book({...visit,id,start:590}),/occupé/)
  assert.equal(db.state(day).visits[0].start,540)
  const other=db.savePatient({name:'Autre Exemple',phone:''})
  assert.throws(()=>db.book({...visit,id,patient:other}),InputError)
  assert.equal(db.book({...visit,id,start:545}),id)
  db.book({...visit,id,day:'2026-12-22'})
  assert.equal(db.state(day).visits.length,1)
  assert.equal(db.state(day).upcoming[0].id,id)
  db.status({id,status:'Annulé'})
  assert.equal(db.state(day).upcoming.length,0)
  assert.throws(()=>db.book({...visit,id}),InputError)
})
test('Prochaines visites dans l’ordre chronologique, quatre au maximum',t=>{
  const db=setup(t)
  for(let i=6;i>0;i--)db.book({...visit,day:'2026-12-2'+i})
  assert.deepEqual(db.state(day).upcoming.map(v=>v.day),['2026-12-22','2026-12-23','2026-12-24','2026-12-25'])
})
