function overlap(a,b){
  const area=r=>(r.r-r.x)*(r.b-r.y)
  const i=Math.max(0,Math.min(a.r,b.r)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.y,b.y))
  return i/(area(a)+area(b)-i||1)
}
class Risk {
  reset(){this.last=0;this.tracks=[];this.active=this.dismissed=false;this.missing=null}
  constructor(){this.reset()}
  update(faces,t,delay){
    if(t-this.last>500)this.tracks=[]
    this.last=t
    const weight=f=>.7*f.area+.3*(1-Math.hypot(f.x+f.r-1,f.y+f.b-1)/Math.SQRT2)
    const owner=faces.reduce((a,b)=>!a||weight(b)>weight(a)?b:a,null)
    const old=this.tracks
    this.tracks=[]
    for(const f of faces){
      f.owner=f===owner
      f.watch=!f.owner&&f.area>=.01&&Math.abs(f.yaw)<35&&Math.abs(f.pitch)<25
      if(!f.watch)continue
      old.sort((a,b)=>overlap(b,f)-overlap(a,f))
      f.since=old.length&&overlap(old[0],f)>=.2?old.shift().since:t
      this.tracks.push(f)
    }
    if(this.tracks.length){
      this.missing=null
      if(this.tracks.some(f=>t-f.since>=delay))this.active=true
    }else{
      if(this.missing===null)this.missing=t
      if(t-this.missing>=1000)this.active=this.dismissed=false
    }
    return this.active&&!this.dismissed
  }
}
