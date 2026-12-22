import Database from 'better-sqlite3-multiple-ciphers'
import {randomBytes,randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {existsSync,readFileSync,readdirSync,writeFileSync,unlinkSync,renameSync} from 'node:fs'
import {join} from 'node:path'

// Only the pipe carries secret bytes. Never put them in command arguments or logs.
function dpapi(bytes,action){
  if(process.platform!=='win32')throw Error('Le stockage protégé nécessite Windows.')
  const script=`$ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.Security
    $raw=[Convert]::FromBase64String([Console]::In.ReadToEnd())
    $result=[Security.Cryptography.ProtectedData]::${action}($raw,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    [Console]::Write([Convert]::ToBase64String($result))`
  const exe=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const result=spawnSync(exe,['-NoProfile','-NonInteractive','-Command',script],{
    windowsHide:true,input:bytes.toString('base64'),timeout:15000
  })
  if(result.status!==0||!result.stdout.length)throw Error('Clé Windows inaccessible. Utilisez le compte Windows d’origine ou une archive de récupération.')
  return Buffer.from(result.stdout.toString(),'base64')
}

export function keysFor(root,create=false,recoveryKey){
  const path=join(root,'cabinet.dpapi')
  if(!existsSync(path)){
    if(!create)throw Error('Clé Windows absente. Aucune nouvelle clé créée.')
    const old=join(root,'backup.key')
    const archives=join(root,'backups')
    if(!recoveryKey&&!existsSync(old)&&existsSync(archives)&&readdirSync(archives).some(n=>n.endsWith('.asd'))){
      throw Error('Archives présentes sans clé. Récupérez la clé existante avant de continuer.')
    }
    const archive=recoveryKey??(existsSync(old)?readFileSync(old):randomBytes(32))
    if(archive.length!==32)throw Error('Clé de sauvegarde invalide.')
    const raw=Buffer.concat([randomBytes(32),archive])
    const wrapped=dpapi(raw,'Protect')
    if(!dpapi(wrapped,'Unprotect').equals(raw))throw Error('Échec de vérification de la clé Windows.')
    writeFileSync(path,wrapped,{flag:'wx',flush:true})
    return {database:raw.subarray(0,32),archive:raw.subarray(32)}
  }
  const keys=dpapi(readFileSync(path),'Unprotect')
  if(keys.length!==64)throw Error('Clé Windows invalide.')
  return {database:keys.subarray(0,32),archive:keys.subarray(32)}
}

export function connect(file,key,readonly=false){
  const db=new Database(file,{readonly,fileMustExist:readonly})
  try{
    db.pragma("cipher='chacha20'")
    db.key(key)
    db.pragma('temp_store=MEMORY')
    db.pragma('trusted_schema=OFF')
    db.prepare('SELECT count(*) FROM sqlite_schema').get()
    return db
  }catch{
    db.close()
    throw Error('Base illisible avec cette clé. Si elle est en clair, lancez npm run migrate après arrêt du logiciel.')
  }
}

function verify(db){
  if(db.pragma('integrity_check',{simple:true})!=='ok'||db.pragma('foreign_key_check').length)throw Error('Intégrité SQLite invalide.')
  db.prepare('SELECT id FROM patients LIMIT 1').get()
  db.prepare('SELECT id FROM accounts LIMIT 1').get()
}

// Rebuild the application schema in an attached encrypted file, never a plaintext file.
export function encryptedCopy(bytes,path,key){
  if(existsSync(path))throw Error('Destination déjà utilisée.')
  const temp=path+'.'+randomUUID()+'.sqlite'
  const source=new Database(bytes)
  try{
    source.pragma('temp_store=MEMORY')
    source.pragma('trusted_schema=OFF')
    verify(source)
    const schema=source.prepare("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type DESC").all()
    source.prepare('ATTACH DATABASE ? AS secure KEY ?').run(temp,key)
    source.transaction(()=>{
      source.pragma('defer_foreign_keys=ON')
      for(const {type,name,sql} of schema){
        if(!['table','index'].includes(type)||!/^\w+$/.test(name))throw Error('Schéma non pris en charge.')
        const prefix='CREATE '+type.toUpperCase()+' '
        if(!sql.startsWith(prefix))throw Error('Schéma inattendu.')
        source.prepare(prefix+'secure.'+sql.slice(prefix.length)).run()
        if(type==='table')source.exec(`INSERT INTO secure."${name}" SELECT * FROM main."${name}"`)
      }
      source.pragma('secure.user_version='+source.pragma('main.user_version',{simple:true}))
    })()
    source.exec('DETACH secure')
    const check=connect(temp,key,true)
    try{
      verify(check)
      for(const {type,name} of schema)if(type==='table'){
        const count=`SELECT count(*) AS n FROM "${name}"`
        if(check.prepare(count).get().n!==source.prepare(count).get().n)throw Error('Copie incomplète.')
      }
    }finally{check.close()}
    renameSync(temp,path)
  }finally{
    source.close()
    if(existsSync(temp))unlinkSync(temp)
  }
}
