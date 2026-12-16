const host=window.chrome.webview
const send=s=>host.postMessage(s)
const credits=$('credits'), chooser=$('noticeName')
for(const name of Object.keys(notices))chooser.add(new Option(name,name))
chooser.onchange=()=>{
  $('noticeText').textContent=notices[chooser.value]
  $('noticeText').scrollTop=0
}
$('about').onclick=()=>{
  chooser.selectedIndex=0
  chooser.onchange()
  credits.showModal()
}
$('notify').checked=pref('nativeNotify')==='true'
$('notify').onchange=()=>pref('nativeNotify',$('notify').checked)
host.addEventListener('message',({data})=>{
  if(data==='about')$('about').click()
  if(data==='dismiss:'+eyeSequence)$('alert').click()
  if(data==='eye:'+eyeSequence+':off'&&shown)display(true)
  if(data==='toggle')$('start').click()
})
async function selfTest(){
  const previous=delay.value
  delay.value=0;delay.oninput()
  if(delay.valueAsNumber!==0||pref('delay')!=='0'||!$('seconds').textContent.includes('立即告警'))throw Error('zero delay')
  delay.value=previous;delay.oninput()
  stream=new MediaStream()
  video.hidden=true
  $('draw').checked=false
  trackingStatus(performance.now())
  const f={x:.6,r:.8,y:.3,b:.7,area:.08}
  for(const [w,h] of [[640,360],[640,480]]){
    $('manual').click()
    if(!selecting||video.hidden)throw Error('pick start')
    paint([f],[],w,h)
    const rect=boxes.getBoundingClientRect()
    const x=rect.left+rect.width/2-.2*Math.min(rect.width,rect.height*w/h)
    const click=()=>boxes.dispatchEvent(new MouseEvent('click',{clientX:x,clientY:rect.top+rect.height/2}))
    drawnAt-=350;click()
    if(!selecting)throw Error('stale pick')
    paint([f],[],w,h);click()
    if(selecting||risk.tracker.owner!==f||!video.hidden||$('draw').checked)throw Error('manual pick')
    $('pickOwner').click()
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
    if(selecting||risk.tracker.owner!==f)throw Error('cancel pick')
    $('relock').click()
    if(risk.tracker.source)throw Error('relock')
  }
  stop()
  $('about').click()
  if(!credits.open||chooser.length!==7)throw Error('Missing notices')
  for(const option of chooser.options){
    chooser.value=option.value
    chooser.onchange()
    if(!$('noticeText').textContent.trim())throw Error('Empty notice')
  }
  credits.close()
  body.checked=true
  await resources()
  const w=new Worker(urls.worker)
  w.onerror=e=>send('fail:'+e.message)
  w.onmessage=({data})=>{
    if(data.warning||data.error)return send('fail:'+(data.warning||data.error))
    if(data.ready){
      const image=new OffscreenCanvas(640,360)
      const ctx=image.getContext('2d')
      ctx.fillRect(0,0,640,360)
      ctx.fillStyle='blue';ctx.fillRect(0,300,60,60)
      const frame=image.transferToImageBitmap()
      w.postMessage({frame},[frame])
    }else if(Array.isArray(data.faces)&&Array.isArray(data.people)){
      w.terminate()
      testPhotos(data.frame).then(()=>{
        data.frame.close()
        $('test').click()
        setTimeout(()=>send(shown?'pass':'fail:overlay'),250)
      }).catch(e=>send('fail:'+e))
    }
  }
  w.postMessage({urls,body:true})
}
send('ready')
