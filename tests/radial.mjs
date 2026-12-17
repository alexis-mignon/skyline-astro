import assert from 'node:assert/strict'
import {demo,radial,sectors,readout} from '../web/radial.mjs'
const ctx=new Proxy({},{get:()=>()=>{}})
for(let a=0;a<360;a++){
  assert.equal(radial(ctx,500,500,demo,a),demo[a])
  assert(Number.isFinite(demo[a].best.angle))
}
assert.equal(sectors([{az:0},{az:10},{az:356}])[0].start,-2)
assert.equal(radial(ctx,300,300,[{az:0}],180),undefined)
assert.equal(readout(90,{best:{angle:12.3,d:113}}),'90° · élévation 12,3° à 113 m')
assert.equal(readout(0,{best:{angle:5,d:1250},partial:true}),'0° · élévation 5,0° à 1,25 km (partiel)')
assert.equal(readout(10,{best:{angle:1,d:4},missing:true}),'10° · élévation inconnue')
