// Exécuter avec Playwright installé localement et le site servi sur le port 8000.
// Utilise les services IGN réels, y compris les bandes manquantes du second site.
import {chromium} from 'playwright'
const browser=await chromium.launch()
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true})
 await page.goto('http://127.0.0.1:8000/style.css')
 const result=await page.evaluate(async()=>{
   const origin={lat:45.7578,lon:4.832,height:1.7,km:50}
   let worker
   const restart=()=>{
     worker?.terminate()
     worker=new Worker('./worker.mjs',{type:'module'})
   }
   function run(opts={}){
     return new Promise((resolve,reject)=>{
       const t=performance.now()
       let preview
       worker.onerror=e=>reject(Error(e.message))
       worker.onmessage=({data})=>{
         if(data.error)return reject(Error(data.error))
         preview??=performance.now()-t
         if(data.done===data.total)resolve({elapsedMs:performance.now()-t,preview,...data.stats,
           missing:data.rays.filter(r=>r.partial||r.missing).length,roof:data.roof,
           alt:data.rays.map(r=>r.best?.angle)})
       }
       worker.postMessage({...origin,...opts})
     })
   }
   restart()
   const a=await run()
   const b=await run({radial:true})
   const high=await run({height:3})
   restart()
   const short=await run({km:1.5})
   const fine=await run({bins:3600})
   const nearby=await run({lat:45.7580})
   const diff=a.alt.map((v,i)=>Math.abs(v-b.alt[i]))
   const mae=diff.reduce((s,v)=>s+v,0)/diff.length
   for(const r of [a,b,high,short,fine,nearby])delete r.alt
   return {a,b,high,short,fine,nearby,mae,max:Math.max(...diff)}
 })
 console.log(JSON.stringify(result,null,2))
}finally{await browser.close()}
