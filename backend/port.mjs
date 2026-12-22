import {createServer} from 'node:http'
import {once} from 'node:events'

export async function reservePort(port){
  const server=createServer()
  try{
    server.listen(port,'127.0.0.1')
    await once(server,'listening')
    return server
  }catch(error){
    if(error.code!=='EADDRINUSE')throw error
    throw new Error('Le port '+port+' est déjà utilisé. Si e-Nify est ouvert, arrêtez son serveur avec Ctrl+C dans le premier terminal, puis réessayez. Fermer Edge ne suffit pas.',{cause:error})
  }
}
