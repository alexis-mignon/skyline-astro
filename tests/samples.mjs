import assert from 'node:assert/strict'
import {plot} from '../web/samples.mjs'

globalThis.devicePixelRatio=1
for(const az of [0,90,180,270,359.5]){
  const labels={},marker=[]
  const ctx=new Proxy({
    fillText:(name,x,y)=>{labels[name]=[x,y]},
    measureText:()=>({width:20}),
    arc:(x,y,r)=>{if(r===5)marker.push([x,y])}
  },{get:(t,k)=>t[k]??(()=>{})})
  const ray={az,best:{d:500}}
  plot({clientWidth:240,getContext:()=>ctx},{o:{km:1},rays:[ray]},'linear',az,ray)
  assert.deepEqual(marker,[[0,-50]])
  if(az%90===0)assert.deepEqual(labels[['N','E','S','O'][az/90]],[0,-111])
}
