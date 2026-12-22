import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openStore} from '../backend/store.mjs'

test('Archives locales, restauration isolée, refus des fichiers altérés et clé absente',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'asd-backup-'))
  const db=openStore(join(dir,'test.sqlite'),dir)
  t.after(()=>{db.close();rmSync(dir,{recursive:true})})
  const b=db.backups
  await b.automatic()
  assert.deepEqual((await b.list()).names,[])
  await db.accounts.create({login:'Admin',password:'exemple fictif de test'},true)
  const add=name=>db.stock.save({kind:'product',name,unit:'plateaux',threshold:1},'Admin')
  add('Test A')
  await b.automatic()
  await b.automatic()
  const {names}=await b.list()
  assert.equal(names.length,1)
  add('Test B')
  await b.automatic()
  assert.equal((await b.list()).names.length,2)
  const {copy}=await b.restore(names[0])
  const restored=openStore(join(dir,'restored',copy))
  try{assert.deepEqual(restored.stock.snapshot().products.map(p=>p.name),['Test A'])}
  finally{restored.close()}
  assert.equal(db.stock.snapshot().products.length,2)
  await assert.rejects(b.restore('../'+names[0]))
  const path=join(dir,'backups',names[0])
  const bytes=readFileSync(path)
  assert.equal(bytes.includes('SQLite format 3'),false)
  bytes[20]^=1
  writeFileSync(path,bytes)
  await assert.rejects(b.restore(names[0]))
  unlinkSync(join(dir,'backup.key'))
  await assert.rejects(b.save())
  assert.equal((await b.list()).lastError,true)
})
