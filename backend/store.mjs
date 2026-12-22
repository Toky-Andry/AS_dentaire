import { DatabaseSync } from 'node:sqlite'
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
export function openStore(file) {
  const db = new DatabaseSync(file)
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
      salt BLOB NOT NULL, digest BLOB NOT NULL, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS consultations (
      id INTEGER PRIMARY KEY, patient INTEGER NOT NULL REFERENCES patients(id),
      author TEXT NOT NULL, created TEXT NOT NULL, allergies TEXT NOT NULL,
      history TEXT NOT NULL, notes TEXT NOT NULL, plan TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS patient_notes ON consultations(patient,id);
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
    CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY, patient INTEGER NOT NULL REFERENCES patients(id),
      author TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS patient_prescriptions ON prescriptions(patient,id);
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
    return entries.map(entry=>({...entry,teeth:grouped.get(entry.id)}))
  }
  function patientExists(patient){
    return Number.isSafeInteger(patient)&&!!db.prepare('SELECT id FROM patients WHERE id=?').get(patient)
  }
  transaction(()=>{
    if(!db.prepare('PRAGMA table_info(invoices)').all().some(col=>col.name==='currency')){
      db.exec("ALTER TABLE invoices ADD COLUMN currency TEXT NOT NULL DEFAULT 'EUR'")
    }
    db.exec('PRAGMA user_version=6')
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
        VALUES(?,?,?,?,?,?,?)`).run(id,amount,method,field(author,40),new Date().toISOString(),invoice.name,balance)
    db.prepare('UPDATE invoices SET status=? WHERE id=?').run(balance?'Partielle':'Payée',id)
    return db.prepare('SELECT * FROM payments WHERE id=?').get(result.lastInsertRowid)
  }

  function invoiceList(patient){
    if(patient!==undefined) check(patientExists(patient),'Patient introuvable')
    const rows=db.prepare(`SELECT i.*,p.name FROM invoices i JOIN patients p ON p.id=i.patient
      ${patient===undefined?'':'WHERE i.patient=?'} ORDER BY i.id DESC`).all(...(patient===undefined?[]:[patient]))
    const lines=db.prepare('SELECT invoice,label,tooth,amount FROM invoice_lines ORDER BY invoice,position').all()
    const grouped=new Map(rows.map(r=>[r.id,[]]))
    for(const {invoice,...line} of lines) grouped.get(invoice)?.push(line)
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
    const rows=db.prepare('SELECT * FROM prescriptions WHERE patient=? ORDER BY id DESC').all(patient)
    const lines=db.prepare(`SELECT l.prescription,l.drug,l.dosage,l.duration FROM prescription_lines l
      JOIN prescriptions p ON p.id=l.prescription WHERE p.patient=? ORDER BY l.prescription,l.position`).all(patient)
    const grouped=new Map(rows.map(r=>[r.id,[]]))
    for(const {prescription,...line} of lines) grouped.get(prescription).push(line)
    return rows.map(r=>({...r,lines:grouped.get(r.id)}))
  }
  return {
    record,
    consult({patient,previous,allergies,history,notes,plan,teeth=[]},author){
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
          .run(patient,field(author,40),new Date().toISOString(),field(allergies,500,0),field(history,1500,0),field(notes,3000),field(plan,1500,0))
        const insert=db.prepare('INSERT INTO tooth_events(consultation,tooth,state,care) VALUES(?,?,?,?)')
        for(const {tooth,state,care} of teeth) insert.run(result.lastInsertRowid,tooth,state,field(care,300,0))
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
        return {label:field(line.label,100),tooth:line.tooth??null,amount:line.amount}
      })
      check(clean.some(line=>line.amount>0),'Le total doit être positif.')
      return transaction(()=>{
        const result=db.prepare("INSERT INTO invoices(patient,author,created,currency) VALUES(?,?,?,'MGA')")
          .run(patient,field(author,40),new Date().toISOString())
        const insert=db.prepare('INSERT INTO invoice_lines(invoice,position,label,tooth,amount) VALUES(?,?,?,?,?)')
        clean.forEach((line,i)=>insert.run(result.lastInsertRowid,i,line.label,line.tooth,line.amount))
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
        return {drug:field(line.drug,120),dosage:field(line.dosage,120),duration:field(line.duration,60)}
      })
      return transaction(()=>{
        const result=db.prepare('INSERT INTO prescriptions(patient,author,created) VALUES(?,?,?)')
          .run(patient,field(author,40),new Date().toISOString())
        const insert=db.prepare('INSERT INTO prescription_lines(prescription,position,drug,dosage,duration) VALUES(?,?,?,?,?)')
        clean.forEach((line,i)=>insert.run(result.lastInsertRowid,i,line.drug,line.dosage,line.duration))
        return prescriptionList(patient)
      })
    },
    accounts: accounts(db),
    close: () => db.close(),
    state(day) {
      const patients = db.prepare('SELECT * FROM patients ORDER BY name COLLATE NOCASE').all()
      const visits = db.prepare('SELECT v.*,p.name,p.phone FROM visits v JOIN patients p ON v.patient=p.id WHERE day=? ORDER BY start,id').all(date(day))
      const upcoming = db.prepare(`
        SELECT v.*, p.name, p.phone FROM visits v JOIN patients p ON v.patient=p.id
        WHERE day>? AND status='Prévu' ORDER BY day,start LIMIT 4
      `).all(day)
      return {patients, visits, upcoming}
    },
    savePatient(p) {
      const name = field(p.name,100,2)
      const phone = field(p.phone,24,0)
      check(!phone || (/^\+?[\d ()-]+$/.test(phone) && phone.replace(/\D/g,'').length >= 6),'Téléphone invalide')
      return transaction(() => {
        const id = p.id ?? 0
        check(Number.isSafeInteger(id) && id >= 0)
        check(!db.prepare('SELECT id FROM patients WHERE name=? COLLATE NOCASE AND phone=? AND id<>?').get(name,phone,id),'Cette fiche existe déjà')
        if (!id) return db.prepare('INSERT INTO patients(name,phone) VALUES(?,?)').run(name,phone).lastInsertRowid
        check(db.prepare('UPDATE patients SET name=?,phone=? WHERE id=?').run(name,phone,id).changes)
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
