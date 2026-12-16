const assert=require('assert')
const code=['owner-tracker.js','risk.js'].map(f=>require('fs').readFileSync(__dirname+'/'+f,'utf8')).join('\n')
const {Risk,hitFace}=require('vm').runInNewContext(code+';({Risk,hitFace})')
const risk=new Risk()
function step(t,x,yaw=0){
  const faces=[{x:.3,y:.2,r:.7,b:.8,area:.24,yaw:0,pitch:0}]
  if(x!=null)faces.push({x,y:.1,r:x+.15,b:.3,area:.03,yaw,pitch:0})
  return risk.update(faces,t,800)
}
for(let t=0;t<1000;t+=100)assert(!step(t))
for(let t=1000;t<2000;t+=100)assert(!step(t,.1,60))
for(let t=2000;t<3000;t+=100)assert(!step(t,t%200?.1:.8))
for(let t=3000;t<=3900;t+=100)step(t,.1)
assert(step(4000,.1))
risk.dismissed=true
assert(!step(4100,.1))
step(4200);step(5300)
assert(!risk.active&&!risk.dismissed)
assert(!step(5400,.1))
assert(!step(6500,.1))
for(let t=6600;t<7300;t+=100)step(t,.1)
assert(step(7300,.1))
console.log('Risk tests passed')

const face=(x,y,w,h)=>({x,y,r:x+w,b:y+h,area:w*h,pitch:0,yaw:0})
const boxes=[[142,191,102,109],[166,181,93,100],[124,181,93,106],[135,182,103,110],[131,184,106,112],[176,176,93,106]]
for(const [x,y,w,h] of boxes){
  risk.reset()
  const me=face(1-(x+w)/640,y/360,w/640,h/360)
  const small=face(.46,.46,.08,.08)
  for(let t=0;t<=3500;t+=100){
    assert(!risk.update([me,small,{...me,detail:true}],t,800))
    assert.strictEqual(risk.faces.length,2)
    assert.strictEqual(me.owner,t>=2000)
  }
  for(const [width,height] of [[640,360],[640,480],[1234,412],[340,760]]){
    const s=Math.min(width/640,height/360)
    const rect={left:40,top:32,width,height}
    assert.strictEqual(hitFace([me],rect,640,360,40+width/2+(x+w/2-320)*s,32+height/2+(y+h/2-180)*s),me)
    assert(!hitFace([me],rect,640,360,40,32))
  }
}
risk.reset()
const me=face(.1,.3,.2,.25),peer=face(.65,.3,.2,.25)
for(let t=0;t<3000;t+=100)assert(!risk.update([me,peer],t,800))
assert.strictEqual(risk.tracker.state,'AMBIGUOUS')
risk.tracker.select(me,3000)
for(let t=3100;t<=4000;t+=100)risk.update([me,peer],t,800)
assert(risk.active&&me.owner&&peer.watch)
assert(!risk.update([peer],4100,800))
assert.strictEqual(risk.tracker.state,'LOST')
assert(risk.update([me,peer],6900,800))
assert(!risk.trigger&&risk.tracker.source==='MANUAL')
assert(!risk.update([peer],7000,800))
assert(!risk.update([peer],9900,800))
assert(risk.tracker.expired&&!risk.tracker.source)
for(let t=10000;t<=11900;t+=100)risk.update([peer],t,800)
assert(peer.owner&&risk.tracker.source==='AUTO')
risk.reset()
risk.tracker.select(me,0)
for(let t=100;t<=1800;t+=100){
  const moving=face(.1+t/10000,.3,.2,.25)
  assert(!risk.update([moving,face(.6,.1,.35,.6)],t,800,true))
  assert(moving.owner&&!risk.active)
}
assert.strictEqual(risk.tracker.source,'MANUAL')
assert(!hitFace([me,{...me}],{width:640,height:360,left:0,top:0},640,360,512,155))
console.log('Owner tracking, loss, selection, duplicate and six layout tests passed')
for(const ms of [0,100,200,300,400,800]){
  risk.reset()
  assert(!risk.update([me,peer],0,ms))
  risk.tracker.select(me,10)
  assert(!risk.update([me,{...peer,yaw:60}],20,ms))
  if(ms)assert(!risk.update([me,peer],100,ms))
  for(let dt=100;dt<ms;dt+=100)assert(!risk.update([me,peer],100+dt,ms))
  assert(risk.update([me,peer],100+ms,ms)&&risk.trigger)
  assert(risk.update([me,peer],200+ms,ms)&&!risk.trigger)
}
console.log('Immediate and timed alerts passed')
for(const delay of [0,400,800]){
  risk.reset()
  risk.tracker.select(me,0)
  let count=0
  for(let i=0;i<100;i++){
    const t=100+i*2100
    for(let dt=0;dt<=delay;dt+=100){
      assert.strictEqual(risk.update([me,peer],t+dt,delay),dt===delay)
      if(risk.trigger)count++
    }
    if(i%2)risk.dismissed=true
    risk.update([me],t+1000,delay)
    assert.strictEqual(risk.state,i%2?'DISMISSED':'CLEARING')
    risk.update([me],t+1900,delay)
    if(i%3===0)assert(!risk.update([me],t+2000,delay))
  }
  assert.strictEqual(count,100)
  console.log('Repeated alerts:',delay,'ms',count)
}
risk.reset()
risk.tracker.select(me,0)
risk.update([me,peer],100,0)
risk.update([me],200,0)
risk.update([],500,0)
risk.update([me],1900,0)
assert(risk.update([me,peer],2100,0)&&!risk.trigger)
