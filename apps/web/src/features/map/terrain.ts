// Fictitious coast. Relief and cloud bands have no bearing on assessment.
let cached: ImageData | undefined;
export function paintTerrain(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (!cached) cached = landscape(ctx);
  ctx.putImageData(cached, 0, 0);
}
function landscape(ctx: CanvasRenderingContext2D) {
  const frame = ctx.createImageData(1000,410);
  const data = frame.data;
  let seed = 538713;
  const noise = Float32Array.from({length: 65536}, () =>
    (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 2147483648-1);
  function field(x: number,y: number) {
    const X=Math.floor(x), Y=Math.floor(y);
    let u=x-X, v=y-Y;
    u*=u*(3-2*u); v*=v*(3-2*v);
    const a=((Y & 255)<<8), b=(((Y+1)&255)<<8), i=X&255, j=(X+1)&255;
    return (noise[a+i]*(1-u)+noise[a+j]*u)*(1-v)+(noise[b+i]*(1-u)+noise[b+j]*u)*v;
  }
  const clamp=(a:number)=>Math.max(0, Math.min(1,a));
  const prev = new Float32Array(1000);
  for (let y=0; y<410; y++) {
    let left=0;
    for (let x=0; x<1000; x++) {
      const a=field(x/135+11,y/108), b=field(x/42,y/34), c=field(x/14,y/11), d=field(x/5,y/4), e=field(x/2,y/2);
      const coast=(x-468)/446 - .56*Math.sin(y/77)+a*.75+b*.37+c*.17+d*.075+e*.04;
      const height=Math.abs(field(x/80,y/62+84)*.52+b*.25+c*.13+d*.06+e*.04);
      const shade=Math.max(-46,Math.min(52,(height*2-left-prev[x])*346));
      left=prev[x]=height;
      const hill=clamp((height-.26)*2.4);
      const ice=clamp((height-.51)*6);
      const sea=clamp(1+coast*2.4);
      const light=b*12+c*8+d*5+e*5;
      let r,g,bl;
      if (coast>0) {
        const beach=clamp(1-coast*22);
        r=57+hill*110+ice*49+shade+light+beach*88;
        g=137+hill*16+ice*54+shade+light+beach*64;
        bl=94+hill*12+ice*100+shade+light+beach*50;
      } else {
        r=16+sea*26+light;
        g=68+sea*101+light;
        bl=147+sea*45+light;
      }
      const spiral=Math.abs(Math.hypot((x-524)*.8,y-109)-95);
      const stripe=Math.abs(y-(409-.39*(x-180)-.00075*(x-400)**2+26*Math.sin(x/61)));
      const east=Math.abs(y-145-.0028*(x-761)**2);
      const band=Math.min(spiral+.33*Math.max(0,y-128),stripe+Math.max(0,x-620),east+Math.max(0,628-x));
      const cloud=clamp(.68-band/97+field(x/36+46,y/25)*.37+field(x/11+81,y/8)*.24+d*.13+e*.08);
      const w=cloud*cloud*.87;
      const idx=(y*1000+x)*4;
      data[idx]=r+(246-r)*w; data[idx+1]=g+(249-g)*w; data[idx+2]=bl+(255-bl)*w; data[idx+3]=255;
    }
  }
  return frame;
}
