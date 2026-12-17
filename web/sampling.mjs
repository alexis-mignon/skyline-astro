export const settings={
  native:0.5,width:1000,factor:4,bins:720,angularTarget:null,
  download:40e6,memory:64e6,requests:24,cache:120e6,version:'lidar-v1',
  rate:4,timeout:45000,uncertainty:0.2
}
export function levels(max,c=settings){
  const out=[]
  const width=c.angularTarget?Math.max(c.width,Math.ceil(2/c.angularTarget)):c.width
  for(let r=width*c.native/2;;r*=c.factor){
    const radius=Math.min(max,r)
    out.push({radius,step:Math.max(c.native,2*radius/width)})
    if(radius===max)return out
  }
}

// Rectangles use integer pixel edges, x east and y north.
export function extent(x,y,scale,{radius,step},aligned=false){
  const half=Math.ceil(radius*Math.max(1,scale)/step-1e-8)
  const l=Math.round(x/step)-half,b=Math.round(y/step)-half
  const side=2*half
  if(!aligned)return {l,b,r:l+side,t:b+side,step}
  const tile=250
  const left=Math.floor(l/tile)*tile,bottom=Math.floor(b/tile)*tile
  const size=Math.max(Math.ceil((l+side-left)/tile),Math.ceil((b+side-bottom)/tile))*tile
  return {l:left,b:bottom,r:left+size,t:bottom+size,step}
}
export const area=q=>(q.r-q.l)*(q.t-q.b)
export function intersect(a,b){
  const q={l:Math.max(a.l,b.l),r:Math.min(a.r,b.r),b:Math.max(a.b,b.b),t:Math.min(a.t,b.t),step:a.step}
  return q.l<q.r&&q.b<q.t?q:null
}
export function subtract(a,q){
  return [{...a,r:q.l},{...a,l:q.r},{...q,t:a.t,b:q.t},{...q,b:a.b,t:q.b}].filter(p=>area(p)>0)
}
export function copyRect(src,a,dst,b,q){
  const w=q.r-q.l
  for(let y=q.b;y<q.t;y++){
    const i=(a.t-1-y)*(a.r-a.l)+q.l-a.l
    dst.set(src.subarray(i,i+w),(b.t-1-y)*(b.r-b.l)+q.l-b.l)
  }
}
