import {useEffect,useState} from 'react'
import {DatabaseBackup,RefreshCw} from 'lucide-react'
import {api} from './Access'

const date=(name:string)=>new Date(Number(name.slice(9,22))).toLocaleString('fr-FR',{timeZone:'Indian/Antananarivo'})
export function Backups(){
  const [data,setData]=useState<{names:string[],lastError:boolean}>()
  const [busy,setBusy]=useState(true)
  const [message,status]=useState('')
  async function perform(action:'list'|'save'|'restore',name=''){
    if(action==='restore'&&!window.confirm('Créer une copie SQLite non chiffrée du '+date(name)+' dans data/restored ? La base active restera intacte.'))return
    setBusy(true)
    status('')
    try{
      if(action==='restore'){
        const {copy}=await api('backups/restore',{name})
        status('Copie vérifiée et enregistrée dans data/restored/'+copy)
      }else{
        setData(await api('backups',action==='save'?{}:undefined))
        if(action==='save')status('Sauvegarde créée.')
      }
    }catch(e){status(e instanceof Error?e.message:'Opération impossible.')}
    finally{setBusy(false)}
  }
  useEffect(()=>{void perform('list')},[])
  return <article>
    <div className="line">
      <h2>Archives locales</h2>
      <button disabled={busy} aria-label="Actualiser" onClick={()=>void perform('list')}><RefreshCw/></button>
      <button className="primary" disabled={busy} onClick={()=>void perform('save')}><DatabaseBackup/>Sauvegarder maintenant</button>
    </div>
    <p>Une archive est créée au démarrage, puis toutes les deux heures si les données ont changé.</p>
    <p>Copiez les archives de <code>data/backups</code> sur un autre support et conservez séparément une copie de <code>data/backup.key</code>. Cette clé est indispensable pour les restaurer.</p>
    {data?.lastError&&<p role="alert">La dernière sauvegarde a échoué. Vérifiez la clé et l’espace disponible.</p>}
    <p role="status">{busy?'Opération en cours…':message}</p>
    {!data?.names.length&&data&&<p>Aucune archive disponible.</p>}
    {data?.names.map(name=><div className="row" key={name}>
      <strong className="grow">{date(name)}</strong>
      <button className="outline" disabled={busy} onClick={()=>void perform('restore',name)}>Restaurer une copie</button>
    </div>)}
  </article>
}
