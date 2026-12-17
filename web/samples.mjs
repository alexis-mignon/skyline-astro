export function distanceRatio(d,max,mode){
  return mode==='log'?Math.log1p(d)/Math.log1p(max):d/max
}

export function plot(canvas,profile,mode,az,selected){
  const size=canvas.clientWidth
  if(size<80)return ''
  const ratio=devicePixelRatio
  canvas.width=canvas.height=Math.round(size*ratio)
  const c=canvas.getContext('2d')
  c.scale(ratio,ratio)
  c.translate(size/2,size/2)
  const R=size/2-20
  const max=(profile?.o.km??50)*1000
  const radius=d=>R*distanceRatio(d,max,mode)
  const rings=mode==='log'?[10,100,1000,10000].filter(d=>radius(d)<R-15):[max/4,max/2,max*.75]
  rings.push(max)
  c.lineWidth=1
  c.strokeStyle='#40566b'
  for(const d of rings){
    c.beginPath()
    c.arc(0,0,radius(d),0,2*Math.PI)
    c.stroke()
  }
  c.textAlign='center'
  c.textBaseline='middle'
  c.font='bold 12px system-ui'
  c.fillStyle='#cee1ef'
  const angle=a=>(a-az)*Math.PI/180
  for(const [i,name] of ['N','E','S','O'].entries()){
    const x=Math.sin(angle(i*90)),y=-Math.cos(angle(i*90))
    c.fillText(name,x*(R+11),y*(R+11))
  }
  const colors={ign:'#69e4ce',cache:'#b69aff',error:'#ffac70'}
  let count=0
  for(const ray of profile?.rays??[]){
    if(!ray.best||!Number.isFinite(ray.best.d)||ray.best.d<0)continue
    const a=angle(ray.az),r=radius(ray.best.d)
    c.fillStyle=ray.partial?colors.error:colors.ign
    c.fillRect(r*Math.sin(a)-1,-r*Math.cos(a)-1,2,2)
    count++
  }
  for(const {angles,ds,source} of profile?.lots??[]){
    c.fillStyle=colors[source]
    for(const a of angles){
      const theta=angle(a)
      for(const d of ds){
        const r=radius(d)
        c.fillRect(r*Math.sin(theta)-.8,-r*Math.cos(theta)-.8,1.6,1.6)
        count++
      }
    }
  }
  c.fillStyle='white'
  c.beginPath()
  c.arc(0,0,3,0,2*Math.PI)
  c.fill()
  c.font='11px system-ui'
  for(const d of rings){
    const label=d>=1000?Number((d/1000).toFixed(2))+' km':Math.round(d)+' m'
    const y=radius(d)
    const width=c.measureText(label).width+5
    c.fillStyle='#091a29'
    c.fillRect(-width/2,y-6,width,12)
    c.fillStyle='#d2e7fa'
    c.fillText(label,0,y)
  }
  c.strokeStyle='#ffbc74'
  c.lineWidth=1.5
  c.beginPath()
  c.moveTo(0,0)
  c.lineTo(0,-R)
  c.stroke()
  if(!selected?.missing&&Number.isFinite(selected?.best?.d)&&selected.best.d>=0){
    const d=radius(selected.best.d)
    c.beginPath()
    c.arc(0,-d,5,0,Math.PI*2)
    c.fillStyle='#ffbc74'
    c.fill()
    c.strokeStyle='#091a29'
    c.stroke()
  }
  if(!profile)return 'En attente du premier lot'
  if(profile.rasters)return count+' directions renseignées'
  return profile.lots?count.toLocaleString('fr-FR')+' points hors centre':'Positions absentes de cet export'
}
