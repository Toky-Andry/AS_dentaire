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

function setup(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const save=data=>db.stock.save(data,'Gestion')
  const {id:product}=save({kind:'product',name:'Compresses',unit:'sachets',threshold:3})
  const {id:supplier}=save({kind:'supplier',name:'Source A',contact:'Exemple'})
  const entry={kind:'receive',product,supplier,quantity:5,code:'L1'}
  return {save,entry,read:()=>db.stock.snapshot()}
}
test('Réception par lot, cumul, seuil, sorties et protection contre une saisie dépassée',t=>{
  const {save,entry,read}=setup(t)
  assert.equal(read().products[0].available,0)
  save(entry)
  save({...entry,code:'l1',quantity:2})
  const p=read().products[0]
  assert.equal(p.lots.length,1)
  assert.equal(p.available,7)
  assert.equal(p.lots[0].source,'Source A')
  const out={kind:'use',lot:p.lots[0].id,version:p.lots[0].version,quantity:4}
  assert.throws(()=>save({...out,quantity:8}),InputError)
  save(out)
  assert.throws(()=>save(out),/changé/)
  assert.equal(read().products[0].available,3)
  save({kind:'threshold',product:p.id,threshold:6})
  assert.equal(read().products[0].threshold,6)
  assert.equal(read().moves[0].delta,-4)
  assert.equal(read().moves[0].author,'Gestion')
})
test('Rejet des doublons, des lots contradictoires et des mouvements invalides',t=>{
  const {save,entry,read}=setup(t)
  save(entry)
  for(const bad of [{quantity:-1},{quantity:0},{quantity:0.2},{expiry:'2025-02-30'},{expiry:'2000-01-01'},
    {supplier:null},{supplier:99},{expiry:'2090-05-01'},{code:'  '},{product:77},{kind:'unknown'}])
    assert.throws(()=>save({...entry,...bad}),InputError)
  assert.throws(()=>save({kind:'supplier',name:' source a '}),InputError)
  assert.throws(()=>save({kind:'product',name:'COMPRESSES',unit:'paquets',threshold:1}),InputError)
  assert.equal(read().moves.length,1)
})
test('Péremption à trente jours, tri des lots et rendu des alertes',async t=>{
  const {save,entry,read}=setup(t)
  const day=Date.parse(read().day)
  const future=n=>new Date(day+n*86400000).toISOString().slice(0,10)
  save({...entry,expiry:future(31)})
  save({...entry,code:'L2',expiry:future(30)})
  const data=read()
  assert.deepEqual(data.products[0].lots.map(l=>[l.code,l.soon]),[['L2',true],['L1',false]])
  await build({entryPoints:['src/Stock.tsx'],outfile:'dist/test-stock.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {Inventory}=await import('../dist/test-stock.mjs')
  const view=admin=>renderToStaticMarkup(createElement(Inventory,{data,admin}))
  assert.match(view(true),/Échéance proche/)
  assert.match(view(true),/10 sachets/)
  assert.match(view(false),/Sortie/)
  assert.doesNotMatch(view(false),/Retrait|Entrée/)
})
test('Lot périmé après réouverture, exclu du disponible et retirable avec motif',t=>{
  const folder=mkdtempSync(join(tmpdir(),'asd-inventory-'))
  const file=join(folder,'db.sqlite')
  let db=openStore(file)
  t.after(()=>{db.close();rmSync(folder,{recursive:true})})
  const save=data=>db.stock.save(data,'Gestion')
  const {id:product}=save({kind:'product',name:'Exemple',unit:'boîtes',threshold:1})
  const {lot}=save({kind:'receive',product,quantity:3,code:'Lot A'})
  db.close()
  const raw=new DatabaseSync(file)
  raw.exec("UPDATE lots SET expiry='2000-01-01'")
  raw.close()
  db=openStore(file)
  const p=db.stock.snapshot().products[0]
  assert.equal(p.available,0)
  assert.equal(p.lots[0].expired,true)
  const out={lot,quantity:3,version:p.lots[0].version}
  assert.throws(()=>save({...out,kind:'use'}),InputError)
  assert.throws(()=>save({...out,kind:'discard'}),InputError)
  save({...out,kind:'discard',note:'Péremption'})
  assert.equal(db.stock.snapshot().products[0].lots.length,0)
  assert.equal(db.stock.snapshot().moves[0].note,'Péremption')
})

test('Nouvel article avec saisie libre, unités du cabinet et choix sans doublons',async t=>{
  const {save,read}=setup(t)
  save({kind:'product',name:'adhesif dentaire',unit:'plateaux',threshold:0})
  await build({entryPoints:['src/ProductFields.tsx'],outfile:'dist/test-fields.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {ProductFields,suggestions}=await import('../dist/test-fields.mjs')
  const {products}=read()
  const {names,units}=suggestions(products)
  assert.ok(!names.includes('Adhésif dentaire'))
  assert.ok(names.includes('Gants nitrile S'))
  assert.ok(units.includes('plateaux'))
  assert.equal(units.filter(u=>u==='sachets').length,1)
  const html=renderToStaticMarkup(createElement(ProductFields,{products}))
  assert.equal(html.match(/role="combobox"/g)?.length,2)
  assert.match(html,/name="name"/)
  assert.match(html,/name="unit"/)
})

test('Articles et fournisseurs du dernier ajouté au premier',t=>{
  const {save,read}=setup(t)
  save({kind:'product',name:'Zinc',unit:'tubes',threshold:1})
  save({kind:'supplier',name:'Source Z',contact:'Exemple'})
  const {products,suppliers}=read()
  assert.deepEqual(products.map(p=>p.name),['Zinc','Compresses'])
  assert.deepEqual(suppliers.map(p=>p.name),['Source Z','Source A'])
})
