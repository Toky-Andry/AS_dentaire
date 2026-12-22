import {openStore} from './backend/store.mjs'
import {createApp,launch} from './server.mjs'

const store=openStore(':memory:')
store.saveClinic({name:'Cabinet Dentaire Démo',address:'12 rue fictive\nAntananarivo 101',phone:'020 00 000 00'})
const names=['Mia Exemple','Noa Démo','Lina Test','Alex Exemple','Zoé Démo','Lou Test','Tom Exemple','Léa Démo']
const reasons=['Contrôle','Détartrage','Consultation','Suivi orthodontique']
names.forEach((name,i)=>{
  const patient=store.savePatient({name,phone:''})
  if(i===0){
    store.consult({patient,previous:0,allergies:'Non renseignées',history:'',notes:'Première visite fictive.',plan:'Prochain rendez-vous à convenir.',teeth:[{tooth:36,state:'Obturée',care:'Composite'},{tooth:16,state:'Carie',care:''}]},'Démo')
    const [invoice]=store.invoice({patient,currency:'MGA',lines:[{label:'Consultation',tooth:null,amount:23000},{label:'Composite',tooth:36,amount:45000}]},'Démo')
    store.payment({id:invoice.id,amount:20000,expectedBalance:invoice.balance,method:'Espèces'},'Démo')
    store.prescription({patient,lines:[{drug:'Paracétamol 500 mg',dosage:'1 comprimé 3 fois par jour',duration:'3 jours'}]},'Démo')
  }
  const d=new Date()
  d.setDate(d.getDate()+Math.max(0,i-4))
  const day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
  const id=store.book({patient,day,start:480+i*45,duration:45,reason:reasons[i%4]})
  if(i<3) store.status({id,status:['Terminé','En consultation','En attente'][i]})
})
const expenseDay=new Date(Date.now()+10800000).toISOString().slice(0,10)
store.expense({day:expenseDay,category:'Fournitures',label:'Boîte de gants',amount:7500},'Démo')
const stock=data=>store.stock.save(data,'Démo')
const supplier=stock({kind:'supplier',name:'Fournisseur Démo',contact:'Comptoir fictif'}).id
for(const [name,unit,threshold,quantity,days] of [
  ['Gants nitrile M','boîtes',4,3,180],['Compresses','sachets',10,32,12],
  ['Masques','boîtes',2,0,0],['Bavoirs','paquets',3,9,0]
]){
  const product=stock({kind:'product',name,unit,threshold}).id
  const expiry=days?new Date(Date.parse(expenseDay)+days*86400000).toISOString().slice(0,10):null
  if(quantity)stock({kind:'receive',product,code:'DEMO-0'+product,supplier,quantity,expiry})
}
const server=createApp(store,47822,true)
launch(server)
