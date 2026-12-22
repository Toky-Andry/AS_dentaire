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
  const m=filterOptions(medications,'M')
  const starts=m.filter(s=>s.toLowerCase().startsWith('m'))
  assert.ok(starts.length>=2)
  assert.deepEqual(m.slice(0,starts.length),starts)
  assert.ok(m.includes('Amoxicilline'))
  assert.deepEqual(filterOptions(medications,'métro'),['Métronidazole','Spiramycine + métronidazole'])
  const html=renderToStaticMarkup(createElement(PrescriptionLineFields,{
    line:{drug:'Paracétamol',presentation:'Comprimé',dosage:'',duration:''},change:()=>{}
  }))
  assert.equal(html.match(/role="combobox"/g)?.length,4)
  for(const label of ['Médicament','Présentation','Posologie','Durée']) assert.match(html,new RegExp(label))
  assert.match(html,/value="Paracétamol"/)
  assert.match(html,/role="listbox"/)
  assert.match(html,/Paracétamol \+ codéine/)
})

test('Ordonnance : présentation enregistrée et suppression réservée au patient',t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const patient=db.savePatient({name:'Patient Démo',phone:''})
  const other=db.savePatient({name:'Autre Patient',phone:'000 000 001'})
  const list=db.prescription({patient,lines:[{drug:'Amoxicilline',presentation:'Gélule',dosage:'1 gélule 2 fois par jour',duration:'7 jours'}]},'Dentiste')
  assert.equal(list.length,1)
  assert.deepEqual(list[0].lines,[{drug:'Amoxicilline',presentation:'Gélule',dosage:'1 gélule 2 fois par jour',duration:'7 jours'}])
  const id=list[0].id
  assert.throws(()=>db.prescriptionDelete({id,patient:other}),/introuvable/)
  assert.equal(db.prescriptions(patient).length,1)
  assert.deepEqual(db.prescriptionDelete({id,patient}),[])
  assert.equal(db.prescriptions(patient).length,0)
  assert.throws(()=>db.prescriptionDelete({id,patient}),/introuvable/)
})

test('Consultation : plans de traitement et soins proposés en liste',async()=>{
  await build({entryPoints:['src/ConsultationFields.tsx'],outfile:'dist/test-consultation.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {treatmentPlans,careOptions}=await import('../dist/test-consultation.mjs')
  assert.ok(treatmentPlans.length>=10)
  assert.ok(careOptions.includes('Composite'))
  assert.ok(treatmentPlans.includes('Détartrage et polissage'))
})
