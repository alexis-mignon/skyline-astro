import assert from 'node:assert/strict'
import {compressDepth,depthAt,validDepth,depthColor} from '../web/depth.mjs'
const values=new Float32Array([2,2,2,50,Infinity,4,4,Infinity,Infinity,Infinity])
const depth=compressDepth({memory:values,depth_rows:()=>5,depth_ptr:()=>0},2)
assert.deepEqual(depth.columns,[[2,2,3,50],[1,4]])
assert(validDepth(JSON.parse(JSON.stringify(depth)),2))
assert.equal(depthAt(depth,0,0),2)
assert.equal(depthAt(depth,0,45),50)
assert.equal(depthAt(depth,0,90),null)
assert.equal(depthAt(depth,1,-45),4)
assert(!validDepth({rows:5,columns:[[4,2,3,50]]},1))
assert.notEqual(depthColor(5),depthColor(5000))
