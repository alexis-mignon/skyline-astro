import assert from 'node:assert/strict'
import {eyeHeight} from '../web/height.mjs'
assert.equal(eyeHeight(0,3,1.7),1.7)
assert.equal(eyeHeight(3,3,1.7),10.7)
assert.equal(eyeHeight(2,2.8,1.5),7.1)
assert(Number.isNaN(eyeHeight(1.5,3,1.7)))
assert(Number.isNaN(eyeHeight(1,0,1.7)))
