// Build the Peeker Lite shield and split aperture at each Windows icon size.
const sizes=[16,24,32,48,64,128,256]
const header=Buffer.alloc(6+16*sizes.length)
header.writeUInt16LE(1,2)
header.writeUInt16LE(sizes.length,4)
const chunks=[header]
let offset=header.length
function sample(x,y){
  const ax=Math.abs(x)
  if(y<-.91+.32*ax || ax>.83 || y>.94-.92*ax*ax || (y>0&&ax>.83-.2*y*y))return null
  const r=Math.hypot(x,y+.055)
  if(r<.14)return [255,255,255]
  if(r<.30||r>.46&&ax<.735&&y>-.79+.32*ax&&y<.795-ax*ax)return [12,34,54]
  return y<.06?[84,244,192]:[51,177,252]
}
for(const [i,n] of sizes.entries()){
  const mask=Math.ceil(n/32)*4, end=40+n*n*4
  const buf=Buffer.alloc(end+n*mask)
  for(const [j,v] of [40,n,n*2,0x200001,0,n*n*4].entries())buf.writeUInt32LE(v,j*4)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const p=40+4*((n-1-y)*n+x),rgb=[0,0,0]
    let count=0
    for(let a=0;a<4;a++)for(let b=0;b<4;b++){
      const c=sample((x+(a+.5)/4)*2/n-1,(y+(b+.5)/4)*2/n-1)
      if(c){count++;for(let k=0;k<3;k++)rgb[k]+=c[k]}
    }
    if(count)for(let k=0;k<3;k++)buf[p+k]=Math.round(rgb[2-k]/count)
    else buf[end+(n-1-y)*mask+(x>>3)]|=128>>(x%8)
    buf[p+3]=Math.round(255*count/16)
  }
  const p=6+16*i
  header[p]=header[p+1]=n%256
  header.writeUInt16LE(1,p+4);header.writeUInt16LE(32,p+6)
  header.writeUInt32LE(buf.length,p+8);header.writeUInt32LE(offset,p+12)
  chunks.push(buf);offset+=buf.length
}
require('fs').writeFileSync(__dirname+'/peeker.ico',Buffer.concat(chunks))
