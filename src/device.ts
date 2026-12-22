export const devices=[
  'Prothèse amovible partielle',
  'Prothèse amovible complète',
  'Bridge fixe',
  'Prothèse fixe sur implants',
  'Protège-dents'
]
export type Device={type:string,teeth:number[],done:boolean}
export function deviceLabel(device:Device){
  return device.type+' · '+device.teeth.join(', ')
}
export function toggleTooth(list:number[],n:number){
  return list.includes(n)?list.filter(value=>value!==n):[...list,n]
}
