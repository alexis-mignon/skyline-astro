import {settings} from './sampling.mjs'
const memory=new Map()
const db=new Promise(resolve=>{
  const req=indexedDB.open('skyline-mns',1)
  req.onupgradeneeded=()=>{
    req.result.createObjectStore('index')
    req.result.createObjectStore('values')
  }
  req.onsuccess=()=>resolve(req.result)
  req.onerror=req.onblocked=()=>resolve(null)
}).catch(()=>null)

async function transaction(fn){
  const conn=await db
  if(!conn)return
  return new Promise(resolve=>{
    const tx=conn.transaction(['index','values'],'readwrite')
    const req=fn(tx.objectStore('index'),tx.objectStore('values'))
    tx.oncomplete=()=>resolve(req?.result)
    tx.onabort=()=>resolve()
  }).catch(()=>undefined)
}
const index=new Map()
export async function openCache(){
  const rows=await transaction(i=>i.getAll())??[]
  for(const entry of rows)if(!index.has(entry.key))index.set(entry.key,entry)
  for(const e of index.values())if(Date.now()-e.time>7*86400000)await remove(e.key)
}
export function entries(){
  return [...index.values()].sort((a,b)=>b.used-a.used)
}
async function remove(key){
  index.delete(key)
  memory.delete(key)
  await transaction((i,v)=>{i.delete(key);v.delete(key)})
}
function retain(key,value){
  memory.delete(key)
  memory.set(key,value)
  let size=0
  for(const [k,v] of [...memory].reverse()){
    size+=v.byteLength??8
    if(size>settings.memory/2)memory.delete(k)
  }
}
export async function read(key){
  const e=index.get(key)
  if(!e)return
  const data=memory.get(key)??await transaction((_,v)=>v.get(key))
  if(data===undefined){await remove(key);return}
  e.used=Date.now()
  retain(key,data)
  await transaction(i=>i.put(e,key))
  return data
}
export async function write(key,data,meta={}){
  const now=Date.now()
  const e={key,time:now,used:now,size:data.byteLength??8,...meta}
  index.set(key,e)
  retain(key,data)
  await transaction((i,v)=>{i.put(e,key);v.put(data,key)})
  const all=entries()
  let size=all.reduce((s,row)=>s+row.size,0)
  while(size>settings.cache&&all.length){
    const row=all.pop()
    size-=row.size
    await remove(row.key)
  }
}
export async function clearCache(){
  index.clear()
  memory.clear()
  await transaction((i,v)=>{i.clear();v.clear()})
}
