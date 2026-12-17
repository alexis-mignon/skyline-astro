import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const html=readFileSync('web/index.html','utf8')
for(const field of ['lat','lon']){
  const input=html.match(new RegExp('<input[^>]*name="'+field+'"[^>]*>'))?.[0]
  assert(input?.includes('required'))
  assert(!input.includes('value='))
}
assert(!readFileSync('web/app.mjs','utf8').includes('form.requestSubmit('))
