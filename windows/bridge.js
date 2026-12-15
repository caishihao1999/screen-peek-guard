const host=window.chrome.webview
const send=s=>host.postMessage(s)
let shown=false
new MutationObserver(()=>{
  const show=!$('alert').hidden
  if(show!==shown){shown=show;send(show?'alert':'clear')}
}).observe($('alert'),{attributes:true,attributeFilter:['hidden']})
$('notify').checked=pref('nativeNotify')==='true'
$('notify').onchange=()=>pref('nativeNotify',$('notify').checked)
const originalAlarm=alarm
alarm=test=>{
  const checked=$('notify').checked
  if(checked)send(test?'testNotice':'notice')
  $('notify').checked=false
  try{originalAlarm(test)}finally{$('notify').checked=checked}
}
host.addEventListener('message',({data})=>{
  if(data==='dismiss')$('alert').click()
  if(data==='toggle')$('start').click()
})
document.querySelector('footer').textContent='关闭窗口后继续在托盘运行，右键托盘图标可退出。画面仅在本机处理。'
async function selfTest(){
  body.checked=true
  await resources()
  const w=new Worker(urls.worker)
  w.onerror=e=>send('fail:'+e.message)
  w.onmessage=({data})=>{
    if(data.warning||data.error)return send('fail:'+(data.warning||data.error))
    if(data.ready){
      const image=new OffscreenCanvas(640,360)
      image.getContext('2d').fillRect(0,0,640,360)
      const frame=image.transferToImageBitmap()
      w.postMessage({frame},[frame])
    }else if(Array.isArray(data.faces)&&Array.isArray(data.people)){
      w.terminate()
      $('test').click()
      setTimeout(()=>send(shown?'pass':'fail:overlay'),250)
    }
  }
  w.postMessage({urls,body:true})
}
send('ready')
