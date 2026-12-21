import { DatabaseSync } from 'node:sqlite'
import { accounts } from './auth.mjs'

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
    PRAGMA user_version=2;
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
  return {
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
