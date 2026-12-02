// writes a solid-colour PNG: node mkpng.js out.png size
const zlib=require('zlib'),fs=require('fs');const [out,sz]=[process.argv[2],+process.argv[3]];
const crcT=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crcT[n]=c>>>0}
const crc=b=>{let c=0xffffffff;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return(c^0xffffffff)>>>0};
const ch=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c])};
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(sz,0);ihdr.writeUInt32BE(sz,4);ihdr[8]=8;ihdr[9]=2;
const row=Buffer.alloc(1+sz*3);for(let x=0;x<sz;x++){row[1+x*3]=30;row[2+x*3]=20;row[3+x*3]=60}
const raw=Buffer.concat(Array.from({length:sz},()=>row));
fs.writeFileSync(out,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',ihdr),ch('IDAT',zlib.deflateSync(raw)),ch('IEND',Buffer.alloc(0))]));
