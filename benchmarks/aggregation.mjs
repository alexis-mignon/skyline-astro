// Arguments: BIL32 natif, BIL32 à 2 m, BIL32 à 4 m puis JSON elevationLine archivé facultatif.
// Les trois images couvrent la même emprise Lambert-93 [842145,6518979,842645,6519479].
import {readFileSync as read} from 'node:fs'
import {scan} from '../web/worker.mjs'
const w=(await WebAssembly.instantiate(read('web/pkg/skyline_astro.wasm'))).instance.exports
const load=path=>{const b=read(path);return new Float32Array(b.buffer,b.byteOffset,b.byteLength/4)}
const [, ,input,x4,x8,profile]=process.argv
const native=load(input)
const ground=Number(process.env.MNT)
if(!Number.isFinite(ground)||ground<=-1000)throw Error('MNT ponctuel requis via la variable MNT')
function horizon(data,n){
  const step=500/n
  w.begin(45.7578,4.832,ground,1.7,720)
  const ptr=w.buffer(n*n)
  new Float32Array(w.memory.buffer,ptr,n*n).set(data)
  return scan(w,{step,l:842145/step,t:6519479/step,r:842645/step},200,720).map(r=>r.best.angle)
}
const ref=horizon(native,1000)
const mae=(a,b)=>a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)/a.length
for(const [file,f] of [[x4,4],[x8,8]]){
 const n=1000/f,actual=load(file)
 const means=[],peaks=[],nearest=[]
 if(native.length!==1e6||actual.length!==n*n)throw Error('Dimensions incohérentes')
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   const start=j*f*1000+i*f
   let sum=0,peak=-Infinity
   for(let y=0;y<f;y++)for(let x=0;x<f;x++){
     const v=native[start+y*1000+x]
     sum+=v
     peak=Math.max(peak,v)
   }
   means.push(sum/f**2)
   peaks.push(peak)
   nearest.push(native[start+(f/2)*1001])
 }
 const angles=horizon(actual,n)
 console.log({step:f/2,mean:mae(actual,means),max:mae(actual,peaks),nearest:mae(actual,nearest),
   horizon:mae(angles,ref),meanHorizon:mae(angles,horizon(means,n)),maxHorizon:mae(angles,horizon(peaks,n))})
}
if(profile){
 const line=JSON.parse(read(profile)).elevations
 for(const bearing of [0,180]){
   let max=-90
   for(const p of line){
     const args=[45.7578,4.832,p.lat,p.lon]
     const d=w.inverse_component(...args,0)
     if(d<0.1||d>200||Math.abs(w.delta(w.inverse_component(...args,1),bearing))>0.5)continue
     const z=p.measures.find(m=>m.title.includes('MNS')&&m.z> -1000)?.z
     if(Number.isFinite(z))max=Math.max(max,w.angle(d,z,ground+1.7))
   }
   console.log({bearing,line:max,raster:ref[bearing*2]})
 }
}
