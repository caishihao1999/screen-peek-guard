const fs=require('fs'),z=require('zlib')
process.chdir(__dirname+'/renderer')
const read=p=>fs.readFileSync(p,'utf8')
const names=['Apache-2.0.txt','AGPL-3.0.txt','ONNX-Runtime-LICENSE.txt',
  'ONNX-Runtime-ThirdPartyNotices.txt','WebView2-LICENSE.txt','WebView2-NOTICE.txt']
const notices={'来源与致谢':read('../../THIRD_PARTY_NOTICES.md')}
for(const name of names){
  const text=read('../../licenses/'+name)
  if(!text.trim()||text.includes('\uFFFD'))throw Error('Invalid notice: '+name)
  notices[name]=text
}
const noticeJSON=JSON.stringify(notices).replace(/</g,'\\u003c')
const pack={}
for(const file of ['worker.js','vendor/body.js','vendor/ort.wasm.min.js','vendor/ort-wasm-simd.wasm','vendor/person.onnx','vendor/vision_bundle.mjs','vendor/vision_wasm_internal.js','vendor/vision_wasm_internal.wasm','vendor/face_landmarker.task'])
  pack[file]=z.gzipSync(fs.readFileSync(file)).toString('base64')
const html=read('panel.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
  .replace('<script src="risk.js"></script>',()=>'<script>const packed='+JSON.stringify(pack)+';\n'+read('owner-tracker.js')+'\n'+read('risk.js')+'</script>')
  .replace('<script src="app.js"></script>',()=>'<script>'+read('app.js')+'</script>')
  .replace('</body>',()=>'<script>const notices='+noticeJSON+';\n'+read('bridge.js')+'\n'+read('photos.js')+'</script></body>')
fs.mkdirSync('../../build/native',{recursive:true})
fs.writeFileSync('../../build/native/page.html',html)
