import {backup,DatabaseSync} from 'node:sqlite'
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto'
import {mkdir,readFile,writeFile,readdir,rename,unlink} from 'node:fs/promises'
import {join} from 'node:path'

const pattern=/^snapshot-\d{13}-[0-9a-f-]{36}\.asd$/
const marker=Buffer.from('ASD1')

export function createBackups(db,root){
  const folder=join(root,'backups')
  const keyPath=join(root,'backup.key')
  let active=null,lastRevision=null,lastError=false
  const revision=()=>db.prepare('SELECT total_changes() AS n').get().n
  async function list(){
    await mkdir(folder,{recursive:true})
    const names=(await readdir(folder)).filter(name=>pattern.test(name)).sort().reverse()
    return {names,lastError}
  }
  async function getKey(create){
    try{return await readFile(keyPath)}
    catch(e){
      if(e.code!=='ENOENT'||!create||(await list()).names.length)throw e
      const key=randomBytes(32)
      await writeFile(keyPath,key,{flag:'wx',mode:0o600})
      return key
    }
  }
  async function snapshot(){
    const before=revision()
    const key=await getKey(true)
    await mkdir(folder,{recursive:true})
    const name='snapshot-'+Date.now()+'-'+randomUUID()+'.asd'
    const destination=join(folder,name)
    const temp=destination+'.sqlite'
    try{
      await backup(db,temp)
      const bytes=await readFile(temp)
      const iv=randomBytes(12)
      const cipher=createCipheriv('aes-256-gcm',key,iv)
      cipher.setAAD(marker)
      const content=Buffer.concat([marker,iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()])
      await writeFile(destination+'.part',content,{flag:'wx',mode:0o600})
      await rename(destination+'.part',destination)
      lastRevision=before
      lastError=false
      return name
    }finally{
      await unlink(temp).catch(()=>{})
      await unlink(destination+'.part').catch(()=>{})
    }
  }
  function save(){
    if(!active)active=snapshot().catch(e=>{lastError=true;throw e}).finally(()=>{active=null})
    return active
  }
  async function automatic(){
    if(!db.prepare('SELECT 1 FROM accounts LIMIT 1').get()||lastRevision===revision())return
    await save()
  }
  async function restore(name){
    if(typeof name!=='string'||!pattern.test(name))throw Error('Archive inconnue')
    const bytes=await readFile(join(folder,name))
    if(bytes.length<32||!bytes.subarray(0,4).equals(marker))throw Error('Format invalide')
    const decoder=createDecipheriv('aes-256-gcm',await getKey(false),bytes.subarray(4,16))
    decoder.setAAD(marker)
    decoder.setAuthTag(bytes.subarray(-16))
    const content=Buffer.concat([decoder.update(bytes.subarray(16,-16)),decoder.final()])
    const directory=join(root,'restored')
    await mkdir(directory,{recursive:true})
    const copy='copie-'+randomUUID()+'.sqlite'
    const path=join(directory,copy)
    await writeFile(path,content,{flag:'wx',mode:0o600})
    try{
      const check=new DatabaseSync(path,{readOnly:true})
      try{
        if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||check.prepare('PRAGMA foreign_key_check').get())throw Error('Copie invalide')
        check.prepare('SELECT id FROM patients LIMIT 1').get()
        check.prepare('SELECT id FROM accounts LIMIT 1').get()
      }finally{check.close()}
      return {copy}
    }catch(e){await unlink(path).catch(()=>{});throw e}
  }
  return {list,save,automatic,restore,pending:()=>active}
}
