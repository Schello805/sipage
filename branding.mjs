import crypto from 'node:crypto';
export function decodeLogo(input){
 if(typeof input?.base64!=='string'||input.base64.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64))throw new Error('Bitte eine gültige Bilddatei hochladen (maximal 2 MB).');
 const bytes=Buffer.from(input.base64,'base64');if(bytes.length>2*1024*1024)throw new Error('Das Logo darf maximal 2 MB groß sein.');let type;
 if(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR'){const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);if(!w||!h||w>8192||h>8192)throw new Error('Das Bild darf maximal 8192 × 8192 Pixel groß sein.');type='png';}
 else if(bytes.length>4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217)type='jpg';
 else if(bytes.length>=30&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')type='webp';
 if(!type)throw new Error('Bitte PNG, JPEG oder WebP verwenden. SVG-Dateien werden nicht als Upload angenommen.');
 const hash=crypto.createHash('sha256').update(bytes).digest('hex');return {bytes,file:hash+'.'+type,url:'/branding/'+hash+'.'+type,mime:{png:'image/png',jpg:'image/jpeg',webp:'image/webp'}[type]};
}
