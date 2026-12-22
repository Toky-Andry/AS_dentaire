import {ListOrder,orderRows,type Order} from './ListOrder'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {createPortal} from 'react-dom'
import {Receipt,Plus,X,Printer,RefreshCw} from 'lucide-react'
import {api} from './Access'
import dental from '../dental.json'
import {ClinicHeader,doctorName,defaultClinic,type Clinic} from './Clinic'

type InvoiceLine={consultation?:number,label:string,tooth:number|null,amount:number}
type Payment={id:number,invoice:number,name:string,author:string,created:string,method:string,amount:number,balance:number}
type Invoice={id:number,patient:number,name:string,address?:string,author:string,created:string,status:string,currency:'EUR'|'MGA',lines:InvoiceLine[],total:number,paid:number,balance:number,payments:Payment[]}
const money=(amount:number,currency='MGA')=>currency==='EUR'
  ?(amount/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})
  :amount.toLocaleString('fr-FR')+' Ar'
const date=(value:string)=>new Date(value).toLocaleString('fr-FR')
const message=(e:unknown)=>e instanceof Error?e.message:'Erreur locale'
type Act={device:number,consultation:number,created:string,label:string,tooth:number|null}
type Draft={label:string,tooth:string,amount:string,consultation?:number}
const blank=():Draft=>({label:'',tooth:'',amount:''})
const teeth=[...dental.permanent.flat(),...dental.primary.flat()]

export function ReceiptContent({payment:p,total,currency='MGA',clinic=defaultClinic}:{payment:Payment,total:number,currency?:'EUR'|'MGA',clinic?:Clinic}){
  return <div className="voucher">
    <ClinicHeader clinic={clinic}/>
    <h2 id="receipt-title">Reçu de paiement nº {p.id}</h2>
    <small>Facture nº {p.invoice} · {date(p.created)}</small>
    <p>Patient · <strong>{p.name}</strong></p>
    <dl>
      <dt>Montant de la facture</dt><dd>{money(total,currency)}</dd>
      <dt>Versements précédents</dt><dd>{money(total-p.balance-p.amount,currency)}</dd>
      <dt>Versement reçu</dt><dd><strong>{money(p.amount,currency)}</strong></dd>
      <dt>Mode de paiement</dt><dd>{p.method}</dd>
      <dt>Solde après ce versement</dt><dd><strong className={p.balance>0?'due':undefined}>{money(p.balance,currency)}</strong></dd>
    </dl>
    {currency==='EUR'&&<small>Archive en euros · Lecture seule</small>}
    <div className="doc-footer">
      <small>Document de démonstration · Sans valeur comptable</small>
      <div className="doc-sign"><small>Le chirurgien-dentiste</small><strong>{doctorName(p.author)}</strong></div>
    </div>
  </div>
}

export function InvoiceContent({invoice:inv,clinic=defaultClinic}:{invoice:Invoice,clinic?:Clinic}){
  return <div className="voucher">
    <ClinicHeader clinic={clinic}/>
    <h2 id="invoice-title">Facture de {inv.name}</h2>
    <small>Facture nº {inv.id} · {date(inv.created)} · {inv.author}</small>
    {inv.address&&<p className="invoice-address">{inv.address}</p>}
    <ul className="invoice-lines">{inv.lines.map((l,i)=><li key={i}>{l.label}{l.tooth?' · Dent '+l.tooth:''} · {money(l.amount,inv.currency)}</li>)}</ul>
    <dl>
      <dt>Total de la facture</dt><dd>{money(inv.total,inv.currency)}</dd>
      <dt>Déjà reçu</dt><dd>{money(inv.paid,inv.currency)}</dd>
      <dt>Reste à payer</dt><dd><strong className={inv.balance>0?'due':undefined}>{money(inv.balance,inv.currency)}</strong></dd>
    </dl>
    {inv.payments.length>0&&<>
      <p>Versements</p>
      <ul className="invoice-lines">{inv.payments.map(p=><li key={p.id}>{date(p.created)} · {p.method} · {p.author} · {money(p.amount,inv.currency)}</li>)}</ul>
    </>}
    {inv.currency==='EUR'&&<small>Archive en euros · Lecture seule</small>}
    <div className="doc-footer">
      <small>Document de démonstration · Sans valeur comptable</small>
      <div className="doc-sign"><small>Le chirurgien-dentiste</small><strong>{doctorName(inv.author)}</strong></div>
    </div>
  </div>
}

type PaymentFieldsProps={due:number,amount:string,setAmount:(value:string)=>void,creating:boolean}

export function PaymentFields({due,amount,setAmount,creating}:PaymentFieldsProps){
  const paid=Number(amount)
  const valid=Number.isSafeInteger(paid)&&paid>=0&&paid<=due
  const remaining=due-paid
  return <div className="settlement">
    <div className="settlementInputs">
      <div>
        <label htmlFor="paid-now">Montant payé (Ar)</label>
        <div className="paidInput">
          <input id="paid-now" type="number" inputMode="numeric" min={creating?0:1} step="1" max={due}
            required={!creating} placeholder="0" value={amount} aria-describedby="balance-info"
            onChange={e=>setAmount(e.target.value)}/>
          <button type="button" disabled={due<=0||paid===due} onClick={()=>setAmount(String(due))}>Tout payer</button>
        </div>
      </div>
      <label>Mode de paiement
        <select key={paid>0?"payment":"none"} required={paid>0} disabled={paid<=0} name="method" defaultValue="">
          <option value="">{paid>0?'Choisir un mode':'Aucun versement'}</option>
          {['Espèces','MVola','Orange Money','Airtel Money','Virement'].map(m=><option key={m}>{m}</option>)}
        </select>
      </label>
    </div>
    <div id="balance-info" aria-live="polite">
      {!valid?<span className="paymentError">{paid>due?'Le montant payé dépasse le total à régler.':'Saisis un montant positif en Ariary entiers.'}</span>:
        <><small>{paid===0?(creating?'Laisse le montant vide pour payer plus tard.':'Saisis le montant reçu.'):remaining===0?'Paiement intégral':'Paiement partiel'}</small>
          <strong>Reste à payer <b className={remaining>0?'due':undefined}>{money(remaining)}</b></strong></>}
    </div>
  </div>
}

export function Billing({patients,clinic=defaultClinic,initialPending=false}:{initialPending?:boolean,patients:{id:number,name:string}[],clinic?:Clinic}){
  const [list,setList]=useState<Invoice[]>()
  const [error,fail]=useState('')
  const [busy,lock]=useState(false)
  const [mode,setMode]=useState<'create'|'pay'|'receipt'|'invoice'>()
  const [current,choose]=useState<Invoice>()
  const [receipt,preview]=useState<Payment>()
  const [amount,setAmount]=useState('')
  const [lines,setLines]=useState([blank()])
  const [patient,setPatient]=useState('')
  const [available,setAvailable]=useState<Act[]>([])
  const [actsNote,setActsNote]=useState('')
  const [actsFailed,setActsFailed]=useState(false)
  const [loadingActs,setLoadingActs]=useState(false)
  const [query,search]=useState('')
  const [order,setOrder]=useState<Order>('recent')
  const [pending,filter]=useState(initialPending)
  const dialog=useRef<HTMLDialogElement>(null)
  const actsRequest=useRef(0)
  const total=lines.reduce((sum,l)=>sum+Number(l.amount),0)
  const due=mode==='create'?total:current?.balance??0
  const invalid=due<=0||Number(amount)>due||Number(amount)<0||!Number.isSafeInteger(Number(amount))
  const visible=list&&orderRows(list.filter(i=>(!pending||i.currency==='MGA'&&i.balance>0)&&
    (i.name+' '+i.id).toLowerCase().includes(query.trim().toLowerCase())),order)
  async function refresh(){
    fail('')
    try{setList(await api('invoices'))}
    catch(e){fail(message(e))}
  }
  useEffect(()=>{void refresh()},[])
  useEffect(()=>{if(mode)dialog.current?.showModal()},[mode])
  function close(){
    if(!busy){setMode(undefined);fail('')}
  }
  function change(index:number,key:keyof ReturnType<typeof blank>,value:string){
    setLines(rows=>rows.map((row,i)=>index===i?{...row,[key]:value}:row))
  }
  async function choosePatient(value:string){
    const request=++actsRequest.current
    setPatient(value);fail('');setActsFailed(false);setAvailable([]);setActsNote('');setLines([blank()])
    if(!value){setLoadingActs(false);return}
    setLoadingActs(true)
    try{
      const acts:Act[]=await api('acts?patient='+value)
      if(request!==actsRequest.current) return
      setAvailable(acts)
      setActsNote(acts.length?'Sélectionne les soins réalisés. Vérifie les anciennes factures sans lien avant de les ajouter.':'Aucun acte disponible. Tu peux saisir un acte manuel.')
    }catch(e){
      if(request===actsRequest.current){setActsFailed(true);setActsNote(message(e))}
    }finally{
      if(request===actsRequest.current) setLoadingActs(false)
    }
  }
  function addAct(a:Act){
    const row={consultation:a.consultation,label:a.label,tooth:String(a.tooth??''),amount:''}
    setLines(rows=>rows.length===1&&!rows[0].label&&!rows[0].amount&&!rows[0].tooth?[row]:[...rows,row])
  }
  function openCreate(){
    actsRequest.current++
    fail('');setPatient('');setAvailable([]);setActsNote('');setLoadingActs(false);setAmount('');setLines([blank()]);setMode('create')
  }
  function showPayment(invoice:Invoice,payment?:Payment){
    fail('');choose(invoice);preview(payment);setAmount('')
    setMode(payment?'receipt':'pay')
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy||loadingActs||actsFailed)return
    const fields=new FormData(e.currentTarget)
    lock(true);fail('')
    try{
      if(mode==='pay'&&current){
        const payment:Payment=await api('payments',{id:current.id,amount:Number(amount),method:fields.get('method'),expectedBalance:current.balance})
        setList(rows=>rows?.map(i=>i.id!==current.id?i:{...i,paid:i.total-payment.balance,balance:payment.balance,
          payments:[payment,...i.payments],status:payment.balance?'Partielle':'Payée'}))
        showPayment(current,payment)
      }else if(mode==='create'){
        const [created]:Invoice[]=await api('invoices',{patient:Number(fields.get('patient')),currency:'MGA',
          initialPayment:Number(amount)>0?{amount:Number(amount),method:fields.get('method')}:undefined,
          lines:lines.map(l=>({consultation:l.consultation,label:l.label,tooth:l.tooth?Number(l.tooth):null,amount:Number(l.amount)}))})
        setList(rows=>[created,...(rows??[])])
        search('');filter(false);setOrder('recent')
        if(created.payments.length)showPayment(created,created.payments[0])
        else setMode(undefined)
      }
    }catch(e){fail(message(e))}
    finally{lock(false)}
  }
  return <>
    <article className="billing">
      <div className="line"><h2>Factures</h2>
        <button aria-label="Actualiser les factures" disabled={busy} onClick={()=>void refresh()}><RefreshCw/></button>
        <button className="primary" disabled={!patients.length||!list} onClick={openCreate}><Plus/>Nouvelle facture</button>
      </div>
      <div className="billFilters"><input type="search" aria-label="Rechercher une facture" placeholder="Patient ou numéro de facture" value={query} onChange={e=>search(e.target.value)}/>
        <label><input type="checkbox" checked={pending} onChange={e=>filter(e.target.checked)}/>Soldes en Ariary à régler</label>
        <ListOrder label="Trier les factures" order={order} change={setOrder}/></div>
      {error&&!mode&&<p role="alert">{error}</p>}
      {!list&&!error&&<p>Chargement…</p>}
      {visible?.length===0&&<p>{patients.length?'Aucune facture pour cette sélection.':'Crée une fiche patient pour commencer.'}</p>}
      {visible?.map(inv=><section key={inv.id} className="invoice">
        <div className="line"><div className="grow"><strong>Facture de {inv.name}</strong>
          <small>Facture nº {inv.id} · {date(inv.created)} · {inv.author}</small></div>
          <span className={'chip '+(inv.balance===0?'paid':'')}>{inv.status}</span>
          <button className="outline" onClick={()=>{fail('');choose(inv);setMode('invoice')}}><Printer/>Imprimer</button>
          {inv.currency==='MGA'&&inv.balance>0&&<button className="outline" onClick={()=>showPayment(inv)}>Ajouter un versement</button>}
        </div>
        <ul className="invoice-lines">{inv.lines.map((l,i)=><li key={i}>{l.label} {l.tooth?'· Dent '+l.tooth:''} · {money(l.amount,inv.currency)}{l.consultation&&<small>Consultation nº {l.consultation}</small>}</li>)}</ul>
        <div className="balance"><span>Total {money(inv.total,inv.currency)}</span><span>Reçu {money(inv.paid,inv.currency)}</span><strong className={inv.balance>0?'due':undefined}>Reste {money(inv.balance,inv.currency)}</strong></div>
        {inv.currency==='EUR'&&<small>Archive en euros · Lecture seule</small>}
        {inv.payments.map(p=><div className="payment" key={p.id}>
          <small>{date(p.created)} · {p.method} · {p.author}</small><b>{money(p.amount,inv.currency)}</b>
          <button className="link" onClick={()=>showPayment(inv,p)}><Receipt/>Reçu nº {p.id}</button>
        </div>)}
      </section>)}
    </article>
    {mode&&createPortal(<dialog key={mode} ref={dialog} className={'record '+(mode==='create'||mode==='pay'?'billDialog':'print-sheet')}
      aria-labelledby={mode==='invoice'?'invoice-title':mode==='receipt'?'receipt-title':'bill-title'} onCancel={e=>{e.preventDefault();close()}}>
      {mode==='invoice'&&current?<><InvoiceContent invoice={current} clinic={clinic}/>
        <div className="actions no-print"><button onClick={close}>Fermer</button><button className="primary" onClick={()=>window.print()}><Printer/>Imprimer</button></div>
      </>:mode==='receipt'&&receipt&&current?<><ReceiptContent payment={receipt} total={current.total} currency={current.currency} clinic={clinic}/>
        <div className="actions no-print"><button onClick={close}>Fermer</button><button className="primary" onClick={()=>window.print()}><Printer/>Imprimer</button></div>
      </>:<>
        <div className="line"><Receipt/><h2 id="bill-title">{mode==='create'?'Nouvelle facture':'Enregistrer un versement'}</h2>
          <button aria-label="Fermer" disabled={busy} onClick={close}><X/></button></div>
        <form onSubmit={submit}>
          {mode==='create'?<>
            <label>Patient<select name="patient" required value={patient} onChange={e=>void choosePatient(e.target.value)}><option value="">Choisir un patient</option>
              {patients.map(p=><option key={p.id} value={p.id}>{p.name} · #{p.id}</option>)}</select></label>
            {loadingActs?<small className="actsNote">Chargement des actes du dossier…</small>:actsNote&&<small className="actsNote">{actsNote}</small>}
            {actsFailed&&<button type="button" className="outline" onClick={()=>void choosePatient(patient)}>Recharger les actes</button>}
            {available.length>0&&<div className="care-picker" aria-label="Actes du dossier">
              {available.map(a=>{
                const selected=lines.some(l=>l.consultation===a.consultation&&l.tooth===String(a.tooth??''))
                return <button type="button" key={a.consultation+'-'+a.tooth} disabled={busy||selected||lines.length>=30} onClick={()=>addAct(a)}>
                  <span><strong>{a.label}</strong>{a.tooth?' · Dent '+a.tooth:a.device?' · Réalisé':' · Plan à confirmer'}<small>Consultation nº {a.consultation} · {date(a.created)}</small></span>
                  <span>{selected?'Ajouté':'+ Ajouter'}</span>
                </button>
              })}
            </div>}
            {lines.map((l,i)=><div key={i} className="invoice-line">
              <label>{l.consultation?'Acte · consultation nº '+l.consultation:'Acte manuel'}<input readOnly={!!l.consultation} value={l.label} maxLength={100} required onChange={e=>change(i,'label',e.target.value)}/></label>
              <label>Dent<select disabled={!!l.consultation} value={l.tooth} onChange={e=>change(i,'tooth',e.target.value)}><option value="">Aucune</option>
                {teeth.map(n=><option key={n}>{n}</option>)}</select></label>
              <label>Montant (Ar)<input type="number" min="0" max="10000000" step="1" required value={l.amount} onChange={e=>change(i,'amount',e.target.value)}/></label>
              <button type="button" aria-label="Retirer cet acte" disabled={lines.length===1&&!l.consultation} onClick={()=>setLines(rows=>rows.length===1?[blank()]:rows.filter((_,j)=>j!==i))}><X/></button>
            </div>)}
            <div className="line"><button type="button" className="outline" disabled={loadingActs||lines.length>=30} onClick={()=>setLines(rows=>[...rows,blank()])}><Plus/>Ajouter un acte manuel</button>
              <strong className="total">Total de la facture <b>{money(total)}</b></strong></div>
          </>:current&&<p>{current.name} · Facture nº {current.id}<br/><strong>À régler {money(current.balance)}</strong></p>}
          <PaymentFields due={due} amount={amount} setAmount={setAmount} creating={mode==='create'}/>
          {Number(amount)>0&&<small>Vérifie le montant reçu avant de valider. Le versement sera définitif. Aucun transfert d’argent ne sera effectué.</small>}
          {error&&<p role="alert">{error}</p>}
          <div className="actions"><button type="button" disabled={busy} onClick={close}>Annuler</button>
            <button className="primary" disabled={busy||invalid||loadingActs||actsFailed}>{busy?'Enregistrement…':mode==='create'?'Enregistrer la facture':'Valider le versement'}</button></div>
        </form>
      </>}
    </dialog>,document.body)}
  </>
}
