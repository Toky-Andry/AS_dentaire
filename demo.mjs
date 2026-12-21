import {openStore} from './backend/store.mjs'
import {createApp,launch} from './server.mjs'

const store=openStore(':memory:')
const names=['Mia Exemple','Noa Démo','Lina Test','Alex Exemple','Zoé Démo','Lou Test','Tom Exemple','Léa Démo']
const reasons=['Contrôle','Détartrage','Consultation','Suivi orthodontique']
names.forEach((name,i)=>{
  const patient=store.savePatient({name,phone:''})
  const d=new Date()
  d.setDate(d.getDate()+Math.max(0,i-4))
  const day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
  const id=store.book({patient,day,start:480+i*45,duration:45,reason:reasons[i%4]})
  if(i<3) store.status({id,status:['Terminé','En consultation','En attente'][i]})
})
const server=createApp(store,47822,true)
launch(server)
