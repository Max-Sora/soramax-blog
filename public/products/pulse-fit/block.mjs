import {search} from './core.mjs'
self.onmessage=({data:{problem,range}})=>{
  try{
    const start=performance.now()
    const row=search(problem,range)
    self.postMessage({row,ms:performance.now()-start})
  }catch(e){self.postMessage({error:e.message})}
}
