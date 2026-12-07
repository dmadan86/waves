// node xclip-audio.mjs out.wav '{"cuts":[..],"total":8,"payStart":3.6,"endStart":7}'  calm pads + soft thump/tick/whoosh on every cut
import fs from 'node:fs';
const P=JSON.parse(process.argv[3]);const SR=44100,DUR=P.total,N=Math.round(SR*DUR),L=new Float32Array(N),R=new Float32Array(N);
const sm=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
let seed=11;const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const CH=[[130.81,196,246.94,293.66,329.63,65.41],[110,164.81,196,246.94,261.63,55]],CT=[[-1,P.payStart+1],[P.payStart-1,DUR+2]];
CH.forEach((c,ci)=>c.forEach((f,k)=>{const g=(k===5?.55:.16)/(1+k*.1);const [a,b]=CT[ci];
  for(let i=0;i<N;i++){const t=i/SR,env=sm((t-a)/1.4)*(1-sm((t-(b-1.4))/1.4));if(env<=0)continue;
    for(const[d,ch]of[[.997,L],[1.003,R]]){const p=2*Math.PI*f*d*t;ch[i]+=g*env*(Math.sin(p)+.25*Math.sin(2*p))*.5}}}));
const add=(s,v)=>{if(s>=0&&s<N){L[s]+=v;R[s]+=v}};
for(const t0 of P.cuts){const s=Math.floor(t0*SR);
  // soft thump on the cut
  for(let j=0;j<SR*.2&&s+j<N;j++){const t=j/SR,f=50+70*Math.exp(-t*30);add(s+j,.5*Math.exp(-t*16)*Math.sin(2*Math.PI*f*t))}
  // tick
  for(let j=0;j<SR*.03&&s+j<N;j++)add(s+j,.12*(rnd()*2-1)*Math.exp(-j/SR*160));
  // whoosh: noise through a rising low-pass, ending at the cut
  const wl=Math.floor(SR*.22);let y=0;for(let j=0;j<wl;j++){const u=j/wl,a=.02+.5*u*u,idx=s-wl+j;y+=a*((rnd()*2-1)-y);add(idx,y*.5*Math.sin(Math.PI*u)*.6)}}
for(const[t0,f]of[[P.payStart,783.99],[P.endStart,523.25],[P.endStart,783.99]]){const s=Math.floor(t0*SR);for(let j=0;j<SR*1.4&&s+j<N;j++){const t=j/SR,e=Math.min(1,t/.006)*Math.exp(-t*3);const v=.2*e*(Math.sin(2*Math.PI*f*t)+.3*Math.sin(4*Math.PI*f*t)*Math.exp(-t*5));add(s+j,v)}}
const D=Math.floor(SR*.3);for(let i=D;i<N;i++){L[i]+=.25*R[i-D];R[i]+=.25*L[i-D]}
let pk=0;for(let i=0;i<N;i++){const t=i/SR,f=sm(t/.15)*(1-sm((t-(DUR-.5))/.5));L[i]*=f;R[i]*=f;pk=Math.max(pk,Math.abs(L[i]),Math.abs(R[i]))}
const sc=.8/pk,buf=Buffer.alloc(44+N*4);buf.write('RIFF',0);buf.writeUInt32LE(36+N*4,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(2,22);buf.writeUInt32LE(SR,24);buf.writeUInt32LE(SR*4,28);buf.writeUInt16LE(4,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(N*4,40);
for(let i=0;i<N;i++){buf.writeInt16LE(Math.round(L[i]*sc*32767),44+i*4);buf.writeInt16LE(Math.round(R[i]*sc*32767),46+i*4)}
fs.writeFileSync(process.argv[2],buf);
