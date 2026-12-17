import {settings} from './sampling.mjs'
let wasm,cache
export function visibility(w,body,rays,complete){
  const ray=rays[Math.round(body.az_deg*rays.length/360)%rays.length]
  if(!complete||!ray?.best||ray.missing||ray.partial)return {label:'Visibilité indéterminée'}
  const margin=w.clearance(body.alt_deg,ray.best.angle)
  return {margin,label:Math.abs(margin)<=settings.uncertainty?'Proche de l’horizon · incertain':
    margin>0?'Visibilité estimée':'Masqué selon le MNS'}
}
export function sky(w,{o,ground,seconds,index,rays,complete}){
  const args=[seconds,o.lat,o.lon,ground+o.height]
  const key=args.join('/')
  const decode=ptr=>JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer,ptr,w.sky_size())))
  if(cache?.key!==key)cache={key,bodies:decode(w.sky(...args)).bodies}
  const b=cache.bodies[index]
  const track=index<9?
    decode(w.body_track(index,o.lat,o.lon,args[3],seconds-10800,300,73))
      .map(p=>({alt:w.geometric(p.alt),az:p.az})):
    Array.from({length:73},(_,j)=>{
      const args=[b.ra_deg,b.dec_deg,o.lat,o.lon,seconds+(j-36)*300]
      return {alt:w.star_track(...args,0),az:w.star_track(...args,1)}
    })
  return {names:cache.bodies.map(b=>b.name),alt:b.alt_deg,az:b.az_deg,track,...visibility(w,b,rays,complete)}
}
if(typeof self!=='undefined'&&typeof document==='undefined')self.onmessage=async({data})=>{
  try{
    wasm??=WebAssembly.instantiate(await (await fetch('./pkg/skyline_astro.wasm')).arrayBuffer())
    postMessage({id:data.id,...sky((await wasm).instance.exports,data)})
  }catch(e){postMessage({id:data.id,error:e.message})}
}
