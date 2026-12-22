import {useEffect,useRef,useState,type FormEvent} from 'react'
import {createPortal} from 'react-dom'
import {Receipt,Plus,X,Printer,RefreshCw} from 'lucide-react'
import {api} from './Access'
import dental from '../dental.json'

type InvoiceLine={label:string,tooth:number|null,amount:number}
type Payment={id:number,invoice:number,name:string,author:string,created:string,method:string,amount:number,balance:number}
type Invoice={id:number,patient:number,name:string,author:string,created:string,status:string,currency:'EUR'|'MGA',lines:InvoiceLine[],total:number,paid:number,balance:number,payments:Payment[]}
const money=(amount:number,currency='MGA')=>currency==='EUR'
  ?(amount/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})
  :amount.toLocaleString('fr-FR')+' Ar'
const date=(value:string)=>new Date(value).toLocaleString('fr-FR')
const message=(e:unknown)=>e instanceof Error?e.message:'Erreur locale'
const blank=()=>({label:'',tooth:'',amount:''})
const teeth=[...dental.permanent.flat(),...dental.primary.flat()]

export function ReceiptContent({payment:p,total}:{payment:Payment,total:number}){
  return <div className="voucher">
    <strong>AS Dentaire</strong>
    <h2 id="receipt-title">Reçu de paiement nº {p.id}</h2>
    <small>Facture nº {p.invoice} · {date(p.created)}</small>
    <p>Patient · <strong>{p.name}</strong></p>
    <dl>
      <dt>Montant de la facture</dt><dd>{money(total)}</dd>
      <dt>Versements précédents</dt><dd>{money(total-p.balance-p.amount)}</dd>
      <dt>Versement reçu</dt><dd><strong>{money(p.amount)}</strong></dd>
      <dt>Mode de paiement</dt><dd>{p.method}</dd>
      <dt>Solde après ce versement</dt><dd><strong>{money(p.balance)}</strong></dd>
    </dl>
    <p>Enregistré par {p.author}</p>
    <small>Document de démonstration · Sans valeur comptable</small>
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
          <strong>Reste à payer <b>{money(remaining)}</b></strong></>}
    </div>
  </div>
}

export function Billing({patients}:{patients:{id:number,name:string}[]}){
  const [list,setList]=useState<Invoice[]>()
  const [error,fail]=useState('')
  const [busy,lock]=useState(false)
  const [mode,setMode]=useState<'create'|'pay'|'receipt'>()
  const [current,choose]=useState<Invoice>()
  const [receipt,preview]=useState<Payment>()
  const [amount,setAmount]=useState('')
  const [lines,setLines]=useState([blank()])
  const [query,search]=useState('')
  const [pending,filter]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const total=lines.reduce((sum,l)=>sum+Number(l.amount),0)
  const due=mode==='create'?total:current?.balance??0
  const invalid=due<=0||Number(amount)>due||Number(amount)<0||!Number.isSafeInteger(Number(amount))
  const visible=list?.filter(i=>(!pending||i.currency==='MGA'&&i.balance>0)&&
    (i.name+' '+i.id).toLowerCase().includes(query.trim().toLowerCase()))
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
  function showPayment(invoice:Invoice,payment?:Payment){
    fail('');choose(invoice);preview(payment);setAmount('')
    setMode(payment?'receipt':'pay')
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy)return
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
          lines:lines.map(l=>({label:l.label,tooth:l.tooth?Number(l.tooth):null,amount:Number(l.amount)}))})
        setList(rows=>[created,...(rows??[])])
        search('');filter(false)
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
        <button className="primary" disabled={!patients.length||!list} onClick={()=>{fail('');setAmount('');setLines([blank()]);setMode('create')}}><Plus/>Nouvelle facture</button>
      </div>
      <div className="billFilters"><input type="search" aria-label="Rechercher une facture" placeholder="Patient ou numéro de facture" value={query} onChange={e=>search(e.target.value)}/>
        <label><input type="checkbox" checked={pending} onChange={e=>filter(e.target.checked)}/>Soldes en Ariary à régler</label></div>
      {error&&!mode&&<p role="alert">{error}</p>}
      {!list&&!error&&<p>Chargement…</p>}
      {visible?.length===0&&<p>{patients.length?'Aucune facture pour cette sélection.':'Crée une fiche patient pour commencer.'}</p>}
      {visible?.map(inv=><section key={inv.id} className="invoice">
        <div className="line"><div className="grow"><strong>{inv.name}</strong>
          <small>Facture nº {inv.id} · {date(inv.created)} · {inv.author}</small></div>
          <span className={'chip '+(inv.balance===0?'paid':'')}>{inv.status}</span>
          {inv.currency==='MGA'&&inv.balance>0&&<button className="outline" onClick={()=>showPayment(inv)}>Ajouter un versement</button>}
        </div>
        <ul className="invoice-lines">{inv.lines.map((l,i)=><li key={i}>{l.label} {l.tooth?'· Dent '+l.tooth:''} · {money(l.amount,inv.currency)}</li>)}</ul>
        <div className="balance"><span>Total {money(inv.total,inv.currency)}</span><span>Reçu {money(inv.paid,inv.currency)}</span><strong>Reste {money(inv.balance,inv.currency)}</strong></div>
        {inv.currency==='EUR'&&<small>Archive en euros · Lecture seule</small>}
        {inv.payments.map(p=><div className="payment" key={p.id}>
          <small>{date(p.created)} · {p.method} · {p.author}</small><b>{money(p.amount)}</b>
          <button className="link" onClick={()=>showPayment(inv,p)}><Receipt/>Reçu nº {p.id}</button>
        </div>)}
      </section>)}
    </article>
    {mode&&createPortal(<dialog key={mode} ref={dialog} className={'record '+(mode==='receipt'?'print-sheet':'billDialog')}
      aria-labelledby={mode==='receipt'?'receipt-title':'bill-title'} onCancel={e=>{e.preventDefault();close()}}>
      {mode==='receipt'&&receipt&&current?<><ReceiptContent payment={receipt} total={current.total}/>
        <div className="actions no-print"><button onClick={close}>Fermer</button><button className="primary" onClick={()=>window.print()}><Printer/>Imprimer</button></div>
      </>:<>
        <div className="line"><Receipt/><h2 id="bill-title">{mode==='create'?'Nouvelle facture':'Enregistrer un versement'}</h2>
          <button aria-label="Fermer" disabled={busy} onClick={close}><X/></button></div>
        <form onSubmit={submit}>
          {mode==='create'?<>
            <label>Patient<select name="patient" required defaultValue=""><option value="">Choisir un patient</option>
              {patients.map(p=><option key={p.id} value={p.id}>{p.name} · #{p.id}</option>)}</select></label>
            {lines.map((l,i)=><div key={i} className="invoice-line">
              <label>Acte<input value={l.label} maxLength={100} required onChange={e=>change(i,'label',e.target.value)}/></label>
              <label>Dent<select value={l.tooth} onChange={e=>change(i,'tooth',e.target.value)}><option value="">Aucune</option>
                {teeth.map(n=><option key={n}>{n}</option>)}</select></label>
              <label>Montant (Ar)<input type="number" min="0" max="10000000" step="1" required value={l.amount} onChange={e=>change(i,'amount',e.target.value)}/></label>
              <button type="button" aria-label="Retirer cet acte" disabled={lines.length===1} onClick={()=>setLines(rows=>rows.filter((_,j)=>j!==i))}><X/></button>
            </div>)}
            <div className="line"><button type="button" className="outline" disabled={lines.length>=30} onClick={()=>setLines(rows=>[...rows,blank()])}><Plus/>Ajouter un acte</button>
              <strong className="total">Total de la facture <b>{money(total)}</b></strong></div>
          </>:current&&<p>{current.name} · Facture nº {current.id}<br/><strong>À régler {money(current.balance)}</strong></p>}
          <PaymentFields due={due} amount={amount} setAmount={setAmount} creating={mode==='create'}/>
          {Number(amount)>0&&<small>Vérifie le montant reçu avant de valider. Le versement sera définitif. Aucun transfert d’argent ne sera effectué.</small>}
          {error&&<p role="alert">{error}</p>}
          <div className="actions"><button type="button" disabled={busy} onClick={close}>Annuler</button>
            <button className="primary" disabled={busy||invalid}>{busy?'Enregistrement…':mode==='create'?'Enregistrer la facture':'Valider le versement'}</button></div>
        </form>
      </>}
    </dialog>,document.body)}
  </>
}
