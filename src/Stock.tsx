import {useEffect,useRef,useState,type FormEvent} from 'react'
import {ArrowDownLeft,ArrowUpRight,Plus,RefreshCw,X} from 'lucide-react'
import {ProductFields} from './ProductFields'
import {api} from './Access'

type Lot={id:number,code:string,quantity:number,expiry:string|null,expired:boolean,soon:boolean,source:string|null,version:number,supplier:number|null}
type Product={id:number,name:string,unit:string,threshold:number,available:number,lots:Lot[]}
type Snapshot={day:string,products:Product[],suppliers:{id:number,name:string,contact:string}[],
  moves:{id:number,created:string,name:string,code:string,kind:'use'|'receive'|'discard',author:string,unit:string,note:string,delta:number}[]}
const titles={product:'Nouvel article',supplier:'Nouveau fournisseur',receive:'Entrée en stock',use:'Sortie pour utilisation',discard:'Retrait du stock',threshold:'Seuil de réapprovisionnement'}
type Action={kind:keyof typeof titles,p?:Product,lot?:Lot}
const tabs=['Articles','Fournisseurs','Mouvements']
const expiryLabel=(l:Lot)=>l.expiry?l.expiry.split('-').reverse().join('/'):'Sans date'
const errorText=(e:unknown)=>e instanceof Error?e.message:'Erreur locale'
const alertFilters=[
  {title:'Tous les articles',match:(_:Product)=>true},
  {title:'En rupture',match:(p:Product)=>!p.available},
  {title:'Stock faible',match:(p:Product)=>p.available>0&&p.available<=p.threshold},
  {title:'Péremption ≤ 30 j',match:(p:Product)=>p.lots.some(l=>l.soon)},
  {title:'Lots périmés',match:(p:Product)=>p.lots.some(l=>l.expired)}
]
export function Inventory({data,admin,open,initialFilter=0}:{initialFilter?:number,data:Snapshot,admin:boolean,open:(a:Action)=>void}){
  const [filter,setFilter]=useState(initialFilter)
  const [query,search]=useState('')
  const visible=data.products.filter(alertFilters[filter].match).filter(p=>
    [p.name,...p.lots.flatMap(l=>[l.code,l.source])].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <div className="stockFilters">{alertFilters.map(({title,match},i)=>
      <button key={title} aria-pressed={filter===i} onClick={()=>setFilter(i)}><small>{title}</small><b>{data.products.filter(match).length}</b></button>)}
    </div>
    <article>
      <input aria-label="Rechercher dans les stocks" placeholder="Article, lot ou fournisseur" value={query} onChange={e=>search(e.target.value)}/>
      {!visible.length&&<p>{data.products.length?'Aucun article pour cette sélection.':'Aucun article enregistré.'}</p>}
      {visible.map(p=><section key={p.id} className="stockItem">
        <div className="line">
          <div className="grow"><strong>{p.name}</strong><small>Seuil · {p.threshold} {p.unit}</small></div>
          <b className={p.available<=p.threshold?'stockWarning':'income'}>{p.available?p.available+' '+p.unit:'En rupture'}</b>
          {admin&&<><button className="outline" onClick={()=>open({kind:'threshold',p})}>Seuil</button>
            <button className="outline" onClick={()=>open({kind:'receive',p})}><ArrowDownLeft/>Entrée</button></>}
        </div>
        {p.lots.map(lot=><div className="stockLot" key={lot.id}>
          <div className="grow"><b>Lot {lot.code}</b><small>{lot.source||'Fournisseur non précisé'}</small></div>
          <span className={lot.expired||lot.soon?'stockWarning':''}>{lot.expired?'Périmé · ':lot.soon?'Échéance proche · ':''}{expiryLabel(lot)}</span>
          <strong>{lot.quantity} {p.unit}</strong>
          {admin&&<button title="Retirer du stock" onClick={()=>open({kind:'discard',p,lot})}>Retrait</button>}
          {!lot.expired&&<button className="link" onClick={()=>open({kind:'use',p,lot})}><ArrowUpRight/>Sortie</button>}
        </div>)}
      </section>)}
      <small>Les compteurs portent sur les articles. Les lots périmés sont exclus du disponible.</small>
    </article>
  </>
}

export function Stock({admin,initialFilter}:{admin:boolean,initialFilter?:number}){
  const [tab,setTab]=useState(0)
  const [data,setData]=useState<Snapshot>()
  const [action,open]=useState<Action>()
  const [busy,lock]=useState(false)
  const [error,fail]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  const {kind,p,lot}=action??{}
  async function load(){
    lock(true);fail('')
    try{setData(await api('stock'))}
    catch(e){fail(errorText(e))}
    finally{lock(false)}
  }
  useEffect(()=>{void load()},[])
  useEffect(()=>{if(action)dialog.current?.showModal()},[action])
  function close(){if(!busy){open(undefined);fail('')}}
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy)return
    const fields=Object.fromEntries(new FormData(e.currentTarget))
    lock(true);fail('')
    try{
      await api('stock',{...fields,kind,product:p?.id,lot:lot?.id,version:lot?.version,
        quantity:Number(fields.quantity),threshold:Number(fields.threshold),supplier:Number(fields.supplier)||null})
      open(undefined)
      await load()
    }catch(e){fail(errorText(e))}
    finally{lock(false)}
  }
  return <div className="stock">
    <div className="line stockTabs">
      {tabs.map((label,i)=><button key={label} aria-pressed={tab===i} onClick={()=>setTab(i)}>{label}</button>)}
      <button aria-label="Actualiser le stock" disabled={busy} onClick={()=>void load()}><RefreshCw/></button>
      {admin&&tab!==2&&<button className="primary" disabled={busy||!data} onClick={()=>open({kind:tab===1?'supplier':'product'})}><Plus/>{tab===1?titles.supplier:titles.product}</button>}
    </div>
    {error&&!action&&<p role="alert">{error}</p>}
    {!data&&!error&&<p>Chargement…</p>}
    {data&&tab===0&&<Inventory initialFilter={initialFilter} admin={admin} data={data} open={open}/>}
    {data&&tab===1&&<article><h2>Fournisseurs</h2>
      {!data.suppliers.length&&<p>Aucun fournisseur enregistré.</p>}
      {data.suppliers.map(s=><div key={s.id} className="row"><strong className="grow">{s.name}</strong><span>{s.contact||'Sans contact'}</span></div>)}</article>}
    {data&&tab===2&&<article><h2>100 derniers mouvements</h2>
      {!data.moves.length&&<p>Aucun mouvement.</p>}
      {data.moves.map(m=><div className="row" key={m.id}>
        <div className="grow"><strong>{m.name} · {m.code}</strong>
          <small>{new Date(m.created).toLocaleString('fr-FR',{timeZone:'Indian/Antananarivo'})} · {m.author} · {titles[m.kind]}</small>
          {m.note&&<small>{m.note}</small>}</div>
        <b className={m.delta>0?'income':'expense'}>{m.delta>0?'+':''}{m.delta} {m.unit}</b></div>)}</article>}
    {kind&&data&&<dialog ref={dialog} onCancel={e=>{e.preventDefault();close()}} aria-labelledby="stockTitle">
      <div className="line"><h2 id="stockTitle">{titles[kind]}</h2><button disabled={busy} aria-label="Fermer" onClick={close}><X/></button></div>
      {p&&<p>{p.name}{lot&&' · Lot '+lot.code+' · '+lot.quantity+' '+p.unit}</p>}
      <form onSubmit={submit}>
        {kind==='supplier'&&<label>Nom<input name="name" maxLength={100} required/></label>}
        {kind==='supplier'&&<label>Contact (facultatif)<input name="contact" maxLength={120} placeholder="Téléphone ou e-mail"/></label>}
        {kind==='product'&&<ProductFields products={data.products}/>}
        {(kind==='product'||kind==='threshold')&&<label>Seuil d’alerte<input type="number" name="threshold" min={0} max={1000000} required defaultValue={p?.threshold??0}/></label>}
        {kind==='receive'&&<>
          <label>Numéro de lot<input name="code" maxLength={50} required list="lots"/></label>
          <datalist id="lots">{p?.lots.map(l=><option key={l.id} value={l.code}/>)}</datalist>
          <label>Fournisseur<select name="supplier"><option value="">Non précisé</option>{data.suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Péremption (facultative)<input name="expiry" min={data.day} type="date"/></label>
        </>}
        {(lot||kind==='receive')&&<>
          <label>Quantité ({p?.unit})<input type="number" name="quantity" min={1} max={Math.min(lot?.quantity??1000000,1000000)} required/></label>
          <label>{kind==='discard'?'Motif du retrait':'Note (facultative)'}<input name="note" maxLength={160} required={kind==='discard'}/></label>
        </>}
        {error&&<p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy?'Enregistrement…':'Enregistrer'}</button>
      </form>
    </dialog>}
  </div>
}
