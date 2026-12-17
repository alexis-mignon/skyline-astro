import {readFileSync} from 'node:fs'
import {levels,extent,intersect,area,subtract} from '../web/sampling.mjs'
const w=(await WebAssembly.instantiate(readFileSync('web/pkg/skyline_astro.wasm'))).instance.exports
for(const aligned of [false,true]){
 let first=0,extra=0,calls=0
 for(const level of levels(50000)){
   const box=lat=>extent(...[0,1,3].map(i=>w.lambert(lat,4.832,i)),level,aligned)
   const a=box(45.7578),b=box(45.7580)
   first+=area(a)
   const q=intersect(a,b)
   const missing=q?subtract(b,q):[b]
   calls+=missing.length
   extra+=missing.reduce((s,p)=>s+area(p),0)
 }
 console.log({aligned,firstBytes:4*first,extraBytes:4*extra,calls})
}
