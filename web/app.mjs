import {drawDepth,validDepth} from './depth.mjs'
import {eyeHeight} from './height.mjs'
import {cylinder,offset} from './cylinder.mjs'
import {radial,readout,sectors} from './radial.mjs'
const $=s=>document.querySelector(s)
const form=$('form'),canvas=$('canvas'),status=$('section > output')
let worker,profile,idleWorker,object,astroId=0
let wide=false,inside=false,drag=null,field=120
function draw(){
  const W=canvas.clientWidth,H=canvas.clientHeight,ratio=devicePixelRatio
  canvas.width=W*ratio
  canvas.height=H*ratio
  const c=canvas.getContext('2d')
  c.scale(ratio,ratio)
  const rays=profile?.rays??[]
  const az=Number($('#az').value)
  const ray=sectors(rays).find(({r,start,end})=>{
    const a=r.az+offset(az,r.az)
    return a>=start&&a<end
  })?.r
  $('#angle').textContent=readout(az,ray)+(ray?.best?.step?' · MNS '+ray.best.surface.toFixed(1)+' m · pixel '+ray.best.step+' m':'')
  $('#count').textContent=plot($('#samples'),profile,$('#scale').value,az,ray)
  if(canvas.className==='depth'){
    $('#angle').textContent=drawDepth(c,W,H,profile,az,Number($('#sight').value),wide)
    return
  }
  if(canvas.classList.contains('cylinder')){
    const {floor,ceiling,fov}=cylinder(c,W,H,rays,az,inside,object)
    field=fov
    $('#bounds').textContent='Glisser pour tourner · élévations affichées de '+Math.ceil(floor)+'° à '+Math.floor(ceiling)+'°'
    $('#aim').disabled=!object
    return
  }
  if(canvas.classList.contains('polar')){
    radial(c,W,H,rays,az)
    const R=Math.min(W,H)/2-32
    overlay(c,p=>{
      const a=p.az*Math.PI/180,r=R*(1-p.alt/90)
      return p.alt<0?null:[r*Math.sin(a),-r*Math.cos(a)]
    })
    return
  }
  const width=W-76
  const x=delta=>W/2+width*delta/360
  const y=a=>12+(H-42)*(90-a)/180
  c.font='12px system-ui'
  c.fillStyle='#ffb76426'
  c.fillRect(x(-180),y(90),width,H-42)

  for(const {r,start,end} of sectors(rays)){
    if(r.missing||!r.best)continue
    const center=offset(r.az,az)
    for(const a of [center-360,center,center+360]){
      const left=Math.round(x(Math.max(-180,a+start-r.az))*ratio)/ratio
      const right=Math.round(x(Math.min(180,a+end-r.az))*ratio)/ratio
      if(right<=left)continue
      c.fillStyle='#102236'
      c.fillRect(left,y(90),right-left,H-42)
      c.fillStyle=r.partial?'#a46736':'#267979'
      c.fillRect(left,y(r.best.angle),right-left,y(-90)-y(r.best.angle))
      c.fillStyle='#74ffe1'
      c.fillRect(left,y(r.best.angle),right-left,2)
    }
  }
  for(let a=-90;a<=90;a+=30){
    c.fillStyle='#bdcede'
    c.fillText(a+'°',2,y(a)+4)
    c.fillStyle=a===0?'#ffffff66':'#ffffff21'
    c.fillRect(x(-180),y(a),width,1)
  }
  c.fillStyle='#bdcede'
  c.textAlign='center'
  for(let a=0;a<360;a+=width<440?90:45){
    const delta=offset(a,az)
    const label=(['N','E','S','O'][a/90]??'')+' '+a+'°'
    c.fillText(label,x(delta),H-6)
    if(delta===-180)c.fillText(label,x(180),H-6)
  }
  c.fillStyle='#ffbc74'
  c.fillRect(x(0)-.8,y(90),1.6,H-42)
  if(ray?.best&&!ray.missing){
    c.beginPath()
    c.arc(x(0),y(ray.best.angle),5,0,Math.PI*2)
    c.fill()
    c.strokeStyle='#091a29'
    c.stroke()
  }
  overlay(c,p=>[x(offset(p.az,az)),y(p.alt)])
}
function overlay(c,position){
  if(!object)return
  for(const p of [...object.track,object]){
    const xy=position(p)
    if(!xy)continue
    c.fillStyle=p===object?'#ffcd42':'#ffdf89'
    c.beginPath()
    c.arc(...xy,p===object?5:1.6,0,Math.PI*2)
    c.fill()
  }
}
const astro=new Worker('./sky.mjs',{type:'module'})
const now=new Date()
$('#when').value=new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,16)
function updateSky(){
  const seconds=Date.parse($('#when').value)/1000
  object=null
  astroId++
  draw()
  if(!Number.isFinite(profile?.ground)||!Number.isFinite(seconds)){
    $('#visibility').textContent='Altitude du sol et heure requises'
    return
  }
  const {o,ground,rays,done,total}=profile
  astro.postMessage({id:astroId,o,ground,rays,complete:done===total&&!profile.unknownGroundCell,seconds,index:$('#object').selectedIndex})
}
$('#object').onchange=$('#when').onchange=updateSky
astro.onmessage=({data})=>{
  if(data.id!==astroId)return
  if(data.error){$('#visibility').textContent=data.error;return}
  object=data
  const names=['Soleil','Lune','Mercure','Vénus','Mars','Jupiter','Saturne','Uranus','Neptune']
  if($('#object').length===1)$('#object').replaceChildren(...data.names.map((name,i)=>new Option(names[i]??name,i)))
  $('#visibility').textContent=data.label+' · azimut '+data.az.toFixed(2)+'° · élévation '+data.alt.toFixed(2)+'°'+
    (data.margin==null?'':' · marge '+data.margin.toFixed(2)+'°')
  draw()
}
$('#clear').onclick=()=>{
  const cleaner=idleWorker??new Worker('./worker.mjs',{type:'module'})
  idleWorker=null
  cleaner.onmessage=({data})=>{
    $('#details').textContent=data.cleared?'Cache vidé':data.error
    cleaner.terminate()
  }
  cleaner.postMessage({clear:true})
}
const standardLegend=$('#legend').textContent
$('#sight').oninput=draw
$('#span').onclick=()=>{
  wide=!wide
  $('#sight').min=wide?-90:-15
  $('#sight').max=wide?90:45
  $('#span').textContent=wide?'Centrer sur le relief':'Voir de −90° à +90°'
  draw()
}
for(const button of document.querySelectorAll('[data-view]'))button.onclick=()=>{
  canvas.className=button.dataset.view
  for(const other of document.querySelectorAll('[data-view]'))other.setAttribute('aria-pressed',String(other===button))
  const depthView=canvas.className==='depth'
  $('#depthTools').hidden=!depthView
  $('#legend').textContent=canvas.className==='depth'?
    'Distance horizontale estimée au premier obstacle · gris = couverture incomplète · bleu nuit = aucun obstacle détecté. Faites glisser la carte pour déplacer la visée.':standardLegend
  $('#cylinderTools').hidden=canvas.className!=='cylinder'
  draw()
}
$('#inside').onclick=()=>{
  inside=!inside
  $('#inside').textContent=inside?'Voir le cylindre':'Depuis le centre'
  draw()
}
function rotate(a){
  $('#az').value=((Math.round(a*2)/2%360)+360)%360
  draw()
}
$('#aim').onclick=()=>{if(object)rotate(object.az)}
$('#az').oninput=draw
canvas.onlostpointercapture=()=>{drag=null}
canvas.onpointermove=canvas.onpointerdown=e=>{
  const depth=canvas.className==='depth'
  if(depth||canvas.className==='cylinder'||canvas.className==='panorama'){
    const panorama=canvas.className!=='cylinder'
    const step=panorama?360/(canvas.clientWidth-76):(inside?field:240)/canvas.clientWidth
    if(e.type==='pointerdown'){
      canvas.setPointerCapture(e.pointerId)
      drag={x:e.clientX,y:e.clientY,alt:Number($('#sight').value),az:Number($('#az').value)}
    }else if(drag&&canvas.hasPointerCapture(e.pointerId)){
      if(depth)$('#sight').value=drag.alt+(drag.y-e.clientY)*(wide?180:60)/(canvas.clientHeight-46)
      rotate(drag.az+(drag.x-e.clientX)*step)
    }
    return
  }
  const x=e.offsetX-canvas.clientWidth/2,y=e.offsetY-canvas.clientHeight/2
  if(Math.hypot(x,y)<5)return
  $('#az').value=(Math.round(Math.atan2(x,-y)*180/Math.PI)+360)%360
  draw()
}
import {plot} from './samples.mjs'
new ResizeObserver(draw).observe($('#samples'))
$('#scale').onchange=draw
new ResizeObserver(draw).observe(canvas)
function show(p){
  profile=p
  p.rays.sort((a,b)=>a.az-b.az)
  const gaps=p.rays.map((r,i)=>(p.rays[i+1]?.az??(360+p.rays[0].az))-r.az)
  $('progress').value=p.done/p.total
  const s=p.stats
  status.textContent=p.done+'/'+p.total+' niveaux · '+p.radius+' / '+p.o.km*1000+' m · '+p.rays.length+' directions · écart maximal '+(gaps.length?Math.max(...gaps)+'°':'—')
  if(!p.rasters)$('#info').textContent=s.calls+' appels · '+s.hits+' en cache · '+(s.ms/1000).toFixed(1)+' s réseau · '+(s.bytes/1e6).toFixed(2)+' Mo décodés · '+s.encoded+' octets déclarés (si disponibles) · '+(s.points??'—')+' points · pas en m '+p.scales.map(([r,n])=>s.points?n:(2*r/(n-1)).toFixed(1)).join(' / ')
  if(p.rasters?.length){
    $('#info').textContent=s.calls+' appels IGN · '+s.hits+' lectures en cache · '+(s.bytes/1e6).toFixed(2)+' Mo reçus après décompression · '+(s.ms/1000).toFixed(2)+' s réseau · '+s.compute.toFixed(0)+' ms de calcul · pas '+p.rasters.at(-1).step+' m'
  }
  $('#details').textContent=JSON.stringify({mnt:p.ground,stats:s,rasters:p.rasters},null,2)
  const missing=p.rays.filter(r=>r.partial||r.missing).length
  $('#warning').textContent=[missing?missing+' directions incomplètes.':'',p.unknownGroundCell?'MNS absent au point de départ.':'',p.roof?'Surface au-dessus du regard, toiture ou végétation possible.':'',p.done<p.total?'Couverture provisoire.':''].join(' ')
  updateSky()
  $('#save').disabled=false
}
function syncHeight(){
  const floors=$('#unit').value==='floor'
  $('#meters').hidden=floors
  $('#floors').hidden=!floors
  form.elements.height.disabled=floors
  for(const input of $('#floors').querySelectorAll('input'))input.disabled=!floors
  const height=eyeHeight($('#floor').valueAsNumber,$('#spacing').valueAsNumber,$('#eye').valueAsNumber)
  $('#estimate').hidden=!floors
  $('#estimate').textContent=Number.isFinite(height)
    ? 'Hauteur estimée au-dessus du sol · '+height.toLocaleString('fr-FR',{minimumFractionDigits:2})+' m'
    : 'Vérifiez les valeurs saisies'
  if(floors&&Number.isFinite(height))form.elements.height.value=height
}
$('#observer').oninput=syncHeight
function stop(message){
  if(message)worker?.terminate()
  else idleWorker=worker
  worker=null
  draw()
  $('#go').textContent='Calculer avec l’IGN'
  for(const input of document.querySelectorAll('form input,#file,#gps,#unit,#clear'))input.disabled=false
  syncHeight()
  if(message)status.textContent=message
}
form.onsubmit=e=>{
  e.preventDefault()
  if(worker){worker.postMessage(null);return stop('Calcul annulé')}
  const o=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,Number(v)]))
  o.height=form.elements.height.valueAsNumber
  object=null
  astroId++
  $('#visibility').textContent=''
  profile=null
  draw()
  $('#info').textContent=$('#warning').textContent=''
  $('progress').value=0
  $('#save').disabled=true
  status.textContent='Recalcul des angles depuis le cache…'
  worker=idleWorker??new Worker('./worker.mjs',{type:'module'})
  idleWorker=null
  draw()
  worker.onmessage=({data})=>{
    if(data.error)return stop(data.error+' · vérifier réseau, CORS et couverture IGN')
    show(data)
    if(data.done===data.total)stop()
  }
  worker.onerror=e=>stop(e.message)
  for(const input of document.querySelectorAll('form input,#file,#gps,#unit,#clear'))input.disabled=true
  $('#go').textContent='Annuler'
  worker.postMessage(o)
}
$('#gps').onclick=()=>navigator.geolocation.getCurrentPosition(({coords})=>{
  form.elements.lat.value=coords.latitude
  form.elements.lon.value=coords.longitude
},e=>status.textContent=e.message)
$('#save').onclick=()=>{
  const link=document.createElement('a')
  link.download='skyline.json'
  link.href=URL.createObjectURL(new Blob([JSON.stringify(profile)],{type:'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
$('#file').onchange=async e=>{
  try{
    const p=JSON.parse(await e.target.files[0].text())
    if(p.lots!==undefined&&(!Array.isArray(p.lots)||p.lots.length>512||p.lots.some(l=>
      !Array.isArray(l.angles)||!Array.isArray(l.ds)||l.angles.length*l.ds.length>384||
      !l.angles.every(Number.isFinite)||!l.ds.every(d=>Number.isFinite(d)&&d>0&&d<=p.o.km*1000))))throw Error()
    if(!p.o||!Array.isArray(p.rays)||!Array.isArray(p.scales)||p.version!==1||!p.stats||!p.rays.length||p.rays.length>36000||
      !p.rays.every(r=>Number.isFinite(r.az)&&r.az>=0&&r.az<360&&(r.missing||Number.isFinite(r.best?.angle)))||
      !p.scales.every(Array.isArray)||!['lat','lon','height','km'].every(k=>Number.isFinite(p.o[k])))throw Error()
    if(p.depth&&!validDepth(p.depth,p.rays.length))throw Error()
    if(worker)return
    show(p)
    for(const k of ['lat','lon','height','km'])form.elements[k].value=p.o[k]
    $('#unit').value='m'
    syncHeight()
    status.textContent='Import local · '+status.textContent
  }catch{status.textContent='Profil incompatible'}
}

syncHeight()
draw()
