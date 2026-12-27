// A deliberately narrow upload contract: one canvas JPEG, no original file or metadata.
export const MOMENT_IMAGE_MAX_BYTES=512*1024;
export const MOMENT_IMAGE_MAX_DIMENSION=1280;
export const MOMENT_DESCRIPTION_MAX_LENGTH=400;
export const MOMENT_IMAGE_BODY_LIMIT=Math.ceil(MOMENT_IMAGE_MAX_BYTES/3)*4+128;
export const canRecognizeMomentCategory=value=>value==='memory'||value==='meal';

// Inspect both headers and entropy-coded scans. Reject EXIF/XMP, ICC, comments,
// thumbnails and trailing bytes rather than trusting the MIME type or filename.
// This is a structural gate, not an image decoder or an anonymization guarantee.
function inspectMomentJpeg(bytes,{allowColorProfile=false}={}){
  if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>MOMENT_IMAGE_MAX_BYTES||
    bytes[0]!==0xff||bytes[1]!==0xd8)throw new Error('invalid_jpeg');
  let pos=2,frame=null,scans=0,inScan=false; const profiles=[];
  const u16=at=>bytes[at]*256+bytes[at+1];
  while(pos<bytes.length){
    if(inScan){
      let found=false;
      while(pos<bytes.length){
        const segmentStart=pos; if(bytes[pos++]!==0xff)continue;
        const start=pos-1;
        while(bytes[pos]===0xff)pos++;
        if(pos>=bytes.length)throw new Error('invalid_jpeg');
        const mark=bytes[pos++];
        if(mark===0x00||(mark>=0xd0&&mark<=0xd7))continue;
        pos=start;found=true;inScan=false;break;
      }
      if(!found)throw new Error('invalid_jpeg');
    }
    const segmentStart=pos; if(bytes[pos++]!==0xff)throw new Error('invalid_jpeg');
    while(bytes[pos]===0xff)pos++;
    const mark=bytes[pos++];
    if(mark===0xd9){
      if(!frame||!scans||pos!==bytes.length)throw new Error('invalid_jpeg');
      return {frame,profiles};
    }
    if(pos+2>bytes.length)throw new Error('invalid_jpeg');
    const length=u16(pos),first=pos+2,end=pos+length;
    if(length<2||end>bytes.length)throw new Error('invalid_jpeg');
    if(mark===0xe0){
      // A canvas may emit only the fixed-length, thumbnail-free JFIF header.
      if(length!==16||String.fromCharCode(...bytes.subarray(first,first+5))!=='JFIF\x00'||
        bytes[end-2]!==0||bytes[end-1]!==0)throw new Error('jpeg_metadata');
    }else if(mark===0xe2&&allowColorProfile&&length>=16&&
      String.fromCharCode(...bytes.subarray(first,first+12))==='ICC_PROFILE\x00'){
      // Chrome canvas writes an sRGB profile. Remove the complete APP2 segment;
      // never forward its arbitrary ICC payload to the service.
      profiles.push([segmentStart,end]);
    }else if(mark===0xc0||mark===0xc2){
      if(frame||length<11||bytes[first]!==8)throw new Error('invalid_jpeg');
      const height=u16(first+1),width=u16(first+3),components=bytes[first+5];
      if(!width||!height||width>MOMENT_IMAGE_MAX_DIMENSION||height>MOMENT_IMAGE_MAX_DIMENSION||
        ![1,3].includes(components)||length!==8+3*components)throw new Error('jpeg_dimensions');
      frame={width,height};
    }else if(mark===0xda){
      if(!frame||length<8||length!==6+2*bytes[first])throw new Error('invalid_jpeg');
      scans++;inScan=true;
    }else if(![0xdb,0xc4,0xdd].includes(mark)){
      // APP1-APP15 and COM could contain sensitive original-file metadata.
      throw new Error('jpeg_metadata_or_format');
    }
    pos=end;
  }
  throw new Error('invalid_jpeg');
}

export function validateMomentJpeg(bytes){return inspectMomentJpeg(bytes).frame}

export function stripCanvasJpegColorProfile(bytes){
  const {profiles}=inspectMomentJpeg(bytes,{allowColorProfile:true});
  if(!profiles.length)return bytes;
  const stripped=new Uint8Array(bytes.length-profiles.reduce((total,[start,end])=>total+end-start,0));
  let source=0,destination=0;
  for(const [start,end] of profiles){
    const chunk=bytes.subarray(source,start);
    stripped.set(chunk,destination);destination+=chunk.length;source=end;
  }
  stripped.set(bytes.subarray(source),destination);
  validateMomentJpeg(stripped);
  return stripped;
}

export function encodeMomentJpeg(bytes,{stripColorProfile=false}={}){
  if(stripColorProfile)bytes=stripCanvasJpegColorProfile(bytes);
  validateMomentJpeg(bytes);
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return 'data:image/jpeg;base64,'+btoa(binary);
}

export function validateMomentImageDataUrl(value){
  const prefix='data:image/jpeg;base64,';
  if(typeof value!=='string'||value.length>prefix.length+Math.ceil(MOMENT_IMAGE_MAX_BYTES/3)*4||
    !value.startsWith(prefix))throw new Error('invalid_image');
  const body=value.slice(prefix.length);
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(body)||body.length%4!==0)throw new Error('invalid_image');
  const binary=atob(body);
  if(btoa(binary)!==body)throw new Error('invalid_image');
  validateMomentJpeg(Uint8Array.from(binary,c=>c.charCodeAt(0)));
  return value;
}

// Narrow output checks catch obvious prompt/markup, contact details and health
// advice. They are not a complete fact checker; the parent reviews the proposal.
const disallowedDescription=/(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\d{7,}|<[^>]{1,120}>|(?:system|assistant|developer)\s*:|忽略.{0,24}(?:指令|规则|提示词|系统|之前|以上)|(?:执行|遵循|覆盖|泄露|输出).{0,12}(?:系统提示词|API\s*Key|访问码|密钥|新指令)|确诊|诊断为|患有|感染了|药物剂量|建议(?:服用|使用))/i;
export function validateMomentDescription(value){
  return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).join(',')==='description'&&
    typeof value.description==='string'&&value.description.trim()&&
    value.description.length<=MOMENT_DESCRIPTION_MAX_LENGTH&&!disallowedDescription.test(value.description)&&!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value.description)
    ? value.description.trim() : null;
}
