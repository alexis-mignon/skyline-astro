import {sectors} from './radial.mjs'

const rad=Math.PI/180
export const offset=(az,heading)=>((az-heading+540)%360+360)%360-180
export function project(az,alt,heading){
  const a=offset(az,heading)*rad
  return [Math.sin(a),Math.cos(a),Math.tan(Math.max(-89.99,Math.min(89.99,alt))*rad)]
}

export function cylinder(c,W,H,rays,heading,inside,object){
  const cx=W/2, R=Math.min(cx-28,H*.72)
  const tilt=.33,base=H*.65
  const fov=W<450?90:120
  const scale=inside?W/(fov*rad):Math.min(R,(base-R*tilt-26)/Math.tan(45*rad))
  const ceiling=Math.atan((base-(inside?20:R*tilt+20))/scale)/rad
  const floor=-Math.atan((H-base-(inside?28:R*tilt+24))/scale)/rad
  const sides=sectors(rays)
  const sky=c.createLinearGradient(0,0,0,H)
  sky.addColorStop(0,'#071424')
  sky.addColorStop(.64,'#1b3850')
  sky.addColorStop(1,'#0a1a2a')
  c.fillStyle=sky
  c.fillRect(0,0,W,H)
  c.textAlign='center'
  c.textBaseline='middle'
  c.font='12px system-ui'

  function xy(a,h){
    const [x,y,z]=project(a,h,0)
    return [cx+(inside?a*W/fov:R*x),base-(inside?0:R*tilt*y)-scale*z]
  }
  function line(points,color,width=1,fill=false){
    c.beginPath()
    for(const p of points)c.lineTo(...p)
    if(fill){c.fillStyle=color;c.fill()}
    else{c.strokeStyle=color;c.lineWidth=width;c.stroke()}
  }
  function dot(p,r,color){
    c.fillStyle=color
    c.beginPath()
    c.arc(...p,r,0,Math.PI*2)
    c.fill()
  }
  const arc=(a,b,h)=>Array.from({length:121},(_,i)=>xy(a+(b-a)*i/120,h))
  function wall(left,right,front){
    const at=(a,h)=>xy(a,Math.max(floor,Math.min(ceiling,h)))
    if(!inside)line([...arc(left,right,ceiling),...arc(right,left,floor)],'#779abd0b',1,true)
    const segments=[]
    for(const {start,end,r} of sides){
      const mid=offset(r.az,heading)
      for(const shift of [-360,0,360]){
        const lo=Math.max(left,mid+shift+start-r.az)
        const hi=Math.min(right,mid+shift+end-r.az)
        if(hi<=lo)continue
        const gap=r.missing||!r.best
        const h=gap?ceiling:r.best.angle
        const type=gap?'missing':r.partial?'partial':h>ceiling?'clipped':'normal'
        segments.push({lo,hi,h,type})
      }
    }
    // A single filled path per contiguous band avoids seams at subpixel edges.
    segments.sort((a,b)=>a.lo-b.lo)
    for(let i=0;i<segments.length;){
      const {lo,type}=segments[i]
      const uncertain=type==='missing'||type==='partial'
      const top=[]
      let end=lo
      while(i<segments.length&&segments[i].type===type&&segments[i].lo-end<1e-6){
        const s=segments[i++]
        top.push(at(s.lo,s.h),at(s.hi,s.h))
        end=s.hi
      }
      line([...top,...arc(end,lo,floor)],uncertain?'#db842b69':front?'#35bfab42':'#198981cc',1,true)
      if(type!=='missing')line(top,uncertain?'#ffab62':type==='clipped'?'#d9fff6':'#6dfbe0',1.8)
    }
    for(const h of [0,15,30,45,60,ceiling]){
      if(h>ceiling)continue
      line(arc(left,right,h),h===0?'#d7efff99':'#b0d7fa35')
      if(!front&&h!==ceiling&&ceiling-h>3){
        const [x,y]=xy(left,h)
        c.fillStyle='#cee7fa'
        c.fillText(h+'°',x+(inside?18:-14),y-6)
      }
    }
    for(let a=0;a<360;a+=15){
      const t=offset(a,heading)
      if(t<left||t>=right)continue
      line([xy(t,floor),xy(t,ceiling)],a%90?'#accce526':'#d7efff88')
      if(a%45===0&&(W>=430||a%90===0)){
        const [x,y]=xy(t,front?floor:ceiling)
        c.fillStyle='#e3f3ff'
        c.fillText(['N','NE','E','SE','S','SO','O','NO'][a/45],x,y+(front?13:-12))
      }
    }
    if(!object)return
    for(const p of [...object.track,object]){
      const t=offset(p.az,heading)
      if(t<left||t>=right||p.alt>ceiling||p.alt<floor)continue
      dot(xy(t,p.alt),p===object?5:1.55,'#ffdb68')
    }
  }

  if(inside){
    wall(-fov/2,fov/2,false)
    c.setLineDash([4,5])
    line([[cx,26],[cx,H-22]],'#ffffff99')
    c.setLineDash([])
    dot([cx,base],3,'white')
    for(let a=-fov/2+15;a<fov/2;a+=15){
      c.fillStyle='#e0f2ff'
      c.fillText(((heading+a+360)%360)+'°',cx+a*W/fov,H-12)
    }
  }else{
    line(arc(-180,180,0),'#0b2031',1,true)
    for(let i=0;i<8;i++)line([[cx,base],xy(45*i,0)],'#95bdd73d')
    wall(-90,90,false)
    const target=sides.find(({r,start,end})=>{
      const a=r.az+offset(heading,r.az)
      return a>=start&&a<end
    })?.r
    if(target?.best&&!target.missing){
      const hit=xy(0,Math.max(floor,Math.min(ceiling,target.best.angle)))
      line([[cx,base],hit],'#f4fcff',1.5)
      dot(hit,4,'#ffffff')
    }
    wall(-180,-90,true)
    wall(90,180,true)
    dot([cx,base],10,'#ffffff30')
    dot([cx,base],4,'#fff')
    c.fillStyle='#fff'
    if(W>450)c.fillText('Observateur',cx,base+21)
  }
  return {floor,ceiling,fov}
}
