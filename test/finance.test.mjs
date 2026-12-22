import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {openStore,InputError} from '../backend/store.mjs'

const expense={day:'2024-02-29',category:'Fournitures',label:'Gants',amount:7500}
test('Date de Madagascar, paiement partiel, journal et annulation après réouverture',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'asd-finance-'))
  const file=join(dir,'test.sqlite')
  let db=openStore(file)
  t.after(()=>{db.close();rmSync(dir,{recursive:true})})
  const patient=db.savePatient({name:'Patient fictif',phone:''})
  const [bill]=db.invoice({patient,currency:'MGA',lines:[{label:'Acte',amount:68000}],
    initialPayment:{amount:20000,method:'Espèces'}},'Test')
  db.payment({id:bill.id,amount:48000,expectedBalance:48000,method:'MVola'},'Test')
  const {id}=db.expense(expense,'Test')
  db.close()
  const raw=new DatabaseSync(file)
  raw.exec("UPDATE payments SET created=CASE id WHEN 1 THEN '2024-02-29T20:59:59.999Z' ELSE '2024-02-29T21:00:00.000Z' END")
  raw.close()
  db=openStore(file)
  await build({entryPoints:['src/Finance.tsx'],outfile:'dist/test-finance.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {Ledger,totals}=await import('../dist/test-finance.mjs')
  const report=db.finance('2024-02')
  assert.deepEqual(totals(report.entries),{income:20000,expense:7500,net:12500})
  assert.equal(db.finance('2024-03').entries[0].day,'2024-03-01')
  assert.equal(totals(db.finance('2024-03').entries).income,48000)
  assert.equal(db.finance('2024-01').entries.length,0)
  const view=day=>renderToStaticMarkup(createElement(Ledger,{report,day}))
  assert.match(view(''),/12\s500 Ar/)
  assert.equal((view('').match(/aria-pressed=/g)??[]).length,29)
  assert.doesNotMatch(view('2024-02-28'),/Gants/)
  assert.doesNotMatch(view(''),/Patient fictif/)
  db.cancelExpense({id},'Gestion')
  const updated=db.finance('2024-02').entries
  assert.equal(updated.length,2)
  assert.equal(updated.find(e=>e.kind==='expense').cancelledBy,'Gestion')
  assert.equal(totals(updated).net,20000)
  assert.throws(()=>db.cancelExpense({id},'Gestion'),InputError)
})
test('Validation des dépenses et de la période',t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  for(const edit of [{amount:0},{amount:1.2},{amount:-1},{day:'2024-02-30'},{day:'9999-01-01'},{category:'?'},{label:''}])
    assert.throws(()=>db.expense({...expense,...edit},'Test'),InputError)
  assert.throws(()=>db.finance('2024-13'),InputError)
  assert.equal(db.finance('2024-02').entries.length,0)
})

test('Journal sur le pilote chiffré, factures et patients du plus récent au plus ancien',t=>{
  const dir=mkdtempSync(join(tmpdir(),'enify-finance-'))
  const file=join(dir,'test.sqlite')
  const db=openStore(file,dir)
  t.after(()=>{db.close();rmSync(dir,{recursive:true})})
  assert.deepEqual(db.finance('2026-12').entries,[])
  const first=db.savePatient({name:'Alice',phone:''})
  const second=db.savePatient({name:'Zara',phone:''})
  const third=db.savePatient({name:'Emma',phone:''})
  db.savePatient({id:first,name:'Alice Exemple',phone:''})
  assert.deepEqual(db.state('2026-12-22').patients.map(p=>p.id),[third,second,first])
  for(const patient of [first,second]){
    db.invoice({patient,currency:'MGA',lines:[{label:'Acte',amount:10000}],initialPayment:{amount:4000,method:'MVola'}},'Test')
  }
  const bills=db.invoices()
  assert.deepEqual(bills.map(b=>b.patient),[second,first])
  const month=new Date(Date.parse(bills[0].payments[0].created)+10800000).toISOString().slice(0,7)
  assert.deepEqual(db.finance(month).entries.map(e=>e.amount),[4000,4000])
  const {id}=db.expense(expense,'Test')
  assert.equal(db.finance('2024-02').entries[0].amount,7500)
  db.cancelExpense({id},'Test')
  assert.equal(db.finance('2024-02').entries[0].cancelledBy,'Test')
})

test('Les tris par ancienneté et par nom préservent la liste originale',async()=>{
  await build({entryPoints:['src/ListOrder.tsx'],outfile:'dist/test-order.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {orderRows}=await import('../dist/test-order.mjs')
  const rows=[{id:3,name:'Éva'},{id:2,name:'Zoé'},{id:1,name:'Alice'}]
  const ids=order=>orderRows(rows,order).map(row=>row.id)
  assert.deepEqual(ids('oldest'),[1,2,3])
  assert.deepEqual(ids('name'),[1,3,2])
  assert.deepEqual(ids('recent'),[3,2,1])
})
