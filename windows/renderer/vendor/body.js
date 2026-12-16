const size=416,plane=size*size
const surface=new OffscreenCanvas(size,size)
const ctx=surface.getContext('2d',{willReadFrequently:true})
let session,detail,last=-Infinity,people=[],extra=[]
async function initBody(urls,FaceLandmarker,files,model){
  importScripts(urls.ort)
  ort.env.wasm.numThreads=1
  ort.env.wasm.simd=true
  ort.env.wasm.wasmPaths={'ort-wasm-simd.wasm':urls.ortWasm}
  const bytes=await (await fetch(urls.person)).arrayBuffer()
  session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm']})
  detail=await FaceLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetBuffer:model,delegate:'CPU'},runningMode:'IMAGE',numFaces:1,
    minFaceDetectionConfidence:.4,outputFacialTransformationMatrixes:true})
}
function iou(a,b){
  const area=v=>(v.r-v.x)*(v.b-v.y)
  const i=Math.max(0,Math.min(a.r,b.r)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.y,b.y))
  return i/(area(a)+area(b)-i||1)
}
async function candidates(frame){
  const scale=size/Math.max(frame.width,frame.height)
  const w=Math.round(frame.width*scale),h=Math.round(frame.height*scale)
  const x=(size-w)>>1,y=(size-h)>>1
  ctx.fillStyle='#727272';ctx.fillRect(0,0,size,size)
  ctx.drawImage(frame,x,y,w,h)
  const rgba=ctx.getImageData(0,0,size,size).data,input=new Float32Array(plane*3)
  for(let i=0;i<plane;i++)for(let c=0;c<3;c++)input[c*plane+i]=rgba[i*4+c]/255
  const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',input,[1,3,size,size])})
  const {dims,data}=out[session.outputNames[0]],n=dims[2],boxes=[]
  const clip=v=>Math.min(1,Math.max(0,v))
  for(let i=0;i<n;i++){
    const score=data[4*n+i]
    if(score<.23)continue
    let person=true
    for(let k=5;k<dims[1];k++)if(data[k*n+i]>score){person=false;break}
    if(!person)continue
    const u=data[i]-x,v=data[i+n]-y,a=data[i+2*n]/2,b=data[i+3*n]/2
    boxes.push({x:clip((u-a)/w),y:clip((v-b)/h),r:clip((u+a)/w),b:clip((v+b)/h),score})
  }
  const keep=[]
  for(const box of boxes.sort((a,b)=>b.score-a.score)){
    if(!keep.some(other=>iou(box,other)>.45))keep.push(box)
    if(keep.length===6)break
  }
  return keep
}
function contains(box,face){
  const x=(face.x+face.r)/2,y=(face.y+face.b)/2
  return box.x<x&&x<box.r&&box.y<y&&y<box.b
}
async function supplement(frame,faces,t,parse){
  const refresh=t-last>=350
  if(refresh){
    last=t
    people=await candidates(frame)
  }
  // Recheck previously found faces on this frame before counting watch time.
  if(refresh||extra.length){
    const regions=refresh?people:people.filter(p=>extra.some(f=>contains(p,f)))
    extra=[]
    const {width:w,height:h}=frame
    for(const p of regions){
      if(faces.some(f=>contains(p,f)))continue
      const side=Math.min(w,h,Math.max(56,1.22*(p.r-p.x)*w,.65*(p.b-p.y)*h))
      const x=Math.max(0,Math.min(w-side,(p.x+p.r)*w/2-side/2))
      const y=Math.max(0,Math.min(h-side,p.y*h-side*.18))
      ctx.drawImage(frame,x,y,side,side,0,0,size,size)
      for(const f of parse(detail.detect(surface))){
        const box={x:(x+side*f.x)/w,y:(y+side*f.y)/h,r:(x+side*f.r)/w,b:(y+side*f.b)/h}
        if(contains(p,box)&&![...faces,...extra].some(a=>iou(a,box)>.2||contains(a,box)))
          extra.push({...f,...box,area:(box.r-box.x)*(box.b-box.y),detail:true})
      }
    }
  }
  return {people,faces:faces.concat(extra.filter(f=>!faces.some(a=>iou(a,f)>.2||contains(a,f))))}
}
