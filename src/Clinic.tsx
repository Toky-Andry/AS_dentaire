import {PhoneInput} from './PhoneInput'
import {formatPhone} from './phone'
import {useEffect,useState,type FormEvent} from 'react'
import {api} from './Access'

export type Clinic={name:string,address:string,phone:string}
export const defaultClinic:Clinic={name:'Cabinet dentaire',address:'',phone:''}

export const doctorName=(author:string)=>{
  const clean=author.trim()
  return /^(dr|docteur)\b/i.test(clean)?clean:clean?'Dr '+clean:''
}

export function ClinicHeader({clinic=defaultClinic}:{clinic?:Clinic}){
  return <header className="clinic-header">
    <svg className="clinic-logo" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M20 8C8 1 3 12 8 21S11 35 14 35C18 35 16 23 20 23S22 35 26 35C29 35 27 30 32 21S32 1 20 8Z"/><path d="M15 6Q20 11 25 11"/></svg>
    <div>
      <strong>{clinic.name}</strong>
      {clinic.address&&<span>{clinic.address}</span>}
      {clinic.phone&&<span>{formatPhone(clinic.phone)}</span>}
    </div>
  </header>
}

const message=(e:unknown)=>e instanceof Error?e.message:'Erreur locale'

export function ClinicSettings({clinic,saved}:{clinic:Clinic,saved:(clinic:Clinic)=>void}){
  const [current,load]=useState(clinic)
  const [error,fail]=useState('')
  const [status,setStatus]=useState('')
  const [busy,lock]=useState(false)
  useEffect(()=>load(clinic),[clinic])
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy)return
    lock(true);fail('');setStatus('')
    try{
      const fields=Object.fromEntries(new FormData(e.currentTarget)) as Clinic
      const result:Clinic=await api('clinic',fields)
      load(result);saved(result);setStatus('Les paramètres sont enregistrés.')
    }catch(e){fail(message(e))}
    finally{lock(false)}
  }
  return <div className="layout">
    <article className="clinicSettings">
      <h2>Paramètres du cabinet</h2>
      <p>Ces informations apparaissent en en-tête des ordonnances, des factures et des reçus de paiement.</p>
      <form key={current.name+current.address+current.phone} onSubmit={submit}>
        <label>Nom du cabinet<input name="name" required minLength={2} maxLength={100} defaultValue={current.name}/></label>
        <label>Adresse (facultatif)<textarea name="address" rows={3} maxLength={300} defaultValue={current.address}/></label>
        <PhoneInput initial={current.phone}/>
        {error&&<p role="alert">{error}</p>}
        <div className="actions"><button className="primary" disabled={busy}>{busy?'Enregistrement…':'Enregistrer'}</button></div>
      </form>
      {status&&<p role="status">{status}</p>}
    </article>
    <article>
      <h2>Aperçu de l’en-tête</h2>
      <div className="voucher">
        <ClinicHeader clinic={current}/>
        <small>Les ordonnances, les factures et les reçus affichent cet en-tête.</small>
      </div>
    </article>
  </div>
}
