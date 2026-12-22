const dayAt=(time)=>new Date(time+3*3600000).toISOString().slice(0,10)
const key=text=>text.normalize('NFC').toLocaleLowerCase('fr').replace(/\s+/g,' ')

export function inventory(db,{transaction,check,field,date}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS suppliers(
      id INTEGER PRIMARY KEY,name TEXT NOT NULL,slug TEXT UNIQUE NOT NULL,contact TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS products(
      id INTEGER PRIMARY KEY,name TEXT NOT NULL,slug TEXT UNIQUE NOT NULL,unit TEXT NOT NULL,
      threshold INTEGER NOT NULL CHECK(threshold>=0)
    );
    CREATE TABLE IF NOT EXISTS lots(
      id INTEGER PRIMARY KEY,product INTEGER NOT NULL REFERENCES products(id),
      code TEXT NOT NULL,slug TEXT NOT NULL,expiry TEXT,
      supplier INTEGER REFERENCES suppliers(id),UNIQUE(product,slug)
    );
    CREATE TABLE IF NOT EXISTS stock_moves(
      id INTEGER PRIMARY KEY,lot INTEGER NOT NULL REFERENCES lots(id),
      kind TEXT NOT NULL,delta INTEGER NOT NULL CHECK(delta<>0),
      author TEXT NOT NULL,created TEXT NOT NULL,note TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS moves_by_lot ON stock_moves(lot,id);
  `)
  const positive=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000
  const byLot=db.prepare('SELECT COALESCE(SUM(delta),0) AS quantity,MAX(id) AS version FROM stock_moves WHERE lot=?')
  const insert=db.prepare('INSERT INTO stock_moves(lot,kind,delta,author,created,note) VALUES(?,?,?,?,?,?)')
  function move({kind,quantity,product,code,expiry,supplier,lot,version,note=''},author){
    check(['receive','use','discard'].includes(kind)&&positive(quantity),'Mouvement ou quantité invalide.')
    const created=Date.now()
    const day=dayAt(created)
    if(kind==='receive'){
      check(Number.isSafeInteger(product)&&db.prepare('SELECT id FROM products WHERE id=?').get(product),'Article introuvable.')
      const number=field(code,50)
      const until=expiry==null||expiry===''?null:date(expiry)
      check(!until||until>=day,'Ce lot est déjà périmé.')
      const source=supplier??null
      check(source===null||Number.isSafeInteger(source)&&db.prepare('SELECT id FROM suppliers WHERE id=?').get(source),'Fournisseur introuvable.')
      const existing=db.prepare('SELECT * FROM lots WHERE product=? AND slug=?').get(product,key(number))
      if(existing){
        check(existing.expiry===until&&existing.supplier===source,'Le fournisseur ou la péremption diffère du lot existant.')
        lot=existing.id
      }else{
        lot=db.prepare('INSERT INTO lots(product,code,slug,expiry,supplier) VALUES(?,?,?,?,?)')
          .run(product,number,key(number),until,source).lastInsertRowid
      }
    }else{
      const row=Number.isSafeInteger(lot)&&db.prepare('SELECT expiry FROM lots WHERE id=?').get(lot)
      check(row,'Lot introuvable.')
      const current=byLot.get(lot)
      check(version===current.version,'Le lot a changé. Actualise le stock.')
      check(quantity<=current.quantity,'Quantité supérieure au stock du lot.')
      check(kind==='discard'||!row.expiry||row.expiry>=day,'Lot périmé. Seul le retrait est autorisé.')
    }
    insert.run(lot,kind,kind==='receive'?quantity:-quantity,field(author,80),new Date(created).toISOString(),field(note,160,kind==='discard'?1:0))
    return {lot}
  }
  function balances(){
    const time=Date.now(),day=dayAt(time),soon=dayAt(time+30*86400000)
    const products=db.prepare('SELECT id,name,unit,threshold FROM products ORDER BY id DESC').all()
    const index=new Map(products.map(p=>[p.id,{...p,lots:[],available:0}]))
    const lots=db.prepare(`SELECT l.id,l.product,l.code,l.expiry,l.supplier,s.name AS source,
      SUM(m.delta) AS quantity,MAX(m.id) AS version FROM lots l
      JOIN stock_moves m ON m.lot=l.id LEFT JOIN suppliers s ON l.supplier=s.id
      GROUP BY l.id HAVING SUM(m.delta)>0 ORDER BY l.expiry IS NULL,l.expiry,l.id`)
    for(const row of lots.iterate()){
      const p=index.get(row.product)
      const expired=!!row.expiry&&row.expiry<day
      p.lots.push({...row,expired,soon:!!row.expiry&&!expired&&row.expiry<=soon})
      if(!expired)p.available+=row.quantity
    }
    return {day,products:[...index.values()]}
  }
  function snapshot(){
    const suppliers=db.prepare('SELECT id,name,contact FROM suppliers ORDER BY id DESC').all()
    const moves=db.prepare(`SELECT m.*,p.name,p.unit,l.code FROM stock_moves m
      JOIN lots l ON m.lot=l.id JOIN products p ON p.id=l.product ORDER BY m.id DESC LIMIT 100`).all()
    return {...balances(),suppliers,moves}
  }
  return {
    snapshot,
    alerts(){
      const {products}=balances()
      return {
        empty:products.filter(p=>!p.available).length,
        low:products.filter(p=>p.available>0&&p.available<=p.threshold).length,
        soon:products.filter(p=>p.lots.some(l=>l.soon)).length,
        expired:products.filter(p=>p.lots.some(l=>l.expired)).length
      }
    },
    save(data,author){
      return transaction(()=>{
        if(data.kind==='supplier'){
          const name=field(data.name,100)
          const result=db.prepare('INSERT OR IGNORE INTO suppliers(name,slug,contact) VALUES(?,?,?)').run(name,key(name),field(data.contact??'',120,0))
          check(result.changes,'Ce fournisseur existe déjà.')
          return {id:result.lastInsertRowid}
        }
        if(data.kind==='product'||data.kind==='threshold'){
          check(data.threshold===0||positive(data.threshold),'Seuil invalide.')
          if(data.kind==='threshold'){
            check(Number.isSafeInteger(data.product)&&db.prepare('UPDATE products SET threshold=? WHERE id=?').run(data.threshold,data.product).changes,'Article introuvable.')
            return {id:data.product}
          }
          const name=field(data.name,100)
          const result=db.prepare('INSERT OR IGNORE INTO products(name,slug,unit,threshold) VALUES(?,?,?,?)')
            .run(name,key(name),field(data.unit,22),data.threshold)
          check(result.changes,'Cet article existe déjà.')
          return {id:result.lastInsertRowid}
        }
        return move(data,author)
      })
    }
  }
}
