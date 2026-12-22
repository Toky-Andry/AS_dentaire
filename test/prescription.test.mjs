import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {openStore} from '../backend/store.mjs'

test('Ordonnance : médicaments triés, saisie filtrée et champs à choix',async t=>{
  await build({entryPoints:['src/PrescriptionFields.tsx'],outfile:'dist/test-prescription.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  await build({entryPoints:['src/ProductFields.tsx'],outfile:'dist/test-product-fields.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {medications,presentations,dosages,durations,PrescriptionLineFields}=await import('../dist/test-prescription.mjs')
  const {filterOptions}=await import('../dist/test-product-fields.mjs')
  assert.deepEqual(medications,[...medications].sort((a,b)=>a.localeCompare(b,'fr')))
  assert.ok(medications.includes('Paracétamol'))
  assert.ok(medications.length>=35)
  assert.ok(presentations.includes('Sirop 100 ml'))
  assert.ok(presentations.includes('Bain de bouche 200 ml'))
  assert.ok(dosages.includes('Toutes les 12 h'))
  assert.ok(dosages.includes('10 ml 3 fois par jour'))
  assert.ok(dosages.some(d=>d.includes('8 h')))
  assert.ok(durations.includes('7 jours'))
  const m=filterOptions(medications,'M',true)
  const starts=m.filter(s=>s.toLowerCase().startsWith('m'))
  assert.ok(starts.length>=2)
  assert.deepEqual(m.slice(0,starts.length),starts)
  assert.deepEqual(m,starts)
  assert.deepEqual(filterOptions(medications,' m ',true),m)
  assert.deepEqual(filterOptions(medications,'metro',true),['Métronidazole'])
  assert.deepEqual(filterOptions(medications,'zzz',true),[])
  assert.deepEqual(filterOptions(medications,'',true),medications)
  assert.ok(filterOptions(medications,'M').includes('Amoxicilline'))
  assert.deepEqual(filterOptions(medications,'métro'),['Métronidazole','Spiramycine + métronidazole'])
  const html=renderToStaticMarkup(createElement(PrescriptionLineFields,{
    line:{drug:'Paracétamol',presentation:'Comprimé',dosage:'',duration:''},change:()=>{}
  }))
  assert.equal(html.match(/role="combobox"/g)?.length,4)
  for(const label of ['Médicament','Présentation','Posologie','Durée']) assert.match(html,new RegExp(label))
  assert.match(html,/value="Paracétamol"/)
  assert.match(html,/role="listbox"/)
  assert.doesNotMatch(html,/role="option"/)
})

test('Annulation sur base existante, conservation des lignes et réimpression après réouverture',async t=>{
  const root=mkdtempSync(join(tmpdir(),'asd-rx-'))
  const path=join(root,'old.sqlite')
  let db=openStore(path)
  t.after(()=>{db.close();rmSync(root,{recursive:true})})
  const patient=db.savePatient({name:'Patient Démo',phone:''})
  const other=db.savePatient({name:'Autre Patient',phone:'033 00 000 01'})
  const list=db.prescription({patient,lines:[{drug:'Amoxicilline',presentation:'Gélule',dosage:'1 gélule 2 fois par jour',duration:'7 jours'}]},'Dentiste')
  assert.equal(list.length,1)
  assert.deepEqual(list[0].lines,[{drug:'Amoxicilline',presentation:'Gélule',dosage:'1 gélule 2 fois par jour',duration:'7 jours'}])
  const id=list[0].id
  db.close()
  const legacy=new DatabaseSync(path)
  legacy.exec('DROP TABLE prescription_cancellations')
  legacy.close()
  db=openStore(path)
  const cancel=(reason,owner=patient)=>db.cancelPrescription({id,patient:owner,reason},'Dr Exemple')
  assert.throws(()=>cancel('Erreur',other),/introuvable/)
  for(const reason of [undefined,'   ','x'.repeat(301)])assert.throws(()=>cancel(reason),/motif/)
  assert.deepEqual(db.prescriptions(patient),list)
  const [result]=cancel('  Doublon  ')
  assert.equal(result.cancelReason,'Doublon')
  assert.equal(result.cancelledBy,'Dr Exemple')
  assert.ok(Number.isFinite(Date.parse(result.cancelledAt)))
  assert.deepEqual(result,{...list[0],cancelledBy:'Dr Exemple',cancelReason:'Doublon',cancelledAt:result.cancelledAt})
  assert.throws(()=>cancel('Autre motif'),/déjà annulée/)
  db.close()
  db=openStore(path)
  assert.deepEqual(db.prescriptions(patient),[result])
  assert.deepEqual(db.prescriptions(other),[])
  await build({entryPoints:['src/RecordDialog.tsx'],outfile:'dist/test-rx-sheet.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {PrescriptionSheet}=await import('../dist/test-rx-sheet.mjs')
  const sheet=printRx=>renderToStaticMarkup(createElement(PrescriptionSheet,{printRx,patient:{id:patient,name:'Test'}}))
  assert.doesNotMatch(sheet(list[0]),/annulée/)
  assert.match(sheet(list[0]),/doc-sign/)
  const copy=sheet(result)
  for(const value of ['Ordonnance annulée','Ne pas délivrer','Dr Exemple','Doublon','ANNULÉE','Amoxicilline'])assert.ok(copy.includes(value))
  assert.doesNotMatch(copy,/doc-sign/)
})

test('Consultation : plans de traitement et soins proposés en liste',async()=>{
  await build({entryPoints:['src/ConsultationFields.tsx'],outfile:'dist/test-consultation.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {treatmentPlans,careOptions}=await import('../dist/test-consultation.mjs')
  assert.ok(treatmentPlans.length>=10)
  assert.ok(careOptions.includes('Composite'))
  assert.ok(treatmentPlans.includes('Détartrage et polissage'))
})
