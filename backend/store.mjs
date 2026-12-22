import {devices,deviceLabel} from '../src/device.ts'
import {formatPhone,validPhone} from '../src/phone.ts'
import {existsSync} from 'node:fs'
import {keysFor,connect} from './protected.mjs'
import {createBackups} from './backups.mjs'
import { inventory } from './inventory.mjs'
import { accounts } from './auth.mjs'
import dental from '../dental.json' with {type:'json'}

const validTeeth=new Set([...dental.permanent.flat(),...dental.primary.flat()])

export class InputError extends Error {}
function check(ok, message = 'Données invalides') {
  if (!ok) throw new InputError(message)
}
function field(value, max, min = 1) {
  check(typeof value === 'string' && value.trim().length >= min && value.trim().length <= max)
  return value.trim()
}
function date(value) {
  check(typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value), 'Date invalide')
  return value
}
export function openStore(file,backupRoot) {
  const keys=backupRoot?keysFor(backupRoot,!existsSync(file)):null
  const db=keys?connect(file,keys.database):new (process.getBuiltinModule('node:sqlite').DatabaseSync)(file)
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL,
      UNIQUE(name,phone)
    );
    CREATE TABLE IF NOT EXISTS visits (
      id INTEGER PRIMARY KEY, patient INTEGER NOT NULL REFERENCES patients(id),
      day TEXT NOT NULL, start INTEGER NOT NULL, duration INTEGER NOT NULL,
      reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Prévu'
    );
    CREATE INDEX IF NOT EXISTS schedule ON visits(day,start);
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY, login TEXT UNIQUE NOT NULL, role TEXT NOT NULL,
      salt BLOB NOT NULL, digest BLOB NOT NULL, active INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS consultations (
      id INTEGER PRIMARY KEY, patient INTEGER NOT NULL REFERENCES patients(id),
      author TEXT NOT NULL, created TEXT NOT NULL, allergies TEXT NOT NULL,
      history TEXT NOT NULL, notes TEXT NOT NULL, plan TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS patient_notes ON consultations(patient,id);
    CREATE TABLE IF NOT EXISTS dental_devices (
      consultation INTEGER PRIMARY KEY REFERENCES consultations(id),
      type TEXT NOT NULL, teeth TEXT NOT NULL, done INTEGER NOT NULL CHECK(done IN (0,1)),
      label TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tooth_events (
      consultation INTEGER NOT NULL REFERENCES consultations(id),
      tooth INTEGER NOT NULL, state TEXT NOT NULL, care TEXT NOT NULL,
      PRIMARY KEY(consultation,tooth)
    );
    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY, patient INTEGER NOT NULL REFERENCES patients(id),
      author TEXT NOT NULL, created TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'À régler'
    );
    CREATE INDEX IF NOT EXISTS patient_invoices ON invoices(patient,id);
    CREATE TABLE IF NOT EXISTS invoice_lines (
      invoice INTEGER NOT NULL REFERENCES invoices(id),
      position INTEGER NOT NULL, label TEXT NOT NULL, tooth INTEGER, amount INTEGER NOT NULL,
      PRIMARY KEY(invoice,position)
    );
    CREATE TABLE IF NOT EXISTS billed_acts (
      consultation INTEGER NOT NULL REFERENCES consultations(id),
      tooth INTEGER NOT NULL,
      invoice INTEGER NOT NULL, position INTEGER NOT NULL,
      PRIMARY KEY(consultation,tooth), UNIQUE(invoice,position),
      FOREIGN KEY(invoice) REFERENCES invoices(id)
    );
    CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY, patient INTEGER NOT NULL REFERENCES patients(id),
      author TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS patient_prescriptions ON prescriptions(patient,id);
    CREATE TABLE IF NOT EXISTS prescription_cancellations (
      prescription INTEGER PRIMARY KEY REFERENCES prescriptions(id),
      reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 300),
      author TEXT NOT NULL, account INTEGER REFERENCES accounts(id), created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS prescription_lines (
      prescription INTEGER NOT NULL REFERENCES prescriptions(id),
      position INTEGER NOT NULL, drug TEXT NOT NULL, dosage TEXT NOT NULL, duration TEXT NOT NULL,
      PRIMARY KEY(prescription,position)
    );
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY, invoice INTEGER NOT NULL REFERENCES invoices(id),
      amount INTEGER NOT NULL CHECK(amount>0), method TEXT NOT NULL,
      author TEXT NOT NULL, created TEXT NOT NULL, name TEXT NOT NULL,
      balance INTEGER NOT NULL CHECK(balance>=0), UNIQUE(invoice,balance)
    );
    CREATE INDEX IF NOT EXISTS payment_dates ON payments(created);
    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY, day TEXT NOT NULL, category TEXT NOT NULL,
      label TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
      author TEXT NOT NULL, created TEXT NOT NULL, cancelled TEXT, cancelledBy TEXT
    );
    CREATE INDEX IF NOT EXISTS expense_dates ON expenses(day);
    CREATE TABLE IF NOT EXISTS clinic (
      id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL,
      address TEXT NOT NULL, phone TEXT NOT NULL
    );
  `)
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch(e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function record(patient){
    check(Number.isSafeInteger(patient)&&db.prepare('SELECT id FROM patients WHERE id=?').get(patient),'Patient introuvable')
    const entries=db.prepare('SELECT * FROM consultations WHERE patient=? ORDER BY id DESC').all(patient)
    const changes=db.prepare(`SELECT t.* FROM tooth_events t
      JOIN consultations c ON c.id=t.consultation WHERE c.patient=? ORDER BY t.tooth`).all(patient)
    const grouped=new Map(entries.map(e=>[e.id,[]]))
    for(const {consultation,...change} of changes) grouped.get(consultation).push(change)
    const appliances=db.prepare(`SELECT d.* FROM dental_devices d JOIN consultations c ON c.id=d.consultation
      WHERE c.patient=?`).all(patient)
    const byVisit=new Map(appliances.map(d=>[d.consultation,{type:d.type,teeth:JSON.parse(d.teeth),done:!!d.done}]))
    return entries.map(entry=>({...entry,teeth:grouped.get(entry.id),device:byVisit.get(entry.id)??null}))
  }
  function acts(patient){
    check(patientExists(patient),'Patient introuvable')
    // A tooth identifies one act per consultation. Zero represents a single device or a plan without a tooth.
    return db.prepare(`
      WITH candidates AS (
        SELECT c.id AS consultation,c.created,t.tooth,trim(t.care) AS label
        FROM consultations c JOIN tooth_events t ON t.consultation=c.id
        WHERE c.patient=:patient AND trim(t.care)<>''
        UNION ALL
        SELECT c.id,c.created,0,d.label FROM consultations c JOIN dental_devices d ON d.consultation=c.id
        WHERE c.patient=:patient AND d.done=1
        UNION ALL
        SELECT c.id,c.created,0,trim(c.plan) FROM consultations c
        WHERE c.patient=:patient AND trim(c.plan)<>''
          AND NOT EXISTS (SELECT 1 FROM dental_devices d WHERE d.consultation=c.id)
          AND NOT EXISTS (
          SELECT 1 FROM tooth_events t WHERE t.consultation=c.id AND trim(t.care)<>''
        )
      )
      SELECT a.consultation,a.created,NULLIF(a.tooth,0) AS tooth,substr(a.label,1,100) AS label,
        EXISTS(SELECT 1 FROM dental_devices d WHERE d.consultation=a.consultation AND a.tooth=0) AS device
      FROM candidates a LEFT JOIN billed_acts b ON b.consultation=a.consultation AND b.tooth=a.tooth
      WHERE b.invoice IS NULL ORDER BY a.consultation DESC,a.tooth
    `).all({patient})
  }
  function patientExists(patient){
    return Number.isSafeInteger(patient)&&!!db.prepare('SELECT id FROM patients WHERE id=?').get(patient)
  }
  transaction(()=>{
    if(!db.prepare('PRAGMA table_info(invoices)').all().some(col=>col.name==='currency')){
      db.exec("ALTER TABLE invoices ADD COLUMN currency TEXT NOT NULL DEFAULT 'EUR'")
    }
    if(!db.prepare('PRAGMA table_info(prescription_lines)').all().some(col=>col.name==='presentation')){
      db.exec("ALTER TABLE prescription_lines ADD COLUMN presentation TEXT NOT NULL DEFAULT ''")
    }
    if(!db.prepare('PRAGMA table_info(accounts)').all().some(col=>col.name==='name')){
      db.exec("ALTER TABLE accounts ADD COLUMN name TEXT NOT NULL DEFAULT ''")
    }
    db.exec("UPDATE accounts SET role='Dentiste' WHERE role='Administrateur'")
    db.exec("UPDATE accounts SET role='Assistant' WHERE role='Accueil'")
    if(!db.prepare('PRAGMA table_info(patients)').all().some(col=>col.name==='address')){
      db.exec("ALTER TABLE patients ADD COLUMN address TEXT NOT NULL DEFAULT ''")
    }
    db.exec('PRAGMA user_version=15')
  })
  function insertPayment({id,amount,method,expectedBalance},author){
    check(Number.isSafeInteger(id)&&Number.isSafeInteger(amount)&&amount>0,'Montant invalide')
    check(['Espèces','MVola','Orange Money','Airtel Money','Virement'].includes(method),'Mode de paiement invalide')
    const invoice=db.prepare(`SELECT i.currency,p.name,
        (SELECT SUM(amount) FROM invoice_lines WHERE invoice=i.id) -
        COALESCE((SELECT SUM(amount) FROM payments WHERE invoice=i.id),0) AS remaining
        FROM invoices i JOIN patients p ON p.id=i.patient WHERE i.id=?`).get(id)
    check(invoice?.currency==='MGA','Facture introuvable ou archivée')
    check(expectedBalance===invoice.remaining,'Le solde a changé. Actualise la liste des factures.')
    check(amount<=invoice.remaining,'Le versement dépasse le solde restant.')
    const balance=invoice.remaining-amount
    const result=db.prepare(`INSERT INTO payments(invoice,amount,method,author,created,name,balance)
        VALUES(?,?,?,?,?,?,?)`).run(id,amount,method,field(author,80),new Date().toISOString(),invoice.name,balance)
    db.prepare('UPDATE invoices SET status=? WHERE id=?').run(balance?'Partielle':'Payée',id)
    return db.prepare('SELECT * FROM payments WHERE id=?').get(result.lastInsertRowid)
  }

  function invoiceList(patient){
    if(patient!==undefined) check(patientExists(patient),'Patient introuvable')
    const rows=db.prepare(`SELECT i.*,p.name,p.address FROM invoices i JOIN patients p ON p.id=i.patient
      ${patient===undefined?'':'WHERE i.patient=?'} ORDER BY i.id DESC`).all(...(patient===undefined?[]:[patient]))
    const lines=db.prepare(`SELECT l.invoice,l.label,l.tooth,l.amount,b.consultation
      FROM invoice_lines l LEFT JOIN billed_acts b ON b.invoice=l.invoice AND b.position=l.position
      ORDER BY l.invoice,l.position`).all()
    const grouped=new Map(rows.map(r=>[r.id,[]]))
    for(const {invoice,consultation,...line} of lines) grouped.get(invoice)?.push(consultation?{...line,consultation}:line)
    const payments=new Map(rows.map(r=>[r.id,[]]))
    for(const p of db.prepare('SELECT * FROM payments ORDER BY id DESC').iterate()) payments.get(p.invoice)?.push(p)
    return rows.map(r=>{
      const list=grouped.get(r.id)
      const total=list.reduce((sum,l)=>sum+l.amount,0)
      const history=payments.get(r.id)
      const paid=r.currency==='EUR'?(r.status==='Payée'?total:0):history.reduce((sum,p)=>sum+p.amount,0)
      return {...r,lines:list,total,paid,balance:total-paid,payments:history}
    })
  }
  function prescriptionList(patient){
    check(patientExists(patient),'Patient introuvable')
    const rows=db.prepare(`SELECT p.*,c.created AS cancelledAt,c.author AS cancelledBy,c.reason AS cancelReason
      FROM prescriptions p LEFT JOIN prescription_cancellations c ON c.prescription=p.id
      WHERE p.patient=? ORDER BY p.id DESC`).all(patient)
    const lines=db.prepare(`SELECT l.prescription,l.drug,l.presentation,l.dosage,l.duration FROM prescription_lines l
      JOIN prescriptions p ON p.id=l.prescription WHERE p.patient=? ORDER BY l.prescription,l.position`).all(patient)
    const grouped=new Map(rows.map(r=>[r.id,[]]))
    for(const {prescription,...line} of lines) grouped.get(prescription).push(line)
    return rows.map(r=>({...r,lines:grouped.get(r.id)}))
  }
  const stock=inventory(db,{transaction,check,field,date})
  return {
    record,
    notifications(includeStock,now=new Date()){
      const day=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
      const minute=now.getHours()*60+now.getMinutes()
      const visits=db.prepare("SELECT COUNT(*) AS n FROM visits WHERE status='Prévu' AND day=? AND start BETWEEN ? AND ?").get(day,minute,minute+60).n
      const unpaid=db.prepare("SELECT COUNT(*) AS n FROM invoices WHERE currency='MGA' AND status!='Payée'").get().n
      return {day,visits,unpaid,...(includeStock?{stock:stock.alerts()}:{})}
    },
    acts,
    consult({patient,previous,allergies,history,notes,plan,teeth=[],device=null},author){
      check(Array.isArray(teeth)&&teeth.length<=validTeeth.size,'Odontogramme invalide')
      const seen=new Set()
      for(const change of teeth){
        check(validTeeth.has(change?.tooth)&&!seen.has(change.tooth),'Numéro de dent invalide ou en double')
        check(dental.states.includes(change.state),'État dentaire invalide')
        seen.add(change.tooth)
      }
      return transaction(()=>{
        check(Number.isSafeInteger(patient)&&db.prepare('SELECT id FROM patients WHERE id=?').get(patient),'Patient introuvable')
        const latest=db.prepare('SELECT id FROM consultations WHERE patient=? ORDER BY id DESC LIMIT 1').get(patient)
        check((latest?.id??0)===previous,'Le dossier a changé. Copie tes notes puis rouvre le dossier.')
        const result=db.prepare('INSERT INTO consultations(patient,author,created,allergies,history,notes,plan) VALUES(?,?,?,?,?,?,?)')
          .run(patient,field(author,80),new Date().toISOString(),field(allergies,500,0),field(history,1500,0),field(notes,3000),field(plan,1500,0))
        const insert=db.prepare('INSERT INTO tooth_events(consultation,tooth,state,care) VALUES(?,?,?,?)')
        for(const {tooth,state,care} of teeth) insert.run(result.lastInsertRowid,tooth,state,field(care,300,0))
        if(device!==null){
          const {type,teeth:positions,done}=device
          check(devices.includes(type)&&typeof done==='boolean','Type ou statut de l’appareil invalide')
          check(Array.isArray(positions)&&positions.length>0&&new Set(positions).size===positions.length,'Sélection dentaire invalide')
          const arch=[...dental.permanent,...dental.primary].find(row=>positions.every(n=>row.includes(n)))
          check(arch,'Sélectionne les dents d’une seule arcade et d’une seule dentition.')
          const ordered=arch.filter(n=>positions.includes(n))
          check(type!=='Prothèse amovible complète'||ordered.length===arch.length,'Sélectionne toute l’arcade pour une prothèse complète.')
          const label=deviceLabel({type,teeth:ordered,done})
          db.prepare('INSERT INTO dental_devices(consultation,type,teeth,done,label) VALUES(?,?,?,?,?)')
            .run(result.lastInsertRowid,type,JSON.stringify(ordered),Number(done),label)
        }
        return record(patient)
      })
    },
    invoices(patient){ return invoiceList(patient) },
    invoice({patient,lines,currency,initialPayment},author){
      check(currency==='MGA','Devise attendue en Ariary. Actualise la fenêtre.')
      check(patientExists(patient),'Patient introuvable')
      check(Array.isArray(lines)&&lines.length>=1&&lines.length<=30,'Facture invalide')
      const clean=lines.map(line=>{
        check(typeof line==='object'&&line!==null,'Acte invalide')
        check(line.tooth===null||line.tooth===undefined||validTeeth.has(line.tooth),'Numéro de dent invalide')
        check(Number.isSafeInteger(line.amount)&&line.amount>=0&&line.amount<=10000000,'Montant invalide')
        check(line.consultation===undefined||Number.isSafeInteger(line.consultation),'Consultation invalide')
        return {label:field(line.label,100),tooth:line.tooth??null,amount:line.amount,consultation:line.consultation}
      })
      check(clean.some(line=>line.amount>0),'Le total doit être positif.')
      return transaction(()=>{
        const result=db.prepare("INSERT INTO invoices(patient,author,created,currency) VALUES(?,?,?,'MGA')")
          .run(patient,field(author,80),new Date().toISOString())
        const insert=db.prepare('INSERT INTO invoice_lines(invoice,position,label,tooth,amount) VALUES(?,?,?,?,?)')
        const link=db.prepare('INSERT INTO billed_acts(consultation,tooth,invoice,position) VALUES(?,?,?,?)')
        const available=clean.some(l=>l.consultation!==undefined)?acts(patient):[]
        const used=new Set()
        clean.forEach((line,i)=>{
          insert.run(result.lastInsertRowid,i,line.label,line.tooth,line.amount)
          if(line.consultation===undefined)return
          const source=available.find(a=>a.consultation===line.consultation&&a.tooth===line.tooth)
          check(source&&!used.has(source),'Acte déjà facturé ou indisponible. Recharge les actes du patient.')
          check(source.label===line.label,'Le libellé ne correspond pas au soin sélectionné.')
          used.add(source)
          link.run(line.consultation,line.tooth??0,result.lastInsertRowid,i)
        })
        if(initialPayment!==undefined){
          check(initialPayment&&typeof initialPayment==='object'&&!Array.isArray(initialPayment),'Versement invalide')
          const {amount,method}=initialPayment
          if(amount!==0){
            const total=clean.reduce((sum,line)=>sum+line.amount,0)
            insertPayment({id:result.lastInsertRowid,amount,method,expectedBalance:total},author)
          }
        }
        return invoiceList(patient)
      })
    },
    payment(data,author){
      return transaction(()=>insertPayment(data,author))
    },
    prescriptions(patient){ return prescriptionList(patient) },
    prescription({patient,lines},author){
      check(patientExists(patient),'Patient introuvable')
      check(Array.isArray(lines)&&lines.length>=1&&lines.length<=10,'Ordonnance invalide')
      const clean=lines.map(line=>{
        check(typeof line==='object'&&line!==null,'Ligne invalide')
        return {drug:field(line.drug,120),presentation:field(line.presentation??'',60,0),dosage:field(line.dosage,120),duration:field(line.duration,60)}
      })
      return transaction(()=>{
        const result=db.prepare('INSERT INTO prescriptions(patient,author,created) VALUES(?,?,?)')
          .run(patient,field(author,80),new Date().toISOString())
        const insert=db.prepare('INSERT INTO prescription_lines(prescription,position,drug,presentation,dosage,duration) VALUES(?,?,?,?,?,?)')
        clean.forEach((line,i)=>insert.run(result.lastInsertRowid,i,line.drug,line.presentation,line.dosage,line.duration))
        return prescriptionList(patient)
      })
    },
    cancelPrescription({id,patient,reason},author,account=null){
      check(patientExists(patient),'Patient introuvable')
      check(Number.isSafeInteger(id),'Ordonnance introuvable')
      check(typeof reason==='string'&&reason.trim()&&reason.length<=300&&!reason.includes('\0'),'Indiquez un motif de 1 à 300 caractères.')
      return transaction(()=>{
        check(db.prepare('SELECT 1 FROM prescriptions WHERE id=? AND patient=?').get(id,patient),'Ordonnance introuvable')
        const result=db.prepare(`INSERT INTO prescription_cancellations(prescription,reason,author,account,created)
          VALUES(?,?,?,?,?) ON CONFLICT(prescription) DO NOTHING`)
          .run(id,reason.trim(),field(author,80),account,new Date().toISOString())
        check(result.changes===1,'Cette ordonnance est déjà annulée.')
        return prescriptionList(patient)
      })
    },
    stock,
    backups: backupRoot?createBackups(db,backupRoot,keys):null,
    accounts: accounts(db),
    finance(month){
      check(typeof month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month),'Mois invalide')
      const start=month+'-01'
      // Dates des paiements en UTC, journée du cabinet à Madagascar (UTC+3).
      const entries=db.prepare(`
        SELECT p.id, date(p.created,'+3 hours') AS day, 'income' AS kind,
          'Facture nº ' || p.invoice AS label, p.method AS category, p.amount,
          p.author, p.created, NULL AS cancelled, NULL AS cancelledBy
        FROM payments p JOIN invoices i ON i.id=p.invoice
        WHERE i.currency='MGA'
          AND p.created>=strftime('%Y-%m-%dT%H:%M:%fZ',:start,'-3 hours')
          AND p.created<strftime('%Y-%m-%dT%H:%M:%fZ',:start,'+1 month','-3 hours')
        UNION ALL
        SELECT id,day,'expense',label,category,amount,author,created,cancelled,cancelledBy
        FROM expenses WHERE day>=:start AND day<date(:start,'+1 month')
        ORDER BY day DESC,created DESC,id DESC
      `).all({start})
      return {month,entries}
    },
    expense({day,amount,label,category},author){
      date(day)
      const now=new Date()
      check(day<=new Date(now.getTime()+10800000).toISOString().slice(0,10),'La date ne peut pas être future.')
      check(Number.isSafeInteger(amount)&&amount>0&&amount<=1000000000,'Montant invalide.')
      check(['Fournitures','Laboratoire','Loyer','Personnel','Entretien','Autre'].includes(category),'Catégorie invalide.')
      const result=db.prepare('INSERT INTO expenses(day,amount,label,category,author,created) VALUES(?,?,?,?,?,?)')
        .run(day,amount,field(label,120),category,field(author,80),now.toISOString())
      return {id:result.lastInsertRowid}
    },
    cancelExpense({id},author){
      check(Number.isSafeInteger(id),'Identifiant invalide.')
      check(db.prepare('UPDATE expenses SET cancelled=?,cancelledBy=? WHERE id=? AND cancelled IS NULL')
        .run(new Date().toISOString(),field(author,80),id).changes,'Dépense introuvable ou déjà annulée.')
      return {id}
    },
    clinic(){
      return db.prepare('SELECT name,address,phone FROM clinic WHERE id=1').get() ?? {name:'Cabinet dentaire',address:'',phone:''}
    },
    saveClinic(data){
      check(data&&typeof data==='object','Données invalides')
      const clean=(value,max,min,message)=>{
        check(typeof value==='string'&&value.trim().length>=min&&value.trim().length<=max,message)
        return value.trim()
      }
      const name=clean(data.name,100,2,'Nom du cabinet invalide')
      const address=clean(data.address??'',300,0,'Adresse trop longue')
      const rawPhone=clean(data.phone??'',30,0,'Téléphone invalide')
      check(validPhone(rawPhone)||rawPhone===db.prepare('SELECT phone FROM clinic WHERE id=1').get()?.phone,'Téléphone invalide. Indiquez 9 chiffres après +261.')
      const phone=formatPhone(rawPhone)
      db.prepare(`INSERT INTO clinic(id,name,address,phone) VALUES(1,?,?,?)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name,address=excluded.address,phone=excluded.phone`).run(name,address,phone)
      return {name,address,phone}
    },
    close: () => db.close(),
    state(day) {
      const patients = db.prepare('SELECT * FROM patients ORDER BY id DESC').all()
      const visits = db.prepare('SELECT v.*,p.name,p.phone FROM visits v JOIN patients p ON v.patient=p.id WHERE day=? ORDER BY start,id').all(date(day))
      const upcoming = db.prepare(`
        SELECT v.*, p.name, p.phone FROM visits v JOIN patients p ON v.patient=p.id
        WHERE day>? AND status='Prévu' ORDER BY day,start LIMIT 4
      `).all(day)
      return {patients, visits, upcoming}
    },
    savePatient(p) {
      const name = field(p.name,100,2)
      const rawPhone=field(p.phone,30,0)
      return transaction(() => {
        const id=p.id??0
        check(Number.isSafeInteger(id)&&id>=0)
        const existing=id?db.prepare('SELECT address,phone FROM patients WHERE id=?').get(id):null
        check(!id||existing,'Patient introuvable')
        check(validPhone(rawPhone)||rawPhone===existing?.phone,'Téléphone invalide. Indiquez 9 chiffres après +261.')
        const phone=formatPhone(rawPhone)
        const address=field(p.address??existing?.address??'',300,0)
        const similar=db.prepare('SELECT phone FROM patients WHERE name=? COLLATE NOCASE AND id<>?').all(name,id)
        check(!similar.some(row=>formatPhone(row.phone)===phone),'Cette fiche existe déjà')
        if(!id)return db.prepare('INSERT INTO patients(name,phone,address) VALUES(?,?,?)').run(name,phone,address).lastInsertRowid
        db.prepare('UPDATE patients SET name=?,phone=?,address=? WHERE id=?').run(name,phone,address,id)
        return id
      })
    },
    book({id=0,patient,day,start,duration,reason}) {
      check(Number.isSafeInteger(id) && id>=0)
      date(day)
      check(Number.isSafeInteger(patient) && db.prepare('SELECT id FROM patients WHERE id=?').get(patient),'Patient introuvable')
      check(Number.isInteger(start) && start>=0 && [15,30,45,60,90,120].includes(duration) && start+duration<=1440,'Horaire invalide')
      return transaction(() => {
        const conflict = db.prepare("SELECT id FROM visits WHERE day=? AND status!='Annulé' AND start<? AND start+duration>? AND id<>?").get(day,start+duration,start,id)
        check(!conflict,'Ce créneau est déjà occupé. Choisis un autre horaire.')
        if(id){
          const result=db.prepare("UPDATE visits SET day=?,start=?,duration=?,reason=? WHERE id=? AND patient=? AND status='Prévu'")
            .run(day,start,duration,field(reason,100),id,patient)
          check(result.changes,'Seul un rendez-vous prévu peut être déplacé.')
          return id
        }
        return db.prepare('INSERT INTO visits(patient,day,start,duration,reason) VALUES(?,?,?,?,?)').run(patient,day,start,duration,field(reason,100)).lastInsertRowid
      })
    },
    status({id,status}) {
      check(Number.isSafeInteger(id) && ['Prévu','En attente','En consultation','Terminé','Annulé'].includes(status))
      check(db.prepare("UPDATE visits SET status=? WHERE id=? AND status!='Annulé'").run(status,id).changes,'Rendez-vous introuvable ou annulé')
    }
  }
}
