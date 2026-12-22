const compact=(value:string)=>value.trim().replace(/[\s().-]/g,'')

function national(value:string){
  const n=compact(value)
  if(!/^\+?\d+$/.test(n))return null
  if(/^(?:\+261|00261|261)/.test(n))return n.replace(/^(?:\+261|00261|261)0?/,'')
  if(n.startsWith('+')||n.startsWith('00'))return null
  return n.replace(/^0/,'')
}

export function formatPhone(value:string,typing=false){
  const raw=compact(value)
  if(typing&&['0','00','002','0026','2','26'].includes(raw))return raw
  const digits=national(value)
  if(digits===null||(!typing&&digits.length!==9))return value
  const groups=[digits.slice(0,2),digits.slice(2,4),digits.slice(4,7),digits.slice(7,9),digits.slice(9)]
  return ['+261',...groups.filter(Boolean)].join(' ')
}

export function validPhone(value:string){
  if(!value)return true
  const digits=national(value)
  if(digits!==null)return /^[1-9]\d{8}$/.test(digits)
  return /^(?:\+|00)[1-9]\d{6,14}$/.test(compact(value))
}

export function matchesPhone(value:string,query:string){
  const q=compact(query)
  if(!q||!/^\+?\d+$/.test(q))return false
  const digits=national(value)
  return compact(value).includes(q)||!!digits&&['0','+261','00261'].some(prefix=>(prefix+digits).includes(q))
}
