function overlap(a,b){
  const area=r=>(r.r-r.x)*(r.b-r.y)
  const i=Math.max(0,Math.min(a.r,b.r)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.y,b.y))
  return i/(area(a)+area(b)-i||1)
}
class Risk {
  clearEvent(){
    this.last=0;this.tracks=[];this.trigger=this.active=this.dismissed=false
    this.missing=this.paused=null
  }
  get state(){
    if(this.dismissed)return 'DISMISSED'
    if(this.active)return this.missing===null?'ALERTING':'CLEARING'
    return this.tracks.length?'PENDING':'IDLE'
  }
  reset(){this.tracker.reset();this.clearEvent();this.faces=[]}
  constructor(){this.tracker=new OwnerTracker();this.reset()}
  update(input,t,delay,selecting=false){
    const faces=this.faces=uniqueFaces(input)
    const {owner,source}=this.tracker.update(faces,t)
    this.trigger=false
    for(const f of faces){f.owner=f===owner;f.watch=false}
    if(!source)this.clearEvent()
    if(!owner||selecting){
      this.tracks=[]
      if(this.paused===null)this.paused=t
      return false
    }
    if(this.paused!==null){
      if(this.missing!==null)this.missing+=t-this.paused
      this.paused=null
    }
    // A returning face can be the first frame past the release deadline.
    if(this.missing!==null&&t-this.missing>=1000)this.clearEvent()
    if(t-this.last>500)this.tracks=[]
    this.last=t
    const old=this.tracks
    this.tracks=[]
    for(const f of faces){
      f.watch=!f.owner&&f.area>=.01&&Math.abs(f.yaw)<35&&Math.abs(f.pitch)<25
      if(!f.watch)continue
      old.sort((a,b)=>overlap(b,f)-overlap(a,f))
      f.since=old.length&&overlap(old[0],f)>=.2?old.shift().since:t
      this.tracks.push(f)
    }
    if(this.tracks.length){
      this.missing=null
      if(!this.active&&this.tracks.some(f=>t-f.since>=delay))this.trigger=this.active=true
    }else if(this.active&&this.missing===null)this.missing=t
    return this.active&&!this.dismissed
  }
}
