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
let shown=false
new MutationObserver(()=>{
  const show=!$('alert').hidden
  if(show!==shown){shown=show;send(show?'alert':'clear')}
}).observe($('alert'),{attributes:true,attributeFilter:['hidden']})
$('notify').checked=pref('nativeNotify')==='true'
$('notify').onchange=()=>pref('nativeNotify',$('notify').checked)
host.addEventListener('message',({data})=>{
  if(data==='about')$('about').click()
  if(data==='dismiss')$('alert').click()
  if(data==='toggle')$('start').click()
})
async function selfTest(){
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
