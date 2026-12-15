const assert=require('assert')
const Risk=require('vm').runInNewContext(require('fs').readFileSync(__dirname+'/risk.js','utf8')+';Risk')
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
