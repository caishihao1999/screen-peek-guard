const $=id=>document.getElementById(id),video=document.querySelector('video')
const risk=new Risk(),title=document.title,urls={}
let stream,worker,run=0,audio,toast,active=false,testTimer,starting=false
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
delay.value=pref('delay')||.8
delay.oninput=()=>{$('seconds').textContent=Number(delay.value).toFixed(1)+' 秒';pref('delay',delay.value)}
delay.oninput()
for(const k of ['draw','sound','notify']){
  $(k).checked=pref(k)==='true'||(k==='draw'&&pref(k)===null)
  $(k).onchange=()=>pref(k,$(k).checked)
}
const allowed=()=>window.Notification&&Notification.permission==='granted'
if(!allowed())$('notify').checked=false
$('notify').onchange=async()=>{
  const el=$('notify')
  info('')
  if(el.checked){
    el.disabled=true
    try{
      if(window.Notification&&isSecureContext)await Notification.requestPermission()
    }catch{}
    el.checked=!!allowed()
    el.disabled=false
    if(!el.checked)info(location.protocol==='file:'?'浏览器未允许本地文件通知。请通过 localhost 或 HTTPS 打开，再授权通知。':'请在浏览器的网站设置中允许通知，并检查系统通知权限。')
    else info('已获得权限。点击“测试告警”检查系统通知。')
  }else toast?.close()
  pref('notify',el.checked)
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
  if($('notify').checked){
    try{
      if(!allowed())throw Error()
      toast?.close()
      const n=new Notification(test?'Peeker · 测试告警':'Peeker · 屏幕提醒',
        {body:test?'此通知用于验证系统提醒。':'检测到另一张脸持续朝向屏幕。',tag:'peeker-alert',silent:true})
      toast=n
      n.onclick=()=>{window.focus();n.close()}
      n.onerror=()=>info('系统通知发送失败，请检查浏览器权限和系统设置。')
      setTimeout(()=>n.close(),8000)
    }catch{info('桌面通知不可用，请重新授权。')}
  }
}
function display(){
  const show=active||!!testTimer
  $('alert').hidden=!show
  $('alert').textContent=active?'◉　疑似有人看屏幕　×':'◉　测试告警　×'
  document.body.classList.toggle('risk',show)
  document.title=show?'● 屏幕提醒 · Peeker':title
}
$('test').onclick=()=>{
  unlock();clearTimeout(testTimer)
  testTimer=setTimeout(()=>{testTimer=null;display()},3000)
  display();alarm(true)
}
$('alert').onclick=()=>{
  if(active)risk.dismissed=true
  active=false;clearTimeout(testTimer);testTimer=null;toast?.close();display()
}
async function asset(file,mime='text/javascript'){
  if(typeof packed==='undefined')return new URL(file,location.href).href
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
  run++;worker?.terminate();worker=null
  stream?.getTracks().forEach(t=>t.stop());stream=null
  video.srcObject=null;video.hidden=false;$('boxes').width=0
  $('hide').disabled=true;$('hide').textContent='隐藏画面'
  $('idle').hidden=false;$('state').className='';$('state').textContent='待机'
  $('start').textContent='▶　开始监测';device.disabled=false
  for(const k of ['count','people','fps','ms'])$(k).textContent='—'
  risk.reset();active=false;starting=false;toast?.close();display();info(msg)
}
function paint(faces,people){
  const c=$('boxes'),w=c.width=video.videoWidth,h=c.height=video.videoHeight
  if(!$('draw').checked||video.hidden)return
  const ctx=c.getContext('2d')
  ctx.lineWidth=2
  ctx.strokeStyle=ctx.fillStyle='#ffcb50'
  ctx.font='bold 14px sans-serif'
  for(const p of people||[]){
    const x=(1-p.r)*w,y=p.y*h
    ctx.strokeRect(x,y,(p.r-p.x)*w,(p.b-p.y)*h)
    ctx.fillText(Math.round(100*p.score)+'%',x+3,Math.max(15,y-4))
  }
  ctx.lineWidth=3
  for(const f of faces){
    ctx.strokeStyle=f.watch?'#ff5466':'#61e4bd'
    ctx.strokeRect((1-f.r)*w,f.y*h,(f.r-f.x)*w,(f.b-f.y)*h)
  }
}
async function start(){
  unlock()
  const id=++run
  starting=true;device.disabled=true;info('');$('state').textContent='正在初始化'
  $('start').textContent='取消启动'
  try{
    if(!navigator.mediaDevices)throw Error('请使用安全的浏览器环境')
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
      if(id!==run)return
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
      const next=risk.update(data.faces,now,delay.value*1000)
      if(next&&!active)alarm(false)
      active=next;display();paint(data.faces,data.people)
      $('people').textContent=data.people?.length??'—'
      $('count').textContent=data.faces.length;$('ms').textContent=data.ms+' ms'
      total++
      if(now-last>=1000){$('fps').textContent=(total*1000/(now-last)).toFixed(1)+' FPS';total=0;last=now}
      worker.postMessage({wait:Math.max(0,100+sent-now)})
    }
    worker.postMessage({urls,body:body.checked})
  }catch(e){
    if(id===run)stop(({NotAllowedError:'摄像头权限被拒绝，请在浏览器设置中允许访问。',NotReadableError:'摄像头被占用，请先退出桌面版 Peeker。',NotFoundError:'没有可用的摄像头。'})[e.name]||e.message)
  }
}
device.onchange=()=>{pref('device',device.value);if(stream){stop();start()}}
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
