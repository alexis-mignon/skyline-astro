import assert from 'node:assert/strict'
import {project,offset,cylinder} from '../web/cylinder.mjs'
import {demo} from '../web/radial.mjs'
assert.equal(offset(1,359),2)
assert.equal(offset(359,1),-2)
assert(Math.abs(project(135,45,45)[2]-1)<1e-12)
assert.equal(project(135,0,45)[0],1)
for(const heading of [0,60,180,359]){
  const dots=[]
  const ctx=new Proxy({
    arc:(x,y,r)=>dots.push({x,y,r}),
    createLinearGradient:()=>({addColorStop(){}})
  },{get:(t,k)=>t[k]??(()=>{})})
  for(const inside of [false,true]){
    cylinder(ctx,600,440,demo,heading,inside,{az:heading,alt:5,track:[]})
    assert.equal(dots.findLast(p=>p.r===5).x,300)
  }
}
