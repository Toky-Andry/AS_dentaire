import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {openStore} from '../backend/store.mjs'

test('Rendu du tableau de bord vide puis des étapes d’accueil',async t=>{
  await build({entryPoints:['src/Dashboard.tsx'],outfile:'dist/test-dashboard.mjs',bundle:true,platform:'node',format:'esm',packages:'external'})
  const {Dashboard}=await import('../dist/test-dashboard.mjs')
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const day='2026-12-21'
  const view=()=>renderToStaticMarkup(createElement(Dashboard,{state:db.state(day)}))
  assert.match(view(),/Créer un dossier/)
  const patient=db.savePatient({name:'Patient Démo',phone:''})
  const id=db.book({patient,day,start:600,duration:45,reason:'Exemple'})
  assert.match(view(),/Arrivée/)
  db.status({id,status:'En attente'})
  assert.match(view(),/Commencer/)
  db.status({id,status:'En consultation'})
  assert.match(view(),/Terminer/)
  db.status({id,status:'Terminé'})
  assert.match(view(),/Journée terminée/)
})
