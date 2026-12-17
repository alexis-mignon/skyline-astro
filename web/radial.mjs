export const demo=Array.from({length:360},(_,az)=>{
  const peak=(center,width)=>Math.exp(-1*(((az-center+540)%360-180)/width)**2 * 1)
  const angle=9+28*peak(62,30)+43*peak(239,22)+16*peak(343,33)
    +3*Math.sin(az*.17)+2*Math.cos(az*.41)+Math.sin(az*1.3)+(az>=118&&az<=139?25:0)
  return {az,best:{angle}}
})
const rad=a=>(a-90)*Math.PI/180
export function sectors(rays){
  return rays.map((r,i)=>{
    const prev=rays[i-1]?.az??rays.at(-1).az-360
    const next=rays[i+1]?.az??rays[0].az+360
    return {r,start:r.az-Math.min(7.5,(r.az-prev)/2),end:r.az+Math.min(7.5,(next-r.az)/2)}
  })
}
export function radial(c,w,h,rays,az){
  const R=Math.min(w,h)/2-32
  if(R<10)return
  c.translate(w/2,h/2)
  const radius=a=>R*(1-Math.max(0,Math.min(90,a))/90)
  function line(a,r){
    c.lineTo(r*Math.cos(rad(a)),r*Math.sin(rad(a)))
  }
  function arc(r,a,b,color,width){
    c.beginPath()
    c.arc(0,0,r,rad(a),rad(b))
    c.lineWidth=width
    c.strokeStyle=color
    c.stroke()
  }
  c.fillStyle='#885a34'
  c.beginPath()
  c.arc(0,0,R,0,2*Math.PI)
  c.fill()
  let selected
  for(const {r,start,end} of sectors(rays)){
    const a=r.az+((az-r.az+540)%360-180)
    if(a>=start&&a<end)selected=r
    if(r.missing||!r.best)continue
    const edge=radius(r.best.angle)
    c.beginPath()
    c.moveTo(0,0)
    c.arc(0,0,R,rad(start)-.002,rad(end)+.002)
    c.fillStyle='#102236'
    c.fill()
    if(edge<R)arc((edge+R)/2,start-.1,end+.1,r.partial?'#a46736':'#227970',R-edge)
    arc(edge,start-.1,end+.1,'#78ffe1',2)
  }
  c.textAlign='center'
  c.textBaseline='middle'
  for(let a=0;a<360;a+=15){
    c.beginPath()
    line(a,a%45?R-4:0)
    line(a,R)
    c.strokeStyle='#c1e3ff55'
    c.lineWidth=1
    c.stroke()
    if(a%45===0){
      c.font='bold 13px system-ui'
      c.fillStyle='#d7edff'
      c.fillText(['N','NE','E','SE','S','SO','O','NO'][a/45],(R+17)*Math.cos(rad(a)),(R+17)*Math.sin(rad(a)))
    }
  }
  for(let a=0;a<90;a+=15)arc(radius(a),0,360,'#d4ebff55',1)
  c.beginPath()
  c.moveTo(0,0)
  line(az,R)
  c.strokeStyle='#ffc375'
  c.stroke()
  if(selected?.best&&!selected.missing)arc(radius(selected.best.angle),az-1,az+1,'#ffd399',6)
  c.font='12px system-ui'
  for(let a=0;a<=90;a+=30){
    const y=-radius(a)
    c.fillStyle='#102236'
    c.fillRect(-13,y-8,26,16)
    c.fillStyle='#fff'
    c.fillText(a+'°',0,y)
  }
  return selected
}

export function readout(az,ray){
  if(!ray?.best||ray.missing)return az+'° · élévation inconnue'
  const {angle,d}=ray.best
  const distance=Number.isFinite(d)&&d>0
    ? ' à '+(d<1000?Math.round(d)+' m':(d/1000).toLocaleString('fr-FR')+' km')
    : ' · distance inconnue'
  return az+'° · élévation '+angle.toFixed(1).replace('.',',')+'°'+distance+(ray.partial?' (partiel)':'')
}
