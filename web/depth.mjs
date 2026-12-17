// Each column stores successive [last elevation, nearest distance] pairs.
// The underlying samples are uniformly spaced from −90 to +90 degrees.
export function compressDepth(w,bins){
  const rows=w.depth_rows()
  const src=new Float32Array(w.memory.buffer,w.depth_ptr(),rows*bins)
  const columns=Array.from({length:bins},(_,i)=>{
    const column=[]
    const end=(i+1)*rows
    for(let k=i*rows;k<end&&Number.isFinite(src[k]);k++){
      if(k+1===end||src[k+1]!==src[k])column.push(k-i*rows,src[k])
    }
    return column
  })
  return {rows,columns}
}

export function depthAt(depth,index,alt){
  const col=depth.columns[index]
  const row=Math.round((alt+90)*(depth.rows-1)/180)
  for(let i=0;i<col.length;i+=2)if(col[i]>=row)return col[i+1]
  return null
}

const stops=[[255,106,82],[255,190,97],[137,227,170],[43,187,209],[81,121,217],[130,86,184]]
export function depthColor(d){
  const v=Math.max(0,Math.min(5,Math.log10(d)))
  const i=Math.min(4,Math.floor(v))
  return 'rgb('+stops[i].map((a,j)=>Math.round(a+(stops[i+1][j]-a)*(v-i))).join(',')+')'
}
export function validDepth(d,n){
  return Number.isInteger(d?.rows)&&d.rows>=3&&d.rows<=721&&Array.isArray(d.columns)&&
    d.columns.length===n&&d.columns.every(col=>Array.isArray(col)&&col.length%2===0&&
      col.length<=2*d.rows&&col.every((v,i)=>i%2?Number.isFinite(v)&&v>0:
        Number.isInteger(v)&&v>=0&&v<d.rows&&(!i||v>col[i-2])))
}

let previous,texture
function renderTexture(profile){
  const {depth,rays}=profile
  if(depth===previous)return texture
  previous=depth
  texture=document.createElement('canvas')
  texture.width=rays.length
  texture.height=depth.rows
  const c=texture.getContext('2d')
  c.fillStyle='#0b1c2e'
  c.fillRect(0,0,texture.width,texture.height)
  depth.columns.forEach((column,x)=>{
    let start=0
    for(let j=0;j<column.length;j+=2){
      const end=column[j]+1
      c.fillStyle=depthColor(column[j+1])
      c.fillRect(x,depth.rows-end,1,end-start)
      start=end
    }
    if(rays[x].partial||rays[x].missing){
      c.fillStyle='#a1a8b7'
      c.fillRect(x,0,1,depth.rows)
    }
  })
  return texture
}

export function drawDepth(c,W,H,profile,az,alt,wide){
  const left=38,top=14,width=W-76,height=H-46
  const low=wide?-90:-15,high=wide?90:45
  const y=a=>top+height*(high-a)/(high-low)
  const mid=W/2
  c.textAlign='center'
  c.textBaseline='middle'
  c.font='12px system-ui'
  if(!profile?.depth){
    c.fillStyle='#cfdae4'
    c.fillText(profile?'Recalculer pour obtenir la profondeur':'En attente des rasters',mid,H/2)
    return 'Profondeur indisponible'
  }
  const {depth,rays}=profile
  const texture=renderTexture(profile)
  const unit=height*180/(high-low)/(depth.rows-1)
  c.save()
  c.beginPath()
  c.rect(left,top,width,height)
  c.clip()
  c.imageSmoothingEnabled=false
  const origin=mid-width*(az/360+0.5/rays.length)
  for(const x of [origin-width,origin,origin+width]){
    c.drawImage(texture,x,y(90)-unit/2,width,unit*depth.rows)
  }
  c.restore()
  for(let a=low;a<=high;a+=wide?30:10){
    c.fillStyle='#d5e2ef'
    c.fillText(a+'°',17,y(a))
    c.fillStyle='#ffffff36'
    c.fillRect(left,y(a),width,1)
  }
  for(let a=0;a<360;a+=width<440?90:45){
    const x=mid+width*((a-az+540)%360-180)/360
    c.fillStyle='#d5e2ef'
    c.fillText((['N','E','S','O'][a/90]??'')+' '+a+'°',x,H-12)
  }
  c.fillStyle='#ffffffa0'
  c.fillRect(mid-.5,top,1,height)
  c.fillRect(left,y(alt)-.5,width,1)
  c.beginPath()
  c.arc(mid,y(alt),5,0,2*Math.PI)
  c.strokeStyle='white'
  c.lineWidth=2
  c.stroke()
  const index=Math.round(az*rays.length/360)%rays.length
  const d=depthAt(depth,index,alt)
  const label=rays[index].partial||rays[index].missing||profile.unknownGroundCell?'Couverture incomplète':
    d===null?'Aucun obstacle détecté dans le rayon':d>=1000?(d/1000).toFixed(2)+' km':d.toFixed(1)+' m'
  return az+'° · visée '+alt+'° · '+label
}
