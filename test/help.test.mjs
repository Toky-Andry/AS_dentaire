import test from 'node:test'
import assert from 'node:assert/strict'
import {help} from '../src/help.ts'

test('Guide local : accents, faute de frappe, mots malagasy et sujet prioritaire',()=>{
  for(const [question,page] of [
    ['Comment créer une factrue pour un patient ?', 'billing'],
    ['Ahoana ny maka fotoana ?', 'agenda'],
    ['Ajouter un marary', 'patients'],
    ['Nouvelle dépense','finance'],
    ['Sauvegarder', 'backups']
  ])assert.equal(help(question,'dentist').page,page)
  assert.match(help('solo-nify','demo').answer,/arcade/)
  assert.match(help('thème sombre','staff').answer,/lune/)
})

test('Le guide respecte les rubriques disponibles et les questions inconnues',()=>{
  for(const question of ['prothèse','ordonnance','sauvegarde','stock','personnel','finances','paramètres']){
    assert.equal(help(question,'staff').page,undefined)
  }
  assert.equal(help('facture','staff').page,'billing')
  assert.equal(help('sauvegarde','demo').page,undefined)
  assert.equal(help('personnel','demo').page,undefined)
  assert.equal(help('météo','demo').page,undefined)
})
