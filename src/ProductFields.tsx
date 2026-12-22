import {useEffect,useId,useRef,useState} from 'react'
import {Check,ChevronDown} from 'lucide-react'

const catalog=[
  ['Gants nitrile S','boîtes'],['Gants nitrile M','boîtes'],['Gants nitrile L','boîtes'],
  ['Gants en latex','boîtes'],['Masques chirurgicaux','boîtes'],['Masques FFP2','boîtes'],
  ['Compresses stériles','sachets'],['Bavoirs dentaires','paquets'],['Rouleaux de coton','sachets'],
  ['Gobelets','paquets'],['Canules d’aspiration','sachets'],['Aiguilles dentaires','boîtes'],
  ['Cartouches anesthésiques','cartouches'],['Seringues','pièces'],['Composite','seringues'],
  ['Ciment dentaire','kits'],['Adhésif dentaire','flacons'],['Gel de mordançage','seringues'],
  ['Fraises dentaires','pièces'],['Limes endodontiques','boîtes'],['Fil de suture','sachets'],
  ['Alginate','sachets'],['Silicone d’empreinte','cartouches'],['Pâte à polir','tubes'],
  ['Sachets de stérilisation','boîtes'],['Désinfectant de surface','flacons'],['Savon liquide','litres']
]
const units=['boîtes','pièces','sachets','paquets','flacons','tubes','cartouches','seringues','kits','rouleaux','paires','bidons','ampoules','plaquettes','litres','ml','g','kg']
const fold=(s:string)=>s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,"'").replace(/\s+/g,' ')
export function suggestions(products:{name:string,unit:string}[]){
  const existing=new Set(products.map(p=>fold(p.name)))
  const choices=new Map(units.map(unit=>[fold(unit),unit]))
  for(const p of products)if(!choices.has(fold(p.unit)))choices.set(fold(p.unit),p.unit)
  return {names:catalog.map(([name])=>name).filter(name=>!existing.has(fold(name))),units:[...choices.values()]}
}

export function filterOptions(options:string[],value:string,prefixOnly=false){
  const q=fold(value)
  if(!q) return options
  const starts=options.filter(s=>fold(s).startsWith(q))
  if(prefixOnly)return starts
  const rest=options.filter(s=>!fold(s).startsWith(q)&&fold(s).includes(q))
  return [...starts,...rest]
}

type Props={name:string,label:string,hint:string,max:number,options:string[],value:string,set:(s:string)=>void,choose?:(s:string)=>void,required?:boolean,prefixOnly?:boolean}
export function EditableChoice({name,label,hint,max,options,value,set,choose,required=true,prefixOnly=false}:Props){
  const id=useId()
  const input=useRef<HTMLInputElement>(null)
  const [open,show]=useState(false)
  const [all,expand]=useState(true)
  const [cursor,highlight]=useState(-1)
  const items=!open?[]:all?options:filterOptions(options,value,prefixOnly)
  const optionId=(i:number)=>id+'-item-'+i
  useEffect(()=>{
    if(open&&cursor<0)document.getElementById(id+'-list')?.scrollTo(0,0)
    if(open&&cursor>=0)document.getElementById(id+'-item-'+cursor)?.scrollIntoView({block:'nearest'})
  },[cursor,open,id,value,all])
  function pick(s:string){
    set(s);choose?.(s);show(false);highlight(-1);expand(true)
  }
  return <div className="choice">
    <label htmlFor={id}>{label}</label>
    <input ref={input} id={id} name={name} role="combobox" autoComplete="off" maxLength={max} required={required}
      placeholder={hint} value={value} aria-expanded={open&&items.length>0} aria-autocomplete="list" aria-controls={id+'-list'}
      aria-activedescendant={open&&cursor>=0?optionId(cursor):undefined}
      onFocus={()=>{expand(!prefixOnly||!value.trim());show(true);highlight(-1)}} onClick={()=>show(true)}
      onBlur={()=>{show(false);highlight(-1)}}
      onChange={e=>{set(e.target.value);expand(false);show(true);highlight(-1)}}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing)return
        if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();show(false);return}
        if(e.key==='Enter'&&open){
          e.preventDefault()
          if(cursor>=0&&items[cursor])pick(items[cursor])
          else show(false)
        }
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault();show(true)
          if(items.length)highlight(e.key==='ArrowDown'?(cursor+1)%items.length:cursor<=0?items.length-1:cursor-1)
        }
      }}/>
    <button type="button" tabIndex={-1} aria-label={'Liste · '+label} aria-expanded={open&&items.length>0}
      onMouseDown={e=>e.preventDefault()} onClick={()=>{
        input.current?.focus();show(!open||!all);expand(true);highlight(-1)
      }}><ChevronDown/></button>
    <div id={id+'-list'} role="listbox" aria-label={label} hidden={!open||!items.length}>
      {items.map((item,i)=><div key={item} role="option" id={optionId(i)} aria-selected={i===cursor} onMouseDown={e=>e.preventDefault()}
        onClick={()=>pick(item)}>{item}{item===value&&<Check/>}</div>)}
    </div>
  </div>
}

export function ProductFields({products}:{products:{name:string,unit:string}[]}){
  const [name,setName]=useState('')
  const [unit,setUnit]=useState('')
  const [manual,custom]=useState(false)
  const options=suggestions(products)
  return <>
    <EditableChoice name="name" label="Nom" hint="Choisir ou saisir un article" max={100} options={options.names}
      value={name} set={value=>{setName(value);if(!manual)setUnit('')}}
      choose={value=>{if(!manual)setUnit(catalog.find(([n])=>n===value)?.[1]??'')}}/>
    <EditableChoice name="unit" label="Unité de stock" hint="Choisir ou saisir une unité" max={22} options={options.units}
      value={unit} set={value=>{setUnit(value);custom(!!value.trim())}}/>
  </>
}
