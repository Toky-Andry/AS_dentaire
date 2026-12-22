import {encryptedCopy} from './protected.mjs'
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto'
import {mkdir,readFile,writeFile,readdir,rename,unlink} from 'node:fs/promises'
import {join} from 'node:path'

const pattern=/^snapshot-\d{13}-[0-9a-f-]{36}\.asd$/
const marker=Buffer.from('ASD1')

export function createBackups(db,root,keys){
  const folder=join(root,'backups')
  let active=null,lastRevision=null,lastError=false
  const revision=()=>db.prepare('SELECT total_changes() AS n').get().n
  async function list(){
    await mkdir(folder,{recursive:true})
    const names=(await readdir(folder)).filter(name=>pattern.test(name)).sort().reverse()
    return {names,lastError}
  }
  async function snapshot(){
    const before=revision()
    const key=keys.archive
    await mkdir(folder,{recursive:true})
    const name='snapshot-'+Date.now()+'-'+randomUUID()+'.asd'
    const destination=join(folder,name)
    try{
      const bytes=db.serialize()
      const iv=randomBytes(12)
      const cipher=createCipheriv('aes-256-gcm',key,iv)
      cipher.setAAD(marker)
      const content=Buffer.concat([marker,iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()])
      await writeFile(destination+'.part',content,{flag:'wx',mode:0o600,flush:true})
      await rename(destination+'.part',destination)
      lastRevision=before
      lastError=false
      return name
    }finally{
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
    const directory=join(root,'restored')
    await mkdir(directory,{recursive:true})
    const copy='copie-'+randomUUID()+'.sqlite'
    await recoverArchive(join(folder,name),join(directory,copy),keys)
    return {copy}
  }
  return {list,save,automatic,restore,pending:()=>active}
}

export async function recoverArchive(archive,path,keys){
  const bytes=await readFile(archive)
  if(bytes.length<32||!bytes.subarray(0,4).equals(marker))throw Error('Format invalide')
  const decoder=createDecipheriv('aes-256-gcm',keys.archive,bytes.subarray(4,16))
  decoder.setAAD(marker)
  decoder.setAuthTag(bytes.subarray(-16))
  const content=Buffer.concat([decoder.update(bytes.subarray(16,-16)),decoder.final()])
  encryptedCopy(content,path,keys.database)
}
