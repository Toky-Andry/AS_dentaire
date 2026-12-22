import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {build} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {openStore,InputError} from '../backend/store.mjs'

function temporary(t){
  const dir=mkdtempSync(join(tmpdir(),'as-billing-'))
  t.after(()=>{db?.close();rmSync(dir,{recursive:true})})
  const path=join(dir,'test.sqlite')
  let db
  return {path,track:store=>{db=store;return store}}
}
const bill={patient:1,currency:'MGA',lines:[{label:'Acte',amount:68000,tooth:36}]}
const payment={id:1,method:'MVola',amount:20000,expectedBalance:68000}
function setup(t,path=':memory:',track){
  const db=openStore(path)
  if(track)track(db)
  else t.after(()=>db.close())
  db.savePatient({name:'Exemple A',phone:''})
  db.invoice(bill,'Test')
  return db
}

test('Versement, solde, réouverture et réimpression du reçu initial',async t=>{
  const {path,track}=temporary(t)
  const db=setup(t,path,track)
  const p=db.payment(payment,'Accueil')
  assert.equal(p.balance,48000)
  assert.equal(db.invoices()[0].status,'Partielle')
  db.payment({...payment,amount:48000,expectedBalance:48000,method:'Espèces'},'Test')
  db.savePatient({id:1,name:'Nom modifié',phone:'0320000000',address:'Lot 12, Ville exemple'})
  const reopened=openStore(path)
  const [inv]=reopened.invoices()
  reopened.close()
  assert.equal(inv.status,'Payée')
  assert.equal(inv.paid,68000)
  assert.equal(inv.balance,0)
  assert.deepEqual(inv.payments[1],p)
  await build({entryPoints:['src/Billing.tsx'],outfile:'dist/test-billing.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {ReceiptContent,InvoiceContent}=await import('../dist/test-billing.mjs')
  const archive=renderToStaticMarkup(createElement(ReceiptContent,{payment:{...p,amount:1250,balance:2250},total:4500,currency:'EUR'}))
  for(const amount of ['45,00','10,00','12,50','22,50'])assert.ok(archive.replace(/\s/g,'').includes(amount+'€'))
  assert.match(archive,/Archive en euros/)
  assert.doesNotMatch(archive,/ Ar</)
  const sheet=renderToStaticMarkup(createElement(InvoiceContent,{invoice:inv,clinic:{name:'Cabinet Exemple',address:'1 rue fictive',phone:''}}))
  assert.match(sheet,/<h2 id="invoice-title">Facture de Nom modifié<\/h2>/)
  assert.match(sheet,/Lot 12, Ville exemple/)
  assert.match(sheet,/Facture nº 1/)
  assert.match(sheet,/Cabinet Exemple/)
  assert.match(sheet,/Nom modifié/)
  assert.match(sheet,/Test/)
  assert.match(sheet,/68\s000 Ar/)
  assert.match(sheet,/48\s000 Ar/)
  assert.match(sheet,/MVola/)
  assert.match(sheet,/Dr Test/)
  assert.match(sheet,/clinic-logo/)
  const view=renderToStaticMarkup(createElement(ReceiptContent,{payment:inv.payments[1],total:inv.total}))
  assert.match(view,/Dr Accueil/)
  assert.match(view,/clinic-logo/)
  assert.match(view,/Exemple A/)
  assert.match(view,/48\s000 Ar/)
  assert.match(view,/20\s000 Ar/)
  assert.match(view,/MVola/)
  assert.doesNotMatch(view,/Nom modifié/)
})

test('Refus des versements invalides, en double ou supérieurs au solde',t=>{
  const db=setup(t)
  for(const edit of [{amount:0},{amount:-1},{amount:0.5},{amount:68001},{method:'Autre'},{id:99},{expectedBalance:3}]){
    assert.throws(()=>db.payment({...payment,...edit},'Test'),InputError)
  }
  assert.equal(db.invoices()[0].payments.length,0)
  db.payment(payment,'Test')
  assert.throws(()=>db.payment(payment,'Test'),/solde a changé/)
  assert.throws(()=>db.payment({...payment,expectedBalance:48000,amount:48001},'Test'),InputError)
  assert.equal(db.invoices()[0].paid,20000)
  for(const amount of [0,-1,2.5])assert.throws(()=>db.invoice({...bill,lines:[{label:'Acte',amount}]},'Test'),InputError)
  assert.throws(()=>db.invoice({...bill,currency:undefined},'Test'),InputError)
})

test('Les anciennes factures en centimes restent en euros et en lecture seule',t=>{
  const {path,track}=temporary(t)
  const old=new DatabaseSync(path)
  old.exec(`
    CREATE TABLE patients(id INTEGER PRIMARY KEY,name TEXT,phone TEXT);
    INSERT INTO patients VALUES(1,'Archive','');
    CREATE TABLE invoices(id INTEGER PRIMARY KEY,patient INTEGER,author TEXT,created TEXT,status TEXT DEFAULT 'À régler');
    INSERT INTO invoices VALUES(1,1,'Demo','2026-12-21','Payée'),(2,1,'Demo','2026-12-21','À régler');
    CREATE TABLE invoice_lines(invoice INTEGER,position INTEGER,label TEXT,tooth INTEGER,amount INTEGER);
    INSERT INTO invoice_lines VALUES(1,0,'Acte',NULL,2300),(2,0,'Acte',NULL,4500);
    PRAGMA user_version=5;
  `)
  old.close()
  const db=openStore(path)
  track(db)
  assert.deepEqual(db.invoices().map(i=>[i.currency,i.total,i.balance]),[['EUR',4500,4500],['EUR',2300,0]])
  assert.throws(()=>db.payment({...payment,id:2,expectedBalance:4500,amount:500},'Test'),/archivée/)
  assert.equal(db.invoice(bill,'Test')[0].currency,'MGA')
})

test('Création en une fois, acompte, règlement intégral et paiement différé',t=>{
  const db=setup(t)
  const create=(amount)=>db.invoice({...bill,initialPayment:{amount,method:'Espèces'}},'Accueil')[0]
  const partial=create(20000)
  assert.equal(partial.status,'Partielle')
  assert.equal(partial.paid,20000)
  assert.equal(partial.balance,48000)
  assert.equal(partial.payments.length,1)
  assert.equal(partial.payments[0].invoice,partial.id)
  assert.equal(partial.payments[0].author,'Accueil')
  assert.equal(db.payment({id:partial.id,amount:48000,method:'MVola',expectedBalance:48000},'Accueil').balance,0)
  const full=create(68000)
  assert.equal(full.status,'Payée')
  assert.equal(full.balance,0)
  assert.equal(full.payments[0].amount,68000)
  const later=create(0)
  assert.equal(later.status,'À régler')
  assert.equal(later.payments.length,0)
  assert.equal(later.balance,68000)
})

test('Un versement initial refusé annule la facture et ses actes',t=>{
  const db=setup(t)
  const before=db.invoices()
  for(const initialPayment of [null,{}, {amount:100}, {amount:9,method:'Autre'},
    ...[68001,-1,3.5,'25'].map(amount=>({amount,method:'MVola'}))]){
    assert.throws(()=>db.invoice({...bill,initialPayment},'Test'),InputError)
    assert.deepEqual(db.invoices(),before)
  }
})

test('Actes du dossier repris pour la facture, sans doublon ni soin vide',t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const patient=db.savePatient({name:'Dossier Exemple',phone:''})
  const base={patient,previous:0,allergies:'',history:'',notes:'Soin fictif',plan:'',teeth:[]}
  const first=db.consult({...base,teeth:[{tooth:36,state:'Obturée',care:'Composite'},{tooth:16,state:'Carie',care:''}]},'Dr Test')
  const [act]=db.acts(patient)
  assert.equal(act.consultation,first[0].id)
  assert.equal(act.tooth,36)
  assert.equal(act.label,'Composite')
  const line={...act,amount:7500}
  const other=db.savePatient({name:'Plan Exemple',phone:''})
  const create=(lines,owner=patient,initialPayment)=>db.invoice({patient:owner,currency:'MGA',lines,initialPayment},'Dr Test')
  assert.throws(()=>create([line],other),InputError)
  assert.throws(()=>create([line,line]),InputError)
  assert.throws(()=>create([{...line,tooth:16}]),InputError)
  assert.throws(()=>create([{...line,label:'Autre'}]),InputError)
  assert.throws(()=>create([line],patient,{amount:8000,method:'MVola'}),InputError)
  assert.equal(db.invoices().length,0)
  assert.deepEqual(db.acts(patient),[act])
  create([line])
  assert.deepEqual(db.acts(patient),[])
  assert.throws(()=>create([line]),/déjà facturé/)
  assert.equal(db.invoices().length,1)
  db.consult({...base,previous:act.consultation,teeth:[{tooth:36,state:'Couronne',care:'Composite'}]},'Dr Test')
  const [next]=db.acts(patient)
  assert.notEqual(next.consultation,act.consultation)
  create([{...next,amount:9000}])
  assert.equal(db.invoices().length,2)
  db.consult({...base,patient:other,plan:'Détartrage et polissage',teeth:[{tooth:11,state:'Saine',care:''}]},'Dr Test')
  const [plan]=db.acts(other)
  assert.equal(plan.tooth,null)
  create([{...plan,amount:5000}],other)
  assert.deepEqual(db.acts(other),[])
  assert.throws(()=>db.acts(999),InputError)
})

test('Récapitulatif du paiement dans le formulaire de facture',async()=>{
  await build({entryPoints:['src/Billing.tsx'],outfile:'dist/test-payment.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {PaymentFields}=await import('../dist/test-payment.mjs')
  const view=amount=>renderToStaticMarkup(createElement(PaymentFields,{due:68000,creating:true,amount,setAmount:()=>{}}))
  assert.match(view(''),/Tout payer/)
  assert.match(view(''),/<select[^>]*disabled/)
  assert.match(view('20000'),/<select[^>]*required/)
  assert.match(view('20000'),/48\s000 Ar/)
  assert.match(view('68000'),/Paiement intégral/)
  assert.match(view('68000'),/<b>0 Ar/)
  assert.match(view('69000'),/dépasse le total/)
})
