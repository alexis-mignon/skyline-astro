import {settings,area} from './sampling.mjs'
export const layer='IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93'
export const dataset=[layer,'EPSG:2154',settings.version].join('/')
export function groundURL(o){
  return 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?'+new URLSearchParams({
    resource:'ign_lidar_hd_mnt_multi_wld',lon:o.lon,lat:o.lat,measures:false,indent:false,zonly:true})
}
export function rasterURL(q){
  const bbox=[q.l,q.b,q.r,q.t].map(v=>(v*q.step).toFixed(6)).join(',')
  return 'https://data.geopf.fr/wms-r?'+new URLSearchParams({
    SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',LAYERS:layer,STYLES:'',CRS:'EPSG:2154',
    BBOX:bbox,WIDTH:q.r-q.l,HEIGHT:q.t-q.b,FORMAT:'image/x-bil;bits=32'})
}
export function retryDelay(value){
  if(!value)return 5000
  return Math.max(1000,(isFinite(value)?Number(value)*1000:Date.parse(value)-Date.now())||5000)
}
let next=0
export async function download(url,signal,s,q){
  for(let i=0;i<3;i++){
    if(s.calls>=settings.requests||s.bytes+(q?4*area(q):128)>settings.download)throw Error('Budget IGN atteint')
    const pause=next-performance.now()
    if(pause>0)await new Promise(r=>setTimeout(r,pause))
    signal.throwIfAborted()
    const start=performance.now()
    next=start+1000/settings.rate
    s.calls++
    try{
      const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(settings.timeout)])})
      if(response.status===429)next=performance.now()+retryDelay(response.headers.get('Retry-After'))
      if(!response.ok)throw Error('IGN HTTP '+response.status)
      const data=await response.arrayBuffer()
      s.bytes+=data.byteLength
      s.encoded+=Number(response.headers.get('content-length'))||0
      if(q){
        if(!response.headers.get('content-type')?.includes('image/x-bil')||data.byteLength!==4*area(q))
          throw Error('MNS BIL32 invalide ou exception WMS')
        return new Float32Array(data)
      }
      const rows=JSON.parse(new TextDecoder().decode(data)).elevations
      const z=rows?.[0]
      if(rows?.length!==1||!Number.isFinite(z)||z<=-1000||z>10000)throw Error('MNT ponctuel indisponible')
      return z
    }catch(e){
      if(signal.aborted||i===2||!(e instanceof TypeError||e.name==='TimeoutError'||/HTTP (429|5)/.test(e.message)))throw e
      next=Math.max(next,performance.now()+1000*2**i)
    }finally{s.ms+=performance.now()-start}
  }
}
