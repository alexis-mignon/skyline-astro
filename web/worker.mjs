import {compressDepth} from './depth.mjs'
import {settings,area,levels,extent,intersect,subtract,copyRect} from './sampling.mjs'
import {openCache,entries,read,write,clearCache} from './cache.mjs'
import {dataset,groundURL,rasterURL,download} from './ign.mjs'

let wasm,controller
async function engine(){
  wasm??=await WebAssembly.instantiate(await (await fetch('./pkg/skyline_astro.wasm')).arrayBuffer())
  return wasm.instance.exports
}

async function mosaic(rect,dst,signal,stats){
  let pending=[rect]
  for(const entry of entries()){
    if(!pending.length)break
    const a=entry.rect
    if(!a||entry.dataset!==dataset||a.step!==rect.step||!pending.some(q=>intersect(q,a)))continue
    const src=await read(entry.key)
    if(!src)continue
    stats.hits++
    pending=pending.flatMap(q=>{
      const part=intersect(q,a)
      if(!part)return [q]
      copyRect(src,a,dst,rect,part)
      stats.reused+=area(part)
      return subtract(q,part)
    })
  }
  for(const q of pending){
    const src=await download(rasterURL(q),signal,stats,q)
    copyRect(src,q,dst,rect,q)
    const key=[dataset,q.step,q.l,q.b,q.r-q.l,q.t-q.b].join('/')
    await write(key,src,{dataset,rect:q})
  }
}

export function scan(w,rect,radius,bins,radial=false){
  const ptr=w.scan(rect.l*rect.step,rect.t*rect.step,rect.step,rect.r-rect.l,radius,radial)
  const out=new Float64Array(w.memory.buffer,ptr,bins*9)
  return Array.from({length:bins},(_,i)=>{
    const [angle,d,surface,x,y,step,partial,lat,lon]=out.subarray(i*9,i*9+9)
    return {az:i*360/bins,missing:!d,partial:!!partial,best:d?{angle,d,surface,x,y,step,lat,lon}:null}
  })
}

export async function run(o,signal){
  const w=await engine()
  await openCache()
  const stats={calls:0,hits:0,bytes:0,encoded:0,ms:0,points:0,reused:0,compute:0}
  const key=groundURL(o)
  const site=dataset+'/'+key
  const last=await read(site)
  const max=o.km*1000
  const bins=o.bins??settings.bins
  if(!(max>0&&max<=100000)||!Number.isInteger(bins)||bins<1||bins>36000)throw Error("Paramètres de grille invalides")
  const [x,y,scale]=[0,1,3].map(i=>w.lambert(o.lat,o.lon,i))
  let plan=levels(max)
  if(last){
    const end=last.plan.findIndex(p=>p.radius>=max)
    plan=end>=0?last.plan.slice(0,end+1):[...last.plan,...plan.filter(p=>p.radius>last.plan.at(-1).radius)]
  }
  let ground=await read(key)
  if(ground===undefined){
    ground=await download(key,signal,stats)
    await write(key,ground)
  }else stats.hits++
  w.begin(o.lat,o.lon,ground,o.height,bins)
  const rasters=[]
  let roof=false,unknownGroundCell=false
  for(const level of plan){
    const rect=extent(x,y,scale,level,o.aligned)
    const n=rect.r-rect.l
    const step=rect.step
    if(n>5010||area(rect)*8+settings.memory/2>settings.memory)throw Error('Limite de taille du raster')
    const startCalls=stats.calls
    const ptr=w.buffer(n*n)
    const pixels=new Float32Array(w.memory.buffer,ptr,n*n)
    await mosaic(rect,pixels,signal,stats)
    if(!rasters.length){
      const z=pixels[(rect.t-1-Math.floor(y/step))*n+Math.floor(x/step)-rect.l]
      unknownGroundCell=!Number.isFinite(z)||z< -1000||z>=10000
      roof=!unknownGroundCell&&z>ground+o.height
    }
    const start=performance.now()
    const rays=scan(w,rect,max,bins,o.radial)
    const depth=compressDepth(w,bins)
    stats.compute+=performance.now()-start
    stats.points+=n*n
    stats.memory=w.memory.buffer.byteLength
    stats.cache=entries().reduce((s,e)=>s+e.size,0)
    const radius=Math.min(max,level.radius)
    rasters.push({radius,step,n,bbox:[rect.l,rect.b,rect.r,rect.t].map(v=>v*step),calls:stats.calls-startCalls})
    if(rasters.length===plan.length&&(!last||max>last.plan.at(-1).radius))await write(site,{plan})
    postMessage({version:1,o,ground,depth,stats,roof,unknownGroundCell,rasters,rays,radius,done:rasters.length,total:plan.length,
      scales:rasters.map(r=>[r.radius,r.step])})
  }

}

if(typeof self!=='undefined'&&typeof document==='undefined')self.onmessage=async({data})=>{
  try{
    if(!data)return controller?.abort()
    if(data.clear){await clearCache();postMessage({cleared:true});return}
    controller=new AbortController()
    await run(data,controller.signal)
  }catch(e){postMessage({error:e.message})}
}
