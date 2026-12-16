let enabled=false
function parse(result){
    return result.faceLandmarks.map((points,i)=>{
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
      const x=Math.min(...xs),y=Math.min(...ys),r=Math.max(...xs),b=Math.max(...ys)
      const m=result.facialTransformationMatrixes[i]?.data
      return {x,y,r,b,area:(r-x)*(b-y),
        yaw:m?Math.atan2(-m[2],Math.hypot(m[0],m[1]))*180/Math.PI:90,
        pitch:m?Math.atan2(m[6],m[10])*180/Math.PI:90}
    })
}
let detector
self.onmessage=async({data})=>{
  if(data.wait!==undefined){setTimeout(()=>postMessage({next:true}),data.wait);return}
  const {frame,urls}=data
  try{
    if(urls){
      for(const key in urls)if(urls[key] instanceof Blob)urls[key]=URL.createObjectURL(urls[key])
      const {FaceLandmarker}=await import(urls.sdk)
      const modelAssetBuffer=new Uint8Array(await (await fetch(urls.model)).arrayBuffer())
      const duplicate=data.body?modelAssetBuffer.slice():null
      detector=await FaceLandmarker.createFromOptions(
        {wasmLoaderPath:urls.loader,wasmBinaryPath:urls.wasm},
        {baseOptions:{modelAssetBuffer,delegate:'CPU'},runningMode:'VIDEO',numFaces:4,
          outputFacialTransformationMatrixes:true})
      if(data.body){
        try{
          importScripts(urls.body)
          await initBody(urls,FaceLandmarker,{wasmLoaderPath:urls.loader,wasmBinaryPath:urls.wasm},duplicate)
          enabled=true
        }catch(e){postMessage({ready:true,warning:String(e)});return}
      }
      postMessage({ready:true})
      return
    }
    const t=performance.now()
    const result=detector.detectForVideo(frame,t)
    const faces=parse(result)
    let output={faces,people:null}
    if(enabled){
      try{output=await supplement(frame,faces,t,parse)}
      catch(e){enabled=false;output.warning=String(e)}
    }
    postMessage({...output,frame,ms:Math.round(performance.now()-t)},[frame])
  }catch(e){postMessage({error:String(e)})}
  finally{frame?.close()}
}
