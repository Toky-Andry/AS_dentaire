export type AccessLevel='demo'|'dentist'|'staff'
export const pages={
  patients:'Patients',agenda:'Agenda',billing:'Facturation',waiting:'Salle d’attente',
  stock:'Stocks',finance:'Finances',settings:'Paramètres',team:'Personnel',backups:'Sauvegardes'
}
type Guide={keys:string,answer:string,page?:keyof typeof pages,clinical?:boolean,generic?:boolean}
const guides:Guide[]=[
  {keys:'solonify|solo nify|prothese|appareil|bridge|plusieurs dents|protege dents',clinical:true,page:'patients',
    answer:'Dans Dossier médical → Nouvelle consultation, choisis « Prothèse · Solonify ». Indique l’appareil et son statut. Clique sur chaque dent d’une même arcade ou choisis toute l’arcade. Seul un appareil réalisé est proposé à la facturation, en un seul acte.'},
  {keys:'ordonnance|prescription|medicament|fanafody',clinical:true,page:'patients',
    answer:'Ouvre le dossier médical du patient, puis Nouvelle ordonnance. Recherche le médicament par ses premières lettres. Le praticien renseigne et vérifie la posologie et la durée.'},
  {keys:'consultation|dossier medical|odontogramme|dent|soin',clinical:true,page:'patients',
    answer:'Dans Patients, clique sur Dossier médical. Sélectionne une dent pour lire son historique ou choisis Nouvelle consultation pour saisir les observations et les soins.'},
  {keys:'versement|payer|paiement|solde|acompte|encaisser|fandoavana',page:'billing',
    answer:'Sur une nouvelle facture, indique le montant payé et le mode de paiement. Pour une facture existante avec un solde, clique sur Ajouter un versement. Vérifie le montant avant de valider.'},
  {keys:'facture|facturation|recu|faktiora',page:'billing',
    answer:'Dans Facturation, clique sur Nouvelle facture, sélectionne le patient et ajoute les actes. Renseigne le montant payé si nécessaire, puis vérifie le solde avant d’enregistrer.'},
  {keys:'attente|filaharana',page:'waiting',answer:'Dans l’agenda, passe le rendez-vous en attente. La salle d’attente affiche les patients en attente et ceux en consultation.'},
  {keys:'rendez vous|rdv|agenda|fotoana|planifier',page:'agenda',answer:'Dans Agenda, choisis le jour et clique sur Rendez-vous. Sélectionne le patient, indique l’heure, la durée et le motif, puis enregistre.'},
  {keys:'sauvegarde|backup|sauver|tahiry',page:'backups',answer:'Dans Sauvegardes, clique sur Sauvegarder maintenant et attends la confirmation de création.'},
  {keys:'stock|article|peremption|fourniture|lot',page:'stock',answer:'Dans Stocks, crée un article avec son unité et son seuil d’alerte. Enregistre ensuite la réception du lot avec sa quantité.'},
  {keys:'depense|finances|recette|vola',page:'finance',answer:'Dans Finances, choisis le mois à consulter avec les flèches. Pour enregistrer une sortie, clique sur Nouvelle dépense.'},
  {keys:'personnel|compte|employe',page:'team',answer:'Dans Personnel, renseigne les informations du membre et vérifie son rôle avant de créer le compte.'},
  {keys:'parametre|cabinet|logo',page:'settings',answer:'Ouvre Paramètres pour modifier les coordonnées du cabinet affichées sur les documents.'},
  {keys:'theme|sombre|dark|apparence|clair|maizina',answer:'Dans le menu, le soleil active le mode clair, la lune le mode sombre et l’écran suit le thème du système. Le choix est mémorisé sur ce poste.'},
  {keys:'patient|marary|malade',page:'patients',generic:true,answer:'Dans Patients, clique sur Nouveau patient. Renseigne le nom, puis les coordonnées disponibles et enregistre. Utilise la recherche pour retrouver un dossier.'}
]
function words(text:string){
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/[a-z]+/g)??[]
}
// Tolérer une lettre manquante, ajoutée, remplacée ou deux lettres inversées.
function score(a:string,b:string):number{
  if(a===b)return 4
  if(Math.min(a.length,b.length)<4||Math.abs(a.length-b.length)>1)return 0
  if(a.length<b.length)return score(b,a)
  let i=0
  while(a[i]===b[i])i++
  if(a.length>b.length)return a.slice(i+1)===b.slice(i)?2:0
  return a.slice(i+1)===b.slice(i+1)||
    (a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2))?2:0
}
export function help(text:string,access:AccessLevel):Pick<Guide,'answer'|'page'>{
  const tokens=words(text)
  let best=0,match:Guide|undefined
  for(const guide of guides){
    for(const key of guide.keys.split('|')){
      const parts=words(key)
      const strength=Math.max(0,...tokens.map((_,i)=>Math.min(...parts.map((p,j)=>score(p,tokens[i+j]??'')))))
      // « patient » précise souvent le destinataire d'une autre action.
      const rank=strength*parts.length*(guide.generic?0.25:1)
      if(rank>best){match=guide;best=rank}
    }
  }
  if(!match)return {answer:'Je peux expliquer les fonctions d’e-Nify uniquement. Essaie « Ajouter un patient », « Rendez-vous » ou « Facture ».'}
  const {page,answer,clinical}=match
  if(access==='demo'&&(page==='backups'||page==='team'))return {answer:answer+' Cette rubrique est indisponible dans la démo en mémoire.'}
  if(access==='staff'&&(clinical||(page&&!['patients','agenda','waiting','billing'].includes(page))))return {answer:'Cette fonction est réservée au dentiste. Demande-lui d’ouvrir sa session.'}
  return {page,answer}
}
