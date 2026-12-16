const $=id=>document.getElementById(id),video=document.querySelector('video')
const risk=new Risk(),title=document.title,urls={}
let stream,worker,run=0,audio,active=false,testTimer,starting=false
function pref(key,value){
  try{
    if(value===undefined)return localStorage.getItem('peeker.'+key)
    localStorage.setItem('peeker.'+key,value)
  }catch{}
}
const info=text=>$('note').textContent=text
const body=$('body')
body.checked=pref('body')!=='false'
body.onchange=()=>{pref('body',body.checked);if(stream||starting){stop();start()}}
const delay=$('delay'),device=$('device')
delay.value=pref('delay')??.8
delay.oninput=()=>{
  $('seconds').textContent=delay.valueAsNumber===0?'0.0 秒 · 立即告警':delay.valueAsNumber.toFixed(1)+' 秒'
  pref('delay',delay.value)
}
delay.oninput()
for(const k of ['draw','sound']){
  $(k).checked=pref(k)==='true'||(k==='draw'&&pref(k)===null)
  $(k).onchange=()=>pref(k,$(k).checked)
}
function unlock(){
  if(!$('sound').checked)return
  audio=audio||new AudioContext()
  audio.resume()
}
$('sound').onchange=()=>{pref('sound',$('sound').checked);unlock()}
function alarm(test){
  if($('sound').checked&&audio){
    const tone=audio.createOscillator(),gain=audio.createGain()
    tone.frequency.value=740
    gain.gain.value=.12
    gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.4)
    tone.connect(gain).connect(audio.destination)
    tone.start();tone.stop(audio.currentTime+.42)
  }
  if($('notify').checked)send(test?'testNotice':'notice')
}
let shown=false,eyeSequence=Date.now()*1000
function display(newEvent=false){
  const show=active||!!testTimer
  if(show!==shown||newEvent){
    shown=show
    send((show?'alert:':'clear:')+(++eyeSequence))
  }
  $('alert').hidden=!show||selecting
  const label=active?'◉　疑似有人看屏幕　×':'◉　测试告警　×'
  if($('alert').textContent!==label)$('alert').textContent=label
  document.body.classList.toggle('risk',show)
  document.title=show?'● 屏幕提醒 · Peeker':title
}
$('test').onclick=()=>{
  unlock();clearTimeout(testTimer)
  testTimer=setTimeout(()=>{testTimer=null;display()},3000)
  display();alarm(true)
}
$('alert').onclick=()=>{
  if(active&&risk.active)risk.dismissed=true
  active=false;clearTimeout(testTimer);testTimer=null;display()
}
async function asset(file,mime='text/javascript'){
  const bytes=Uint8Array.from(atob(packed[file]),c=>c.charCodeAt(0))
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const blob=new Blob([await new Response(stream).arrayBuffer()],{type:mime})
  return file==="worker.js"?URL.createObjectURL(blob):blob
}
async function resources(){
  if(body.checked){
    urls.body??=await asset('vendor/body.js')
    urls.ort??=await asset('vendor/ort.wasm.min.js')
    urls.ortWasm??=await asset('vendor/ort-wasm-simd.wasm','application/wasm')
    urls.person??=await asset('vendor/person.onnx','application/octet-stream')
  }
  urls.worker??=await asset('worker.js')
  urls.sdk??=await asset('vendor/vision_bundle.mjs')
  urls.loader??=await asset('vendor/vision_wasm_internal.js')
  urls.wasm??=await asset('vendor/vision_wasm_internal.wasm','application/wasm')
  urls.model??=await asset('vendor/face_landmarker.task','application/octet-stream')
}
async function cameras(){
  const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId)
  const choice=device.value||pref('device')
  device.length=1
  devices.forEach((d,i)=>device.add(new Option(d.label||'摄像头 '+(i+1),d.deviceId)))
  if(devices.some(d=>d.deviceId===choice))device.value=choice
  return devices.find(d=>!/(virtual|vcam|obs|虚拟|manycam)/i.test(d.label))
}
function stop(msg=''){
  finishPicking();hint()
  clearTimeout(testTimer);testTimer=null
  run++;worker?.terminate();worker=null
  stream?.getTracks().forEach(t=>t.stop());stream=null
  video.srcObject=null;video.hidden=false;$('boxes').width=0
  $('hide').disabled=true;$('hide').textContent='隐藏画面'
  $('idle').hidden=false;$('state').className='';$('state').textContent='待机'
  $('start').textContent='▶　开始监测';device.disabled=false
  for(const k of ['count','people','fps','ms'])$(k).textContent='—'
  risk.reset();active=false;starting=false;display();info(msg)
  drawnFaces=[];trackingStatus(performance.now())
}
function paint(faces,people,width=video.videoWidth,height=video.videoHeight){
  const c=$('boxes'),w=c.width=width,h=c.height=height
  if(!selecting&&(!$('draw').checked||video.hidden))return
  drawnAt=performance.now()
  drawnFaces=faces
  const hovered=selecting&&underPointer(hoverPoint)
  if(selecting){
    c.style.cursor=hovered?'pointer':'crosshair'
    if(!faces.length)hint('暂未检测到人脸，请面向摄像头 · Esc 取消')
    else if($('ownerHint').textContent.startsWith('暂未'))hint('请点击画面中属于你的人脸框 · Esc 取消')
  }
  const ctx=c.getContext('2d')
  ctx.lineWidth=2
  ctx.strokeStyle=ctx.fillStyle='#ffcb50'
  ctx.font='bold 14px sans-serif'
  for(const p of selecting?[]:people||[]){
    const x=(1-p.r)*w,y=p.y*h
    ctx.strokeRect(x,y,(p.r-p.x)*w,(p.b-p.y)*h)
    ctx.fillText(Math.round(100*p.score)+'%',x+3,Math.max(15,y-4))
  }
  ctx.lineWidth=3
  for(const [i,f] of faces.entries()){
    const x=(1-f.r)*w,y=f.y*h
    const label=selecting?(hovered===f?'点击设为本人':'人脸 '+(i+1)):
      f.owner?(risk.tracker.source==='MANUAL'?'本人 · 手动':'本人'):''
    ctx.lineWidth=f===hovered?5:3
    ctx.strokeStyle=ctx.fillStyle=selecting?(f===hovered?'#61e4bd':'#63baff'):
      f.owner?'#61e4bd':f.watch?'#ff5466':'#63baff'
    ctx.strokeRect(x,y,(f.r-f.x)*w,(f.b-f.y)*h)
    if(label){
      const width=ctx.measureText(label).width+10,left=Math.max(0,Math.min(x,w-width)),top=Math.max(0,y-22)
      ctx.fillRect(left,top,width,22)
      ctx.fillStyle='#071116'
      ctx.fillText(label,left+5,top+16)
    }
  }
}
async function start(){
  unlock()
  const id=++run
  starting=true;device.disabled=true;info('');$('state').textContent='正在初始化'
  $('start').textContent='取消启动'
  try{
    if(!navigator.mediaDevices)throw Error('请检查 WebView2 和摄像头权限')
    await resources()
    if(id!==run)return
    const auto=await cameras()
    if(id!==run)return
    async function open(key){
      const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:640},height:{ideal:360},deviceId:key?{exact:key}:undefined}})
      if(id!==run){s.getTracks().forEach(t=>t.stop());return}
      stream=s
    }
    await open(device.value||auto?.deviceId)
    if(id!==run)return
    const best=await cameras()
    if(id!==run)return
    if(!device.value&&best&&best.deviceId!==stream.getVideoTracks()[0].getSettings().deviceId){
      stream.getTracks().forEach(t=>t.stop())
      await open(best.deviceId)
      if(id!==run)return
    }
    const track=stream.getVideoTracks()[0]
    device.value=track.getSettings().deviceId||''
    track.onended=()=>{if(id===run)stop('摄像头已断开，请重新选择设备。')}
    video.srcObject=stream;await video.play()
    if(id!==run)return
    worker=new Worker(urls.worker)
    worker.onerror=e=>{if(id===run)stop('检测引擎加载失败：'+e.message)}
    let last=0,total=0,sent=0
    async function tick(){
      if(id!==run)return
      try{
        sent=performance.now()
        const bitmap=await createImageBitmap(video)
        if(id!==run){bitmap.close();return}
        worker.postMessage({frame:bitmap},[bitmap])
      }catch{if(id===run)stop('摄像头画面不可用，请重新启动。')}
    }
    worker.onmessage=({data})=>{
      if(id!==run){data.frame?.close();return}
      if(data.next){tick();return}
      if(data.error){stop('模型运行失败：'+data.error);return}
      const now=performance.now()
      if(data.warning)info('YOLO 不可用，已退回人脸检测。'+data.warning)
      if(data.ready){
        starting=false;last=now;device.disabled=false
        $('idle').hidden=true;$('state').className='live';$('state').textContent='● 监测中'
        $('start').textContent='■　停止监测';$('hide').disabled=false
        tick();return
      }
      try{evaluateFrame(data.faces,now,data.frame)}finally{data.frame.close()}
      paint(risk.faces,data.people)
      $('people').textContent=data.people?.length??'—'
      $('count').textContent=risk.faces.length;$('ms').textContent=data.ms+' ms'
      total++
      if(now-last>=1000){$('fps').textContent=(total*1000/(now-last)).toFixed(1)+' FPS';total=0;last=now}
      // Align the next sample with a pending alert instead of waiting a full tick.
      let wait=100+sent-performance.now()
      if(!risk.active&&risk.tracks.length){
        const due=Math.min(...risk.tracks.map(f=>f.since))+delay.value*1000
        wait=Math.min(wait,due-performance.now())
      }
      worker.postMessage({wait:Math.max(0,wait)})
    }
    worker.postMessage({urls,body:body.checked})
  }catch(e){
    if(id===run)stop(({NotAllowedError:'摄像头权限被拒绝，请允许 Peeker Lite 访问摄像头。',NotReadableError:'摄像头被占用，请关闭其他使用摄像头的程序。',NotFoundError:'没有可用的摄像头。'})[e.name]||e.message)
  }
}
device.onchange=()=>{pref('device',device.value);if(stream){stop();start()}}
function evaluateFrame(faces,now,frame){
  const duration=delay.value*1000
  const next=risk.update(faces,now,duration,selecting),trigger=risk.trigger
  active=next
  display(trigger)
  trackingStatus(now)
  if(risk.tracker.expired&&!selecting)hint('手动锁定已失效，正在自动识别本人',5000)
  if(trigger){
    const saved=captureEnabled&&capturePhoto(frame,risk.tracks.filter(f=>now-f.since>=duration))
    if(saved)saved.catch(photoError)
    alarm(false)
    return saved
  }
}
$('start').onclick=()=>stream||starting?stop():start()
$('hide').onclick=()=>{
  video.hidden=!video.hidden;$('boxes').width=0
  $('hide').textContent=video.hidden?'显示画面':'隐藏画面'
  $('state').textContent=video.hidden?'● 监测中 · 画面已隐藏':'● 监测中'
}
window.addEventListener('pagehide',()=>stop())
if(navigator.mediaDevices)cameras().catch(()=>{})
const art=$('art').getContext('2d')
art.translate(280,200)
for(let r=50;r<=192;r+=35){
  art.strokeStyle='#295155';art.beginPath();art.arc(0,0,r,0,7);art.stroke()
}
art.strokeStyle='#64edc3';art.lineWidth=4
for(const x of [-1,1])for(const y of [-1,1]){
  art.beginPath();art.moveTo(110*x,132*y);art.lineTo(158*x,132*y);art.lineTo(158*x,85*y);art.stroke()
}
for(let i=-13;i<=13;i++)for(let j=-12;j<=12;j++){
  const y=i/13,x=j/12
  if(x*x+y*y>1)continue
  const z=Math.sqrt(1-x*x-y*y)
  art.fillStyle='rgba(113,246,209,'+(.18+.8*z)+')'
  art.beginPath();art.arc(x*109*(1-.27*y)+z*14,y*144,2.4,0,7);art.fill()
}
art.shadowBlur=22;art.shadowColor='#50ffd5';art.fillStyle='#90ffda';art.fillRect(-155,-21,310,3)

const boxes=$('boxes')
let selecting=false,wasHidden=false,pickTimer,hintTimer,hoverPoint,drawnAt=-Infinity,drawnFaces=[]
function hint(text='',ms=0){
  clearTimeout(hintTimer)
  $('ownerHint').hidden=!text
  $('ownerHint').textContent=text
  if(ms)hintTimer=setTimeout(()=>hint(),ms)
}
function trackingStatus(now){
  const tr=risk.tracker,live=!!stream&&!starting
  const mode=tr.source==='MANUAL'?'手动':'自动'
  const timer=t=>Math.max(0,(now-t)/1000).toFixed(1)
  const state=!live?'STOPPED':selecting?'SELECTING':tr.state
  const message={
    STOPPED:'待机',SELECTING:'请点击自己的人脸',
    SEARCHING:'正在识别本人'+(tr.samples?' · '+timer(tr.since)+'/2 秒':''),
    AMBIGUOUS:'多人入镜，请指定本人',
    LOST:'暂时未找到本人 · '+timer(tr.lastSeen)+'/3 秒',
    LOCKED:'已锁定本人 · '+mode
  }[state]
  $('ownerBadge').hidden=!live
  const source=!live?'':selecting?'选择中':tr.source==='MANUAL'?'手动指定':'自动识别'
  if($('ownerSource').textContent!==source)$('ownerSource').textContent=source
  for(const id of ['ownerBadge','ownerState']){
    const el=$(id)
    if(el.textContent!==message)el.textContent=message
    if(el.dataset.state!==state)el.dataset.state=state
  }
  $('pickOwner').disabled=$('manual').disabled=!live
  $('relock').disabled=$('hide').disabled=!live||selecting
}
function finishPicking(){
  clearTimeout(pickTimer)
  if(!selecting)return
  selecting=false
  hoverPoint=null
  video.hidden=wasHidden
  $('state').textContent=wasHidden?'● 监测中 · 画面已隐藏':'● 监测中'
  boxes.width=0
  boxes.style.cursor=''
  $('pickOwner').textContent='指定本人'
  $('manual').textContent='手动指定'
  hint()
  display()
  trackingStatus(performance.now())
}
function chooseOwner(){
  if(selecting)return finishPicking()
  if(!stream||starting)return
  selecting=true
  wasHidden=video.hidden
  video.hidden=false
  $('state').textContent='● 监测中'
  active=false;display()
  risk.tracks=[]
  drawnAt=-Infinity
  $('pickOwner').textContent=$('manual').textContent='取消指定'
  trackingStatus(performance.now())
  hint('请点击画面中属于你的人脸框 · Esc 取消')
  pickTimer=setTimeout(finishPicking,15000)
}
$('pickOwner').onclick=$('manual').onclick=chooseOwner
$('relock').onclick=()=>{
  risk.reset();active=false;display()
  trackingStatus(performance.now())
  hint('正在重新识别本人',2000)
}
function underPointer(point){
  return point&&hitFace(drawnFaces,boxes.getBoundingClientRect(),boxes.width,boxes.height,point.clientX,point.clientY)
}
boxes.onpointermove=e=>{if(selecting)hoverPoint=e}
boxes.onpointerleave=()=>hoverPoint=null
boxes.onclick=e=>{
  if(!selecting)return
  const t=performance.now(),f=underPointer(e)
  if(t-drawnAt>300)return hint('检测结果已过期，请等待画面更新后重新选择')
  if(!f)return hint('请点击清晰可见的人脸框中心 · Esc 取消')
  risk.clearEvent()
  risk.tracker.select(f,t)
  active=false;display()
  finishPicking()
  hint('已手动锁定本人',3000)
}
window.addEventListener('keydown',e=>{if(selecting&&e.key==='Escape')finishPicking()})
document.addEventListener('visibilitychange',()=>{if(document.hidden)finishPicking()})
for(const id of ['about','history'])$(id).addEventListener('click',finishPicking)
window.chrome.webview.addEventListener('message',e=>{if(e.data==='hidden')finishPicking()})
