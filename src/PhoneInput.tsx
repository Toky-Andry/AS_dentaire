import {formatPhone,validPhone} from './phone'

export function PhoneInput({initial=''}:{initial?:string}){
  return <label>Téléphone (facultatif)
    <input name="phone" type="tel" autoComplete="tel" inputMode="tel" maxLength={30}
      placeholder="+261 XX XX XXX XX" defaultValue={formatPhone(initial)}
      onInput={e=>{
        const el=e.currentTarget
        const before=el.value
        const cursor=el.selectionStart??before.length
        const right=before.slice(cursor).replace(/\D/g,'').length
        const formatted=formatPhone(before,true)
        if(formatted!==before){
          el.value=formatted
          let pos=formatted.length
          for(let n=right;n>0&&pos>0;)if(/\d/.test(formatted[--pos]))n--
          el.setSelectionRange(pos,pos)
        }
        el.setCustomValidity(validPhone(el.value)||el.value===initial?'':'Indiquez 9 chiffres après +261 ou laissez le champ vide.')
      }}
      onKeyDown={e=>{
        const el=e.currentTarget
        const pos=el.selectionStart
        if(pos===null||pos!==el.selectionEnd)return
        if(e.key==='Backspace'&&el.value[pos-1]===' ')el.setSelectionRange(pos-1,pos-1)
        if(e.key==='Delete'&&el.value[pos]===' ')el.setSelectionRange(pos+1,pos+1)
      }}/>
  </label>
}
