import {argon2, randomBytes, randomUUID, timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'

const derive=promisify(argon2)
const hash=(message,nonce)=>derive('argon2id',{message,nonce,parallelism:1,tagLength:32,memory:32768,passes:3})
const columns='id,login,role,active,name'
const minutes=60_000

export class AccessError extends Error {
  constructor(status,message){super(message);this.status=status}
}
function requireAccess(condition,status,message){
  if(!condition) throw new AccessError(status,message)
}
function credentials({login,password}){
  requireAccess(typeof login==='string' && /^[a-z0-9_.-]{3,40}$/i.test(login.trim()),400,'Identifiant invalide. Utilise 3 à 40 lettres sans accent, chiffres, points, tirets ou tirets bas.')
  requireAccess(typeof password==='string' && password.trim().length>=12 && password.length<=128,400,'Choisis un mot de passe de 12 à 128 caractères.')
  return login.trim().toLowerCase()
}

export function accounts(db){
  const first=()=>!db.prepare('SELECT 1 FROM accounts LIMIT 1').get()
  const byId=id=>db.prepare('SELECT '+columns+' FROM accounts WHERE id=? AND active=1').get(id)
  async function create(data,setup=false){
    const login=credentials(data)
    const role=setup?'Dentiste':data.role
    requireAccess(setup||['Dentiste','Assistant'].includes(role),400,'Rôle invalide.')
    const name=typeof data.name==='string'?data.name.trim():''
    requireAccess(name.length<=80,400,'Nom affiché trop long (80 caractères maximum).')
    const salt=randomBytes(16)
    const digest=await hash(data.password,salt)
    const result=db.prepare(`INSERT OR IGNORE INTO accounts(login,role,salt,digest,name)
      SELECT ?,?,?,?,? WHERE ?=0 OR NOT EXISTS(SELECT 1 FROM accounts)`).run(login,role,salt,digest,name,Number(setup))
    requireAccess(result.changes,409,setup?'Le cabinet est déjà configuré. Actualise la page.':'Identifiant déjà utilisé.')
    return byId(result.lastInsertRowid)
  }
  async function verify(data){
    const login=credentials(data)
    const record=db.prepare('SELECT id,salt,digest FROM accounts WHERE login=? AND active=1').get(login)
    const digest=await hash(data.password,record?.salt??randomBytes(16))
    const user=record&&timingSafeEqual(record.digest,digest)&&byId(record.id)
    requireAccess(user,401,'Identifiant ou mot de passe incorrect.')
    return user
  }
  return {
    first,byId,create,verify,
    list:()=>db.prepare('SELECT '+columns+' FROM accounts ORDER BY id').all(),
    toggle({id,active}){
      requireAccess(Number.isSafeInteger(id)&&typeof active==='boolean',400,'Compte invalide.')
      const result=db.prepare('UPDATE accounts SET active=? WHERE id=? AND id<>1').run(Number(active),id)
      requireAccess(result.changes,400,'Compte introuvable ou protégé.')
    },
    rename({id,name}){
      requireAccess(Number.isSafeInteger(id),400,'Compte invalide.')
      const clean=typeof name==='string'?name.trim():''
      requireAccess(clean.length<=80,400,'Nom affiché trop long (80 caractères maximum).')
      requireAccess(db.prepare('UPDATE accounts SET name=? WHERE id=?').run(clean,id).changes,400,'Compte introuvable.')
    }
  }
}

export function sessions(accounts,now=Date.now){
  const tokens=new Map()
  let attempts=[]
  function revoke(id){
    for(const [token,s] of tokens) if(s.id===id) tokens.delete(token)
  }
  function prune(){
    for(const [token,s] of tokens) if(s.expires<=now()) tokens.delete(token)
  }
  return {
    revoke,
    logout:key=>tokens.delete(key),
    async start(data,setup){
      attempts=attempts.filter(t=>t>now()-minutes)
      requireAccess(attempts.length<8,429,'Trop de tentatives. Réessaie dans une minute.')
      attempts.push(now())
      if(setup) requireAccess(accounts.first(),409,'Le cabinet est déjà configuré.')
      const user=setup?await accounts.create(data,true):await accounts.verify(data)
      attempts=[]
      prune()
      const key=randomUUID()
      tokens.set(key,{id:user.id,expires:now()+15*minutes})
      return {key,user}
    },
    current(key,renew=true){
      prune()
      const session=tokens.get(key)
      const user=session&&accounts.byId(session.id)
      requireAccess(user,401,'Connexion requise.')
      if(renew) session.expires=now()+15*minutes
      return user
    }
  }
}
