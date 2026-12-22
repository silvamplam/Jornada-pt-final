// Exif from sharp is the TIFF payload, optionally prefixed by Exif\0\0.
// Read only the two fixed size ASCII time fields of the Exif directory.
export function originalTime(bytes?:Buffer) {
  if (!bytes || bytes.length<20) return;
  const data=bytes.toString("ascii",0,6)==="Exif\0\0"?bytes.subarray(6):bytes;
  const order=data.toString("ascii",0,2);
  if (order!=="II" && order!=="MM") return;
  const short=(n:number)=>order==="II"?data.readUInt16LE(n):data.readUInt16BE(n);
  const long=(n:number)=>order==="II"?data.readUInt32LE(n):data.readUInt32BE(n);
  if (short(2)!==42) return;
  function tag(start:number,id:number,type:number,size:number) {
    if (start<8 || start+2>data.length) return;
    const count=short(start);
    if (count>1024 || start+2+count*12>data.length) return;
    let found:number|undefined;
    for(let i=0;i<count;i++) {
      const row=start+2+12*i;
      if (short(row)!==id) continue;
      if (found!==undefined || short(row+2)!==type || long(row+4)!==size) return;
      found=long(row+8);
    }
    return found;
  }
  const exif=tag(long(4),0x8769,4,1);
  if (!exif) return;
  const stamps=[0x9003,0x9004].map(id=>{
    const offset=tag(exif,id,2,20);
    if (!offset || offset+20>data.length || data[offset+19]!==0) return;
    return data.toString("latin1",offset,offset+19);
  });
  const a=stamps[0];
  return a && a===stamps[1] && /^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(a)?a:undefined;
}
