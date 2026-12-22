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
  const restored=openStore(join(dir,'restored',copy),dir)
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
  unlinkSync(join(dir,'cabinet.dpapi'))
  assert.throws(()=>openStore(join(dir,'test.sqlite'),dir),/absente/)
})
import {migrate,recover,exportKey} from '../backend/recovery.mjs'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'

test('Migration, ouverture protégée et récupération portable sans la clé Windows initiale',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'asd-migrate-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const file=join(dir,'prototype.sqlite')
  const db=openStore(file)
  const account=await db.accounts.create({login:'doctor',password:'exemple fictif de test'},true)
  const patient=db.savePatient({name:'Patient Essai',phone:''})
  db.invoice({patient,currency:'MGA',lines:[{label:'Acte',amount:1000}],initialPayment:{amount:300,method:'MVola'}},'Test')
  db.close()
  const old=randomBytes(32)
  writeFileSync(join(dir,'backup.key'),old)
  const name=await migrate(dir)
  assert.equal(readFileSync(file).includes('Patient Essai'),false)
  const plain=new DatabaseSync(file,{readOnly:true})
  try{assert.throws(()=>plain.prepare('SELECT * FROM patients').all())}finally{plain.close()}
  const exported=join(dir,'export.key')
  exportKey(dir,exported)
  assert.deepEqual(readFileSync(exported),old)
  assert.throws(()=>exportKey(dir,exported))
  const secure=openStore(file,dir)
  let snapshot
  try{
    assert.equal(secure.invoices()[0].balance,700)
    assert.equal((await secure.accounts.verify({login:'doctor',password:'exemple fictif de test'})).id,account.id)
    secure.savePatient({name:'Deuxième patient',phone:''})
    secure.consult({patient,previous:0,allergies:'',history:'',notes:'Test',plan:'',teeth:[{tooth:36,state:'Carie',care:'Soin'}]},'Test')
    const [act]=secure.acts(patient)
    secure.invoice({patient,currency:'MGA',lines:[{...act,amount:2000}]},'Test')
    snapshot=await secure.backups.save()
  }finally{secure.close()}
  const archive=join(dir,'backups',snapshot)
  const dest=join(dir,'recovered')
  await assert.rejects(recover(archive,exported,dir))
  const wrong=join(dir,'wrong.key')
  writeFileSync(wrong,randomBytes(32))
  await assert.rejects(recover(archive,wrong,join(dir,'failed')))
  await recover(archive,exported,dest)
  const restored=openStore(join(dest,'prototype.sqlite'),dest)
  try{
    assert.equal(restored.state('2026-12-22').patients.length,2)
    assert.equal(restored.invoices()[1].balance,700)
    assert.equal(restored.invoices()[0].lines[0].consultation,1)
    assert.deepEqual(restored.acts(patient),[])
  }finally{restored.close()}
  assert.ok(name.endsWith('.asd'))
})
