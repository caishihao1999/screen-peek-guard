const center=f=>({x:(f.x+f.r)/2,y:(f.y+f.b)/2})
const diagonal=f=>Math.hypot(f.r-f.x,f.b-f.y)
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
function uniqueFaces(faces){
  const keep=[]
  const sorted=faces.filter(f=>f.r>f.x&&f.b>f.y&&f.area>0)
    .sort((a,b)=>Number(!!a.detail)-Number(!!b.detail)||b.area-a.area)
  for(const f of sorted){
    if(!keep.some(g=>{
      const common=Math.max(0,Math.min(g.r,f.r)-Math.max(g.x,f.x))*Math.max(0,Math.min(g.b,f.b)-Math.max(g.y,f.y))
      return overlap(f,g)>=.5||(common>=.8*Math.min(f.area,g.area)&&
        distance(center(f),center(g))<=.25*diagonal(f.area>g.area?f:g))
    }))keep.push(f)
  }
  return keep
}
function hitFace(faces,rect,w,h,x,y){
  if(!w||!h||!rect.width||!rect.height)return
  const scale=Math.min(rect.width/w,rect.height/h)
  const px=.5-(x-rect.left-rect.width/2)/(w*scale)
  const py=.5+(y-rect.top-rect.height/2)/(h*scale)
  if(px<0||px>1||py<0||py>1)return
  const hits=faces.filter(f=>px>=f.x&&px<=f.r&&py>=f.y&&py<=f.b)
  const d=f=>Math.hypot((center(f).x-px)*w,(center(f).y-py)*h)
  hits.sort((a,b)=>d(a)-d(b))
  if(hits.length>1&&d(hits[1])-d(hits[0])<1)return
  return hits[0]
}
class OwnerTracker {
  constructor(){this.reset()}
  reset(){
    this.state='SEARCHING'
    this.source=this.box=this.candidate=this.owner=null
    this.velocity={x:0,y:0}
    this.confidence=this.since=this.lastSeen=this.samples=0
    this.expired=false
  }
  relock(){this.reset()}
  select(f,t,source='MANUAL'){
    this.reset()
    this.source=source
    this.state='LOCKED'
    this.box=this.owner=f
    this.lastSeen=this.since=t
    this.confidence=1
    return f
  }
  getStatus(){
    const {state,source,lastSeen,confidence,since,owner,expired}=this
    return {state,source,lastSeen,confidence,since,owner,expired}
  }
  acquire(faces,t){
    const options=faces.filter(f=>f.area>=.01).sort((a,b)=>b.area-a.area)
    const f=options[0]
    if(!f||(options[1]&&f.area<1.5*options[1].area)){
      this.state=f?'AMBIGUOUS':'SEARCHING'
      this.candidate=null
      this.samples=0
      return
    }
    this.state='SEARCHING'
    if(!this.candidate||t-this.lastSeen>500||overlap(f,this.candidate)<.2){
      this.since=t
      this.samples=0
    }
    this.candidate=f
    this.lastSeen=t
    this.samples++
    if(this.samples>=5&&t-this.since>=2000)this.select(f,t,'AUTO')
  }
  update(faces,t){
    this.expired=false
    this.owner=null
    const elapsed=t-this.lastSeen
    if(this.box&&elapsed>=3000){
      const manual=this.source==='MANUAL'
      this.reset()
      this.expired=manual
    }
    if(!this.box){
      this.acquire(faces,t)
      return this.getStatus()
    }
    const b=this.box,lost=this.state==='LOST'||elapsed>500
    const dt=lost?0:Math.min(200,elapsed)
    const dx=this.velocity.x*dt,dy=this.velocity.y*dt
    const predicted={x:b.x+dx,r:b.r+dx,y:b.y+dy,b:b.b+dy}
    const matches=[]
    for(const f of faces){
      const ratio=f.area/b.area
      if(ratio<.4||ratio>2.5)continue
      const iou=overlap(predicted,f)
      const d=distance(center(predicted),center(f))/diagonal(b)
      if(iou<.15&&d>(lost?.75:.5))continue
      matches.push({f,score:.45*iou+.35*Math.max(0,1-d)+.2*Math.min(ratio,1/ratio)})
    }
    matches.sort((a,b)=>b.score-a.score)
    const best=matches[0]
    this.confidence=best?.score||0
    if(!best||best.score<.45||(matches[1]&&best.score-matches[1].score<.1)){
      this.state='LOST'
      return this.getStatus()
    }
    const a=center(b),c=center(best.f)
    for(const axis of ['x','y']){
      this.velocity[axis]=lost||elapsed<=0?0:.5*(this.velocity[axis]+(c[axis]-a[axis])/elapsed)
    }
    this.state='LOCKED'
    this.lastSeen=t
    this.box=this.owner=best.f
    return this.getStatus()
  }
}
