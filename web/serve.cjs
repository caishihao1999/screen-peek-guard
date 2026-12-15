/* Optional loopback static server for browsers that restrict file notifications. */
const http=require('http'),fs=require('fs'),path=require('path')
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.onnx':'application/octet-stream','.task':'application/octet-stream','.css':'text/css'}
const files=new Set(['index.html','style.css','risk.js','app.js','worker.js',...fs.readdirSync(path.join(__dirname,'vendor')).map(f=>'vendor/'+f)])
const host='127.0.0.1',port=8765
http.createServer((req,res)=>{
  const file=req.url==='/'?'index.html':req.url.slice(1)
  if(req.headers.host!==host+':'+port||req.method!=='GET'||!files.has(file)){
    res.writeHead(404);res.end();return
  }
  res.setHeader('Content-Type',types[path.extname(file)])
  fs.createReadStream(path.join(__dirname,file)).on('error',()=>res.destroy()).pipe(res)
}).listen(port,host,()=>console.log('http://'+host+':'+port))
