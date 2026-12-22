import {reservePort} from './port.mjs'
import Database from 'better-sqlite3-multiple-ciphers'
import {existsSync,readFileSync,writeFileSync,mkdirSync,renameSync,statSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {keysFor} from './protected.mjs'
import {createBackups,recoverArchive} from './backups.mjs'

export async function migrate(root){
  const file=join(root,'prototype.sqlite')
  if(!existsSync(file)||!statSync(file).size)throw Error('Base source absente ou vide.')
  if(['-wal','-shm','-journal'].some(s=>existsSync(file+s)))throw Error('Arrêtez le serveur et vérifiez les journaux SQLite.')
  const source=new Database(file,{fileMustExist:true})
  const temp=join(root,'migration-'+randomUUID()+'.sqlite')
  let name
  try{
    source.pragma('locking_mode=EXCLUSIVE')
    source.exec('BEGIN EXCLUSIVE; COMMIT')
    source.prepare('SELECT id FROM patients LIMIT 1').get()
    const keys=keysFor(root,true)
    name=await createBackups(source,root,keys).save()
    await recoverArchive(join(root,'backups',name),temp,keys)
  }finally{source.close()}
  renameSync(temp,file)
  return name
}

export function exportKey(root,path){
  const keys=keysFor(root)
  writeFileSync(path,keys.archive,{flag:'wx',mode:0o600,flush:true})
}

export async function recover(archive,keyFile,destination){
  if(existsSync(destination))throw Error('Choisissez un dossier de destination inexistant.')
  const key=readFileSync(keyFile)
  if(key.length!==32)throw Error('Clé de récupération invalide.')
  mkdirSync(destination)
  const keys=keysFor(destination,true,key)
  await recoverArchive(archive,join(destination,'prototype.sqlite'),keys)
}

if(import.meta.main){
  const [command,...args]=process.argv.slice(2)
  try{
    if(command==='migrate'&&!args.length){
      const guard=await reservePort(47821)
      guard.on('request',(_req,res)=>res.writeHead(503,{Connection:'close'}).end('Migration en cours'))
      let name
      try{name=await migrate('data')}finally{guard.close()}
      console.log('Migration vérifiée. Archive de secours dans data/backups/'+name)
      if(existsSync('data/backup.key'))console.warn('Conservez séparément la clé historique data/backup.key sur un support protégé.')
    }else if(command==='export'&&args.length===1){
      exportKey('data',resolve(args[0]))
      console.log('Clé exportée. Conservez-la hors du poste sur un support protégé.')
    }else if(command==='recover'&&args.length===3){
      await recover(...args)
      console.log('Base chiffrée vérifiée dans le nouveau dossier.')
    }else throw Error('Arguments invalides. Consultez la procédure de récupération dans README.md.')
  }catch(e){
    console.error('Opération interrompue.',e.message)
    process.exitCode=1
  }
}
