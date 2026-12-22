import test from 'node:test'
import assert from 'node:assert/strict'
import {formatPhone,matchesPhone,validPhone} from '../src/phone.ts'
import {openStore,InputError} from '../backend/store.mjs'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

test('Téléphone malgache en saisie progressive, collage et recherche',()=>{
  for(const prefix of ['32','33','34','38','20']){
    const expected='+261 '+prefix+' 12 345 67'
    for(const start of ['0','','+261','00261','261']){
      const raw=start+prefix+'1234567'
      let typed=''
      for(const char of raw)typed=formatPhone(typed+char,true)
      assert.equal(typed,expected)
      assert.equal(formatPhone(raw),expected)
      assert.ok(matchesPhone(expected,raw))
      assert.ok(matchesPhone(raw,expected))
      assert.ok(validPhone(raw))
    }
  }
  assert.equal(formatPhone('032-12-345-67'),'+261 32 12 345 67')
  assert.equal(formatPhone('0321',true),'+261 32 1')
  assert.equal(formatPhone('+33 6 12 34 56 78'),'+33 6 12 34 56 78')
  assert.ok(validPhone(''))
  for(const value of ['032','+261','03212345678','+261 32 12 345 6','032ABC1234567'])assert.equal(validPhone(value),false)
})

test('Adresse et téléphone sur un ancien dossier, conservation et doublons',t=>{
  const root=mkdtempSync(join(tmpdir(),'enify-contact-'))
  const file=join(root,'legacy.sqlite')
  const old=new DatabaseSync(file)
  old.exec("CREATE TABLE patients(id INTEGER PRIMARY KEY,name TEXT,phone TEXT); INSERT INTO patients VALUES(1,'Exemple','0321234567')")
  old.close()
  let db=openStore(file)
  t.after(()=>{db.close();rmSync(root,{recursive:true})})
  const patient=()=>db.state('2026-12-22').patients[0]
  assert.equal(patient().address,'')
  assert.throws(()=>db.savePatient({name:'Exemple',phone:'+261 32 12 345 67'}),/déjà/)
  assert.throws(()=>db.savePatient({...patient(),address:'x'.repeat(301)}),InputError)
  assert.throws(()=>db.savePatient({...patient(),phone:'0341234'}),InputError)
  db.savePatient({...patient(),address:'  Lot 12, Ville exemple  '})
  db.close()
  db=openStore(file)
  assert.equal(patient().address,'Lot 12, Ville exemple')
  assert.equal(patient().phone,'+261 32 12 345 67')
  db.savePatient({...patient(),address:'',phone:''})
  assert.equal(patient().address,'')
  assert.equal(patient().phone,'')
})
