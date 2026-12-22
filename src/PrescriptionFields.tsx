import {EditableChoice} from './ProductFields'

export type RxLine={drug:string,presentation:string,dosage:string,duration:string}

export const medications=[
  'Aciclovir',
  'Acide tranexamique',
  'Amoxicilline',
  'Amoxicilline + acide clavulanique',
  'Articaine 4 %',
  'Azithromycine',
  'Bicarbonate de sodium 1,4 %',
  'Céfadroxil',
  'Céfixime',
  'Chlorhexidine 0,12 %',
  'Chlorhexidine 0,2 %',
  'Clindamycine',
  'Doxycycline',
  'Érythromycine',
  'Fluconazole',
  'Gel fluoré',
  'Hexétidine 0,1 %',
  'Ibuprofène',
  'Lidocaïne 2 %',
  'Lidocaïne visqueuse 2 %',
  'Mépivacaïne 3 %',
  'Métronidazole',
  'Miconazole gel buccal',
  'Naproxène',
  'Nystatine',
  'Paracétamol',
  'Paracétamol + codéine',
  'Paracétamol + tramadol',
  'Pénicilline V',
  'Povidone iodée',
  'Prednisolone',
  'Pristinamycine',
  'Saccharomyces boulardii',
  'Spiramycine',
  'Spiramycine + métronidazole',
  'Tramadol',
  'Triamcinolone pâte buccale',
  'Valaciclovir'
].sort((a,b)=>a.localeCompare(b,'fr'))

export const presentations=[
  'Comprimé',
  'Gélule',
  'Sachet',
  'Sirop 100 ml',
  'Sirop 150 ml',
  'Suspension buvable 100 ml',
  'Flacon 100 ml',
  'Flacon 200 ml',
  'Bain de bouche 200 ml',
  'Collutoire 30 ml',
  'Gel buccal 15 g',
  'Gel 30 g',
  'Pâte dentifrice 75 ml',
  'Tube 20 g',
  'Ampoule 5 ml',
  'Solution injectable 2 ml'
]

export const dosages=[
  '1 comprimé 1 fois par jour',
  '1 comprimé matin et soir',
  '1 comprimé le soir',
  '1 comprimé 2 fois par jour',
  '1 comprimé 3 fois par jour',
  '2 comprimés 2 fois par jour',
  '1 gélule 2 fois par jour',
  '1 sachet 3 fois par jour',
  '5 ml 2 fois par jour',
  '5 ml 3 fois par jour',
  '5 ml toutes les 12 h',
  '10 ml 2 fois par jour',
  '10 ml 3 fois par jour',
  '10 ml toutes les 12 h',
  '15 ml 3 fois par jour',
  '1 cuillère à café 3 fois par jour',
  '1 cuillère à soupe 3 fois par jour',
  'Toutes les 6 h',
  'Toutes les 8 h',
  'Toutes les 12 h',
  'Toutes les 24 h',
  'Bain de bouche 2 fois par jour',
  'Application locale 2 fois par jour',
  'Selon la douleur'
]

export const durations=['1 jour','2 jours','3 jours','4 jours','5 jours','6 jours','7 jours','10 jours','14 jours','21 jours','1 mois','3 mois']

type Props={line:RxLine,change:(key:keyof RxLine,value:string)=>void}

export function PrescriptionLineFields({line,change}:Props){
  return <>
    <EditableChoice name="drug" label="Médicament" hint="Choisir ou taper un médicament" max={120}
      options={medications} value={line.drug} set={v=>change('drug',v)}/>
    <EditableChoice name="presentation" label="Présentation" hint="Ex. : sirop 100 ml" max={60}
      options={presentations} value={line.presentation} set={v=>change('presentation',v)}/>
    <EditableChoice name="dosage" label="Posologie" hint="Ex. : 1 comprimé toutes les 12 h" max={120}
      options={dosages} value={line.dosage} set={v=>change('dosage',v)}/>
    <EditableChoice name="duration" label="Durée" hint="Choisir ou saisir" max={60}
      options={durations} value={line.duration} set={v=>change('duration',v)}/>
  </>
}
