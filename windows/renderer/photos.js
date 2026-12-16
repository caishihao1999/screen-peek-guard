const pendingPhotos=new Map()
let serial=0,captureEnabled=false,records=[],filtered=[],limit=24,current='',zoom=1
const album=$('album'),viewer=$('viewer'),gallery=$('gallery')
const errors={
  pick:'无法使用此目录，请选择可写的本地文件夹。',
  enable:'无法保存设置，请检查文件夹权限。',
  list:'无法读取抓拍目录，请检查磁盘和目录权限后刷新。',
  save:'抓拍保存失败，请检查目录、写入权限和磁盘剩余空间。监测仍在继续。',
  delete:'部分记录无法删除，请刷新后检查文件是否被占用。'
}
function photoError(e){
  const box=$('photoError')
  ;(viewer.open?viewer:album.open?album:document.body).append(box)
  box.hidden=false
  box.textContent=e.message+'　×'
  box.onclick=()=>box.hidden=true
}
function nativePhoto(op,value=''){
  return new Promise((resolve,reject)=>{
    const key='photo:'+(++serial)
    pendingPhotos.set(key,{resolve,reject,op})
    send(key+'|'+op+'|'+value)
  })
}
host.addEventListener('message',({data})=>{
  if(data==='history')return $('history').click()
  if(data==='folder')return $('folder').value?$('openFolder').click():$('history').click()
  const i=data.indexOf('|'),key=data.slice(0,i),request=pendingPhotos.get(key)
  if(!request)return
  pendingPhotos.delete(key)
  if(data.startsWith('|ok|',i))request.resolve(data.slice(i+4))
  else request.reject(Error(errors[request.op]||'无法打开图片或目录，请刷新后重试。'))
})
const two=n=>String(n).padStart(2,'0')
async function capturePhoto(frame,faces){
  const now=new Date()
  const day=[now.getFullYear(),two(now.getMonth()+1),two(now.getDate())].join('-')
  const time=[now.getHours(),now.getMinutes(),now.getSeconds()].map(two).join(':')
  const key=day.replace(/-/g,'')+'_'+time.replace(/:/g,'')+'_'+String(now.getMilliseconds()).padStart(3,'0')
  const {width:w,height:h}=frame,canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d')
  ctx.setTransform(-1,0,0,1,w,0)
  ctx.drawImage(frame,0,0)
  ctx.resetTransform()
  ctx.strokeStyle='#ff2020'
  ctx.lineWidth=Math.max(2,w/260)
  for(const f of faces)ctx.strokeRect((1-f.r)*w,f.y*h,(f.r-f.x)*w,(f.b-f.y)*h)
  const size=Math.max(12,Math.round(w/45)),stamp=day+' '+time
  ctx.font='bold '+size+'px monospace'
  ctx.fillStyle='#000b'
  ctx.fillRect(0,0,ctx.measureText(stamp).width+size,2*size)
  ctx.fillStyle='white'
  ctx.fillText(stamp,size/2,size*1.35)
  const blob=await canvas.convertToBlob({type:'image/jpeg',quality:.92})
  const encoded=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(Error(errors.save))
    reader.readAsDataURL(blob)
  })
  const id=await nativePhoto('save',key+'|'+encoded)
  if(!records.includes(id))records.unshift(id)
  renderPhotos()
  return id
}
function dayOf(id){return id.slice(7,11)+'-'+id.slice(11,13)+'-'+id.slice(13,15)}
function timeOf(id){return id.slice(16,18)+':'+id.slice(18,20)+':'+id.slice(20,22)}
async function refreshPhotos(){
  records=(await nativePhoto('list')).split('\n').filter(Boolean).sort().reverse()
  renderPhotos()
}
async function settings(op,arg){
  $('capture').disabled=$('choose').disabled=true
  try{
    if(op)await nativePhoto(op,arg)
  }catch(e){photoError(e)}
  finally{
    const state=await nativePhoto('state')
    captureEnabled=$('capture').checked=state[0]==='1'
    const path=state.slice(1)
    if(path!==$('folder').value){records=[];limit=24;renderPhotos()}
    $('folder').value=$('folder').title=$('location').textContent=path
    $('openFolder').disabled=$('browse').disabled=!path
    $('capture').disabled=$('choose').disabled=false
    await refreshPhotos()
  }
}
$('capture').onchange=()=>settings($('folder').value?'enable':'pick',$('capture').checked?'1':'0').catch(photoError)
$('choose').onclick=()=>settings('pick',captureEnabled?'1':'0').catch(photoError)
$('openFolder').onclick=$('browse').onclick=()=>nativePhoto('open').catch(photoError)
$('history').onclick=()=>{
  if(!album.open)album.showModal()
  limit=24
  refreshPhotos().catch(photoError)
}
$('refresh').onclick=()=>refreshPhotos().catch(photoError)
$('back').onclick=()=>album.close()
album.onclose=()=>{gallery.replaceChildren();if(!$('photoError').hidden)document.body.append($('photoError'))}
$('dates').onchange=()=>{limit=24;renderPhotos()}
$('more').onclick=()=>{limit+=24;renderPhotos()}
async function removePhotos(ids){
  if(!confirm('确认删除'+(ids.length===1?'这张图片':'当前目录全部 '+ids.length+' 张抓拍图片')+'？部分磁盘不支持回收站，删除后可能无法恢复。'))return
  try{await nativePhoto('delete',ids.join('\n'))}
  catch(e){photoError(e)}
  await refreshPhotos()
}
$('clearAll').onclick=()=>removePhotos(records.slice()).catch(photoError)
function element(tag,text){
  const el=document.createElement(tag)
  if(text)el.textContent=text
  return el
}
function photoBlob(data){
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
  return new Blob([bytes],{type:'image/jpeg'})
}
function picture(img,data){
  const url=URL.createObjectURL(photoBlob(data))
  img.onload=img.onerror=()=>URL.revokeObjectURL(url)
  img.src=url
}
function card(id){
  const item=element('article'),button=element('button'),img=element('img')
  img.alt='读取中…'
  button.append(img)
  button.onclick=()=>preview(id)
  const bar=element('div',timeOf(id)),del=element('button','删除')
  del.className='danger';bar.className='head'
  del.onclick=()=>removePhotos([id]).catch(photoError)
  bar.append(del);item.append(button,bar)
  item.dataset.id=id
  nativePhoto('thumb',id).then(data=>{if(item.isConnected)picture(img,data)})
    .catch(()=>img.alt='图片不可用，请刷新')
  return item
}
function renderPhotos(){
  $('history').textContent='历史记录 · '+records.length
  if(!album.open)return
  const select=$('dates'),selected=select.value
  const counts=new Map()
  for(const id of records)counts.set(dayOf(id),(counts.get(dayOf(id))||0)+1)
  select.replaceChildren(new Option('全部日期',''))
  for(const key of counts.keys())select.add(new Option(key,key))
  if(counts.has(selected))select.value=selected
  filtered=records.filter(id=>!select.value||dayOf(id)===select.value)
  $('amount').textContent='共 '+filtered.length+' 张'
  $('clearAll').disabled=!records.length
  $('more').hidden=filtered.length<=limit
  const old=new Map([...gallery.querySelectorAll('article')].map(el=>[el.dataset.id,el]))
  gallery.replaceChildren()
  let last,grid
  for(const id of filtered.slice(0,limit)){
    const day=dayOf(id)
    if(day!==last){
      last=day
      grid=element('div');grid.className='grid'
      gallery.append(element('strong',day+'　'+counts.get(day)+' 张'),grid)
    }
    grid.append(old.get(id)||card(id))
  }
  if(!filtered.length)gallery.textContent=$('folder').value?'暂无抓拍记录':'请先在监测设置中选择保存目录。'
  if(viewer.open){
    if(!filtered.includes(current))viewer.close()
    else updatePosition()
  }
}
function updatePosition(){
  const n=filtered.indexOf(current)
  $('position').textContent='第 '+(n+1)+' / '+filtered.length+' 张'
  $('prev').disabled=n<=0;$('next').disabled=n>=filtered.length-1
}
function preview(id){
  current=id
  if(!viewer.open)viewer.showModal()
  updatePosition()
  $('stamp').textContent=dayOf(id)+' '+timeOf(id)
  const img=$('original')
  img.removeAttribute('src')
  resizePhoto(1)
  nativePhoto('image',id).then(data=>{if(current===id)picture(img,data)}).catch(photoError)
}
function resizePhoto(value){
  zoom=Math.max(.5,Math.min(8,value))
  $('original').style.width=$('original').style.height=100*zoom+'%'
  const v=$('viewport')
  v.scrollLeft=(v.scrollWidth-v.clientWidth)/2
  v.scrollTop=(v.scrollHeight-v.clientHeight)/2
}
$('larger').onclick=()=>resizePhoto(zoom*1.25)
$('smaller').onclick=()=>resizePhoto(zoom/1.25)
$('resetZoom').onclick=()=>resizePhoto(1)
$('viewport').onwheel=e=>{e.preventDefault();resizePhoto(zoom*(e.deltaY<0?1.25:.8))}
$('prev').onclick=()=>preview(filtered[filtered.indexOf(current)-1])
$('next').onclick=()=>preview(filtered[filtered.indexOf(current)+1])
$('closeImage').onclick=()=>viewer.close()
$('locate').onclick=()=>nativePhoto('locate',current).catch(photoError)
$('remove').onclick=()=>removePhotos([current]).catch(photoError)
viewer.onclose=()=>{current='';$('original').removeAttribute('src');if(!$('photoError').hidden)album.append($('photoError'))}
viewer.onkeydown=e=>{
  if(e.key==='ArrowLeft')$('prev').click()
  if(e.key==='ArrowRight')$('next').click()
}
const photoReady=settings()
photoReady.catch(photoError)

async function testPhotos(frame){
  function expect(value,label){if(!value)throw Error(label)}
  await photoReady
  expect(!captureEnabled&&!records.length,'defaults')
  await settings('pick','1')
  expect(captureEnabled,'enable')
  await nativePhoto('verify')
  delay.value=.8
  video.hidden=true
  $('draw').checked=false
  $('sound').checked=$('notify').checked=false
  $('test').click();$('alert').click()
  expect(!shown,'test not latched')
  const face=x=>({x,r:x+.1,y:.3,b:.5,area:.02,yaw:0,pitch:0})
  function step(t,other=true){
    const faces=[{...face(.3),r:.7,area:.2}]
    if(other)faces.push(face(.1),face(.75))
    if(t===800)faces.push(face(.85))
    return evaluateFrame(faces,t,frame)
  }
  for(let t=-2100;t<0;t+=100)expect(!step(t,false),'lock')
  for(let t=0;t<800;t+=100)expect(!step(t),'early')
  const first=await step(800)
  expect(first&&records.length===1,'first')
  expect(shown,'visible on trigger')
  for(let t=900;t<=31000;t+=100)expect(!step(t),'duplicate')
  $('alert').click()
  expect(!shown,'acknowledged')
  expect(!step(31100),'dismiss')
  step(31200,false);step(32300,false)
  album.showModal()
  for(let t=32400;t<33200;t+=100)step(t)
  const second=await step(33200)
  send('checkEyeOn')
  step(33300,false);step(34400,false)
  expect(!risk.active&&!shown,'automatic clear')
  send('checkEyeOff')
  delay.value=0
  const third=await step(34500)
  expect(third&&records.length===3&&shown,'third capture')
  send('hideEyeTest')
  await new Promise(resolve=>setTimeout(resolve,850))
  send('checkEyeOn')
  await nativePhoto('delete',third)
  captureEnabled=false
  evaluateFrame([],34600,frame)
  expect(!shown,'lost owner')
  step(34700)
  expect(shown&&!risk.trigger,'resume without duplicate')
  for(let t=35000;t<50000;t+=1500){
    step(t,false);step(t+1000,false)
    send('checkEyeOff')
    step(t+1100)
    expect(shown&&risk.trigger,'repeat')
    send('clear:'+(eyeSequence-1))
    send('checkEyeOn')
  }
  captureEnabled=true
  await refreshPhotos()
  expect(second&&records.length===2&&gallery.querySelectorAll('article').length===2,'rearm')
  const thumb=await nativePhoto('thumb',first)
  expect(thumb.startsWith('/9j/'),'WIC')
  preview(first)
  const original=await createImageBitmap(photoBlob(await nativePhoto('image',first)))
  const c=new OffscreenCanvas(640,360).getContext('2d')
  c.drawImage(original,0,0)
  const pixel=x=>c.getImageData(x,140,1,1).data[0]
  expect(original.width===640&&original.height===360&&
    c.getImageData(620,320,1,1).data[2]>200,'mirror')
  expect(pixel(512)>120&&pixel(96)>120&&pixel(192)<50&&pixel(32)<50,'boxes')
  const jpeg=await nativePhoto('image',first)
  const stamp=first.slice(7,26)
  for(let i=0;i<23;i++)await nativePhoto('save',stamp+'|'+jpeg)
  await refreshPhotos()
  expect(records.length===25&&gallery.querySelectorAll('article').length===24&&!$('more').hidden,'page')
  $('more').click()
  expect(gallery.querySelectorAll('article').length===25&&$('more').hidden,'more')
  await nativePhoto('delete',records.filter(id=>id!==first&&id!==second).join('\n'))
  original.close();viewer.close();album.close()
  await settings('enable','0')
  expect(!captureEnabled&&records.length===2,'disable')
  await nativePhoto('image','../capture.dat').then(()=>expect(false,'path'),()=>{})
  await nativePhoto('delete',first)
  await refreshPhotos()
  expect(records.length===1&&records[0]===second,'single delete')
  await nativePhoto('delete',second)
  await refreshPhotos()
  expect(!records.length,'empty')
  active=false;risk.reset();display()
}
