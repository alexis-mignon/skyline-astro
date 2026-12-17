import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {levels,extent,intersect,subtract,area,settings} from '../web/sampling.mjs'
import {download,retryDelay,groundURL,rasterURL} from '../web/ign.mjs'
import {run,scan} from '../web/worker.mjs'
import {clearCache,entries} from '../web/cache.mjs'
import {visibility,sky} from '../web/sky.mjs'
import {distanceRatio} from '../web/samples.mjs'

const bytes=await readFile('web/pkg/skyline_astro.wasm')
const w=(await WebAssembly.instantiate(bytes)).instance.exports
const o={lat:45.0,lon:6.0,height:1.7,km:50}
assert.deepEqual(levels(50000).map(l=>l.step),[.5,2,8,32,100])
assert.equal(levels(100).length,1)
assert.equal(levels(64000).at(-1).step,128)
assert.equal(levels(50000).reduce((s,l)=>s+4*area(extent(0,0,1,l)),0),20e6)
assert.equal(distanceRatio(10,10,'log'),1)
const a=extent(0,0,1,levels(250)[0]),b=extent(2,5,1,levels(250)[0])
const q=intersect(a,b)
assert.equal(area(q)+subtract(a,q).reduce((s,v)=>s+area(v),0),area(a))
assert.notEqual(rasterURL(a),rasterURL(b))
assert.equal(groundURL(o),groundURL({...o,height:5}))
assert.equal(retryDelay('3'),3000)
const s={calls:0,ms:0,bytes:0,encoded:0}
const signal=new AbortController().signal
settings.rate=1e6
globalThis.fetch=async()=>new Response('',{status:403})
await assert.rejects(download('x',signal,s),/403/)
await assert.rejects(download('x',AbortSignal.abort(),s),{name:'AbortError'})
globalThis.fetch=async()=>Response.json({elevations:[-9999]})
await assert.rejects(download('x',signal,s),/MNT/)
await assert.rejects(download('x',signal,s,a),/BIL32/)

const frames=[]
globalThis.postMessage=p=>frames.push(structuredClone(p))
globalThis.fetch=async url=>{
  if(url.startsWith('.'))return new Response(bytes)
  const params=new URL(url).searchParams
  if(url.includes('elevation.json')){
    assert.equal(params.get('resource'),'ign_lidar_hd_mnt_multi_wld')
    assert.equal(params.get('zonly'),'true')
    return Response.json({elevations:[100]})
  }
  assert.match(params.get('LAYERS'),/_MNS_/)
  const n=Number(params.get('WIDTH')),m=Number(params.get('HEIGHT'))
  const pix=new Float32Array(n*m).fill(100)
  if(n===1000&&m===1000){
    // A ridge on the southern side of each grid and an isolated eastern peak.
    pix.fill(120,900*n,901*n)
    pix[500*n+750]=140
  }
  return new Response(pix,{headers:{'Content-Type':'image/x-bil;bits=32'}})
}
await run(o,signal)
assert.equal(frames.length,5)
assert.equal(frames[0].radius,250)
assert.equal(frames.at(-1).stats.calls,6)
assert.equal(frames.at(-1).stats.bytes-frames[0].stats.bytes,16e6)
for(const [i,p] of frames.entries()){
  assert.equal(p.rays.length,720)
  if(i)assert(p.rays.every((r,j)=>r.best.angle>=frames[i-1].rays[j].best.angle))
}
assert(frames[0].rays[364].best.angle>4)
const peak=frames[0].rays.find(r=>r.best.surface===140)
assert(peak.az>91&&peak.az<93)
await run({...o,height:3},signal)
assert.equal(frames.at(-1).stats.calls,0)
assert(frames.at(-1).rays.find(r=>r.az===peak.az).best.angle<peak.best.angle)
await run({...o,km:1.5,bins:360},signal)
assert.equal(frames.at(-1).stats.calls,0)
assert(frames.at(-1).rays.every(r=>r.best.d<=1500))
await run({...o,lat:45.0002},signal)
assert(frames.at(-1).stats.reused>4.9e6)
assert(frames.at(-1).stats.bytes<300000)
await clearCache()
assert.equal(entries().length,0)
await run({...o,km:0.25},signal)
await run({...o,km:1},signal)
assert.equal(frames.at(-1).stats.calls,1)

// Flat ground, missing and narrow structure, near-north wrap and no-data.
const grid=extent(w.lambert(o.lat,o.lon,0),w.lambert(o.lat,o.lon,1),1,{radius:50,step:0.5})
function scene(radial){
  w.begin(o.lat,o.lon,100,1.7,360)
  const ptr=w.buffer(40000)
  const values=new Float32Array(w.memory.buffer,ptr,40000).fill(100)
  values[100*200+150]=-9999
  values[50*200+98]=140
  return scan(w,grid,50,360,radial)
}
for(const radial of [false,true]){
 const rays=scene(radial)
 assert(rays[180].best.angle<0)
 assert(rays.some(r=>r.best.angle>40))
 if(!radial)assert(rays.some(r=>r.partial))
}
const rays=[{best:{angle:10}}]
assert.equal(visibility(w,{az_deg:0,alt_deg:12},rays,true).margin,2)
assert.equal(visibility(w,{az_deg:0,alt_deg:5},rays,true).margin,-5)
assert.equal(visibility(w,{az_deg:0,alt_deg:5},rays,false).margin,undefined)
const input={o,ground:100,seconds:Date.UTC(2025,2,20,12)/1000,rays,complete:true}
for(const index of [0,1,2,3,4,5,6,7,8,9,116]){
 const obj=sky(w,{...input,index})
 assert(Number.isFinite(obj.alt)&&obj.az>=0&&obj.az<360)
 assert.equal(obj.track.length,73)
 assert(Math.abs(obj.track[36].alt-obj.alt)<0.01)
 if(!index)assert(obj.alt>43&&obj.alt<46)
}
