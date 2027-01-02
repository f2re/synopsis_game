// Integer, unpremultiplied RGBA. The same drawing pass is used in Node and in
// the fitting. Every source tile has its own padding, origin and draw order.
export const heroRevision = 'station-r19';
const names = ['sasha','varya','misha','lera','zhenya'];
const haircuts = ['short','wave','bob','curl','long'];
const tops = ['center-jacket','field-jacket','shirt','sweater','hoodie'];
const natural = [1,4,0,2,3];
const deskTops = ['sasha','field','misha','lera','zhenya'];
export function deskSheet(a) { return deskTops[index(tops,a.top)]; }
// Short bursts with a pause to read the display, independent of the eyelids.
// Frame zero also serves the reduced-motion, hidden-tab and low-power paths.
export function typingFrame(tick) {
  const beat = tick % 32;
  return beat === 4 || beat === 5 || beat === 8 || beat === 16 || beat === 17 || beat === 20 ? 1 : 0;
}
const hairTints = {brown:[147,79,52],black:[67,53,60],blond:[247,187,102],auburn:[213,87,35]};
// Midtones sampled on the lit cheek of each source character.
const cheeks = [[255,199,160],[255,199,160],[249,167,118],[255,199,160],[210,130,87]];
const skinTints = {light:[255,199,160],warm:[247,171,115],medium:[208,132,85],deep:[156,86,53]};
const index = (choices, id) => Math.max(0, choices.indexOf(id.split('.')[1]));
export function identity(a) {
  return a.characterId ?? names[natural.indexOf(index(haircuts,a.hair))];
}

// Authored pupil positions within 112 x 136 tiles, left eye then right eye.
// A wink or blink only touches the eyelid region. The silhouette stays fixed.
const eyes = [
 [62,49,83,47],[60,48,81,45],[56,49,79,48],[60,47,81,45],[62,48,82,46],
 [63,50,84,48],[61,44,80,42],[57,51,78,51],[62,46,81,44],[62,50,81,48],
 [61,48,82,46],[59,46,80,42],[58,48,78,48],[60,47,82,44],[60,49,81,46],
 [60,50,79,48],[58,49,80,45],[58,50,80,50],[60,49,80,46],[62,50,82,48],
 [68,47,87,45],[65,41,83,39],[61,47,84,47],[64,45,83,40],[67,47,85,44],
];

// Pupil positions of the downward gaze on the instrument panel.
const focusEyes = [
 [60,55,78,53],[59,54,76,53],[60,54,77,53],[60,55,77,53],[59,54,76,53],
 [61,55,78,54],[61,55,78,54],[60,55,77,53],[62,56,79,54],[60,54,77,53],
 [60,54,78,52],[61,55,79,53],[60,54,78,53],[62,55,80,52],[62,54,80,53],
 [61,55,78,53],[61,56,79,53],[60,55,78,53],[62,56,80,54],[61,55,79,53],
 [68,60,86,57],[68,54,86,51],[69,57,86,55],[70,60,87,56],[70,55,87,52],
];

// Collar seam in the original 216 px artwork. The typing and blinking
// frames share the same shoulder height. A raised hand is a foreground layer.
const seams = [
 [[86,89,108,101],[86,89,108,101],[83,89,99,101],[92,89,103,98],[94,86,103,101],[93,86,101,101]],
 [[0],[0],[0],[0],[0],[0]],
 [[85,84,106,102],[85,84,106,102],[86,84,98,102],[89,85,98,100],[88,84,101,101],[88,84,101,101]],
 [[99,100,106,104],[99,100,106,104],[106,104,101,103],[111,111,104,105],[110,111,98,100],[110,111,98,100]],
 [[80,84,103,100],[80,84,103,100],[80,85,98,100],[89,85,98,99],[88,83,101,99],[88,83,99,99]],
];

// Ear and chin heights on the long-hair row in original atlas pixels.
const jawLines = {
  heads:[[64,74],[57,64],[60,76],[62,68],[63,69]],
  joy:[[62,72],[57,63],[60,75],[62,67],[62,69]],
  focus:[[68,85],[64,75],[63,81],[68,81],[65,81]],
  sides:[[60,71],[56,64],[60,74],[58,65],[59,68]],
};
// Cache the projected silhouette for the shadow pass and the colour pass.
const projected = new WeakMap();
function headTile(src,id,w,h,rear,page) {
  const profile=page==='sides';
  let bank=projected.get(src.pixels);
  if(!bank)projected.set(src.pixels,bank=new Map());
  const key=id*256+w;
  if(bank.has(key))return bank.get(key);
  const pixels=new Uint8ClampedArray(w*h*4), edge=new Int16Array(w);
  // The nape is behind the shirt and neck. Separate it in source coordinates
  // before recolouring; a dark complexion and auburn hair can share colours.
  const back=new Uint8Array(w*h);
  let chin=0;
  const long=!rear && id>=20;
  const [ear,tip]=long ? jawLines[page][id%5] : [64,78];
  const sw=rear?108:112, ox=id%5*sw, oy=Math.floor(id/5)*136;
  const data=src.pixels;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=Math.max(0,(i+.5)*sw/w-.5), v=Math.max(0,(j+.5)*136/h-.5);
    const a=Math.floor(u), b=Math.floor(v);
    let mass=0,r=0,g=0,blue=0;
    for(let dy=0;dy<=1;dy++)for(let dx=0;dx<=1;dx++){
      if(a+dx>=sw || b+dy>=136)continue;
      const k=((oy+b+dy)*src.width+ox+a+dx)*4;
      if(data[k+3]<120)continue;
      const f=(dx?u-a:1-u+a)*(dy?v-b:1-v+b);
      mass+=f;
      r+=data[k]*f;g+=data[k+1]*f;blue+=data[k+2]*f;
    }
    if(mass<.5)continue;
    // The profile sheet includes a strip of the original neck. Feather
    // its upper edge into the new nape instead of drawing two outlines.
    if(profile && u>44 && u<72 && v>(id%5===2 ? 65+(u-44)*.5 : 63+(u-44)*.4) && (id<20 || g>r*.42 && r>90*mass && r>g*1.13))continue;
    const k=(j*w+i)*4;
    pixels[k]=r/mass;pixels[k+1]=g/mass;pixels[k+2]=blue/mass;pixels[k+3]=255;
    // Lower jaw and earlobe in the long-hair row, traced separately
    // for each expression. Preserve the dark ink directly below the chin.
    const jaw=ear+(tip-ear)*Math.min(1,Math.max(0,(u-53)/22));
    const behind=!rear && (long ? v>jaw :
      v>62 && u<42 || profile && v>62 && u<48);
    if(behind)back[j*w+i]=1;
    else {
      edge[i]=j;
      if(u>=62 && u<81 && v<(long?tip+1:80))chin=Math.max(chin,j);
    }
  }
  const result={width:w,pixels,edge,back,chin};
  bank.set(key,result);
  return result;
}

// Left and right collar contacts and scoop depth in canvas pixels.
// The seated shirts already carry the lower neck. Their contacts lie
// inside that painting, where the two skin gradients can overlap.
const frontJoin = [[104,76,123,78,2],[105,73,124,74,2],[106,65,123,72,2],[106,65,122,72,2],[104,75,123,77,2]];
const profileJoin = [[103,70,122,78,1],[103,70,122,78,1],[101,65,119,72,1],[101,65,120,71,2],[102,72,122,77,1]];
const strideJoin = [[109,71,127,78,1],[108,71,127,78,1],[107,65,124,72,1],[107,65,124,72,2],[104,72,121,78,1]];
const deskJoin = [
 [[94,91,115,100,4],[100,92,119,100,4],[96,94,111,101,3],[96,91,114,99,3],[98,91,116,99,3]],
 Array(5).fill([96,89,116,95,6]),
 [[87,85,111,99,4],[94,85,119,99,4],[91,87,108,98,3],[90,85,111,97,3],[94,85,115,97,3]],
 [[96,94,111,97,3],[104,96,120,99,3],[98,96,112,97,3],[95,96,112,99,3],[98,96,116,99,3]],
 [[89,88,111,99,4],[95,87,118,99,4],[91,88,108,98,3],[92,87,112,98,3],[94,87,115,98,3]],
];

// Hand-traced collar and shoulder through the overhanging source bob.
// Each point is a ten-pixel interval starting at x=60 in the desk tile.
const sweaterEdge = [
  [108,106,102,99,99,106,114,114,114],
  [112,110,110,106,101,99,101,109,112],
  [113,112,111,106,104,101,101,106,108],
  [115,115,113,106,104,103,107,116,120],
  [125,118,117,110,106,104,103,112,122],
];
function shoulder(id,u) {
  const points=sweaterEdge[id===1?0:Math.max(0,id-1)];
  const t=Math.min(8,Math.max(0,(u-60)/10));
  const n=Math.floor(t);
  return Math.round(points[n]+((points[n+1]??points[n])-points[n])*(t-n));
}

// Visible eye on the profile sheet (same row and column order as eyes).
const sideEyes = [
 [77,46],[77,45],[73,48],[78,43],[74,46],
 [76,48],[77,45],[73,51],[78,45],[75,46],
 [78,46],[78,44],[74,47],[79,43],[77,45],
 [78,47],[78,45],[75,50],[79,45],[77,46],
 [83,45],[83,40],[79,47],[86,40],[84,43],
];

export function paintHero(atlas,a,direction='down',pose='idle',tick=0,seated=false,motion={}) {
  const out = new Uint8ClampedArray(224 * (seated ? 192 : 288) * 4);
  const face = names.indexOf(identity(a)), cut = index(haircuts,a.hair), top = index(tops,a.top);
  const rear = direction==='up', side = !rear && direction!=='down';
  const hair = hairTints[a.hairColor.split('.')[1]], skin = skinTints[a.skinTone.split('.')[1]];
  const mirror = direction==='left';
  const blink = motion.blink ?? Number(tick%41===22 || tick%67===52);
  const rise = Math.round(motion.breath ?? Number(tick%33>=12 && tick%33<25));
  const pan = Math.round(motion.headX ?? 0), lift = Math.round(motion.headY ?? 0);
  const walking = pose==='walk', happy = pose==='win'||pose==='ready';
  const nod = pose==='think'||pose==='lose' ? 3 : happy ? -3 : pose==='submit' ? -1 : 0;
  const bag = a.backpack!=='backpack.none', field=a.backpack==='backpack.field';
  const book = a.heldItem==='held.map-folder' || a.heldItem==='held.tablet';
  const hat = a.headwear.split('.')[1];
  const badge = a.badge==='badge.meteo'?11:12;

  function pixel(x,y,r,g,b) {
    if(x<0||x>=224||y<0||y>=out.length/896) return;
    const i=(y*224+(mirror?223-x:x))*4;
    out[i]=r;out[i+1]=g;out[i+2]=b;out[i+3]=255;
  }
  function tile(page,id,cols,w,h,x,y,width=w,height=h,kind='',flip=false) {
    const head=kind==='head';
    const src=head?headTile(atlas[page],id,width,height,rear,page):atlas[page];
    const sx=head?0:id%cols*w, sy=head?0:Math.floor(id/cols)*h;
    if(head){w=width;h=height;}
    const data=src.pixels;
    for(let j=0;j<height;j++){
      const row=Math.floor(j*h/height);
      const fingerTop=[96,96,94,97,95][top], fingerEnd=[140,136,140,141,133][top];
      // Keep the collar, shoulder seams and pockets fixed as the fingers move.
      const typing=kind==='desk' && id===1;
      const sourceX=typing && row<157 ? 0 : sx;
      // Register the second field-jacket drawing to the original cuff seam.
      const shift=typing && row>=157 && top===1 ? 4 : 0;
      const offset=((sy+row)*src.width+sourceX)*4;
      for(let k=0;k<width;k++){
        // The back of the cap uses the plain side panels without the visor or crest.
        const column=kind==='capBack'?Math.min(k,width-1-k)*.8:flip?width-1-k:k;
        const i=offset+Math.floor(column*w/width)*4;
        if(data[i+3]<120) continue;
        let r=data[i],g=data[i+1],b=data[i+2], dx=0,dy=0;
        let tint, factor=1;
        const warm=r>g*1.13 && g>b*.98 && r>66;
        if(kind==='grip' && j<17 && Math.abs(k-(book?10:7))<=7){
          const q=4*((y+j)*224+(mirror?223-x-k:x+k));
          if(out[q+3] && out[q]>out[q+1]*1.14 && out[q+1]>out[q+2]*1.08)continue;
        }
        if(kind==='head'){
          const u=k*112/width, v=j*136/height;
          const behind=src.back[j*width+k];
          if(behind && out[4*((y+j)*224+(mirror?223-x-k:x+k))+3])continue;
          const brow=page==='focus'?focusEyes[id]:eyes[id];
          const cheek=!rear && v<81 && v>brow[1]-12 && u>brow[0]-12 && u<brow[2]+9;
          const base=face===4?180:252;
          // Warm highlights in the fringe are not exposed skin.
          const fringe=v<brow[1]-8 && (r<base*.83 || b<r*(face===4?.30:.43));
          if(!fringe && !behind && !rear && v>19 && v<81 && u>28 && (cheek || v>brow[1]-3 || u>brow[0] && u<brow[2]) && r>base*.67 && g>r*.49 && b>r*.31 && r>g*1.09) {
            const ref=cheeks[face];
            r*=skin[0]/ref[0];g*=skin[1]/ref[1];b*=skin[2]/ref[2];
          } else if((fringe || !cheek || behind) && r>g*1.12 && r>35 && (fringe || g<184)) {
            tint=hair;factor=(r+g*.4)/177;
          }
        } else if(kind==='body'){
          const stride=walking && !side?[0,2,4,2,0,-2,-4,-2][tick%8]:0;
          if(j>115 && stride) {
            dx=Math.round((k<56?1:-1)*stride*(j-115)/100);
            dy=Math.min(0,(k<56?1:-1)*stride);
          }
          if(j<100)dy=-rise;

          if(j>186){
            if(a.footwear!=='footwear.sneakers'){
              tint=a.footwear==='footwear.boots'?[171,98,53]:[60,54,68];factor=(r+g+b)/540;
            }
          } else if(j>=(top===2?69:top===3?77:91) && (!warm || j>114) && (j>115 || k>25 && k<86)){
            tint=a.bottom==='bottom.jeans'?[53,88,141]:a.bottom==='bottom.field-trousers'?[130,105,77]:[75,77,102];
            factor=(r+g+b)/236;
          } else if(warm && (top!==3 || j>79) && (top!==2 || j>48 && (k<39 || k>84) && g<r*.79) && r>115 && g>r*.47 && b<r*.83) {
            tint=skin;factor=r/245;
          }
          if(book && !side && !rear && a.heldItem==='held.tablet' && j>23 && j<78 && k>52 && b>r*1.35) {
            tint=[50,194,233];factor=b/165;
          }
        } else if(kind==='desk' || kind==='finger'){
          const u=Math.floor(k*w/width), v=Math.floor(j*h/height);
          const hand=id===3 && u>=(top===1?102:105) && u<=fingerEnd &&
            v>=fingerTop && v<=133 && warm && (v>=110 ||
            u>=125-(v-fingerTop)*1.4 || top===1 && u<114 && v>=99);
          if(kind==='finger' && !hand)continue;
          if(top!==1 && kind==='desk' && !hand){
            const [back,nape,chin,jaw]=seams[top][id];
            // A stair step here used to leave an isolated wedge of the
            // original chin above the far collar when the head nodded.
            const slope=Math.max(0,Math.min(1,(u-120)/15));
            const seam=top===3?shoulder(id,u):u<80?back:u<97?nape:Math.round(chin+(jaw-chin)*slope);
            const fist=id>=4 && (u>145 || id===5 && u<(top===3?62:68)) && v>=(top===3?94:86);
            if(v<seam && !fist)continue;
            if(top===3 && id===5 && u<62 && v<106 && !warm)continue;
            if(top===3 && v===seam && !fist && u<83){r*=.46;g*=.36;b*=.32;}
            if(u>121 && id===3 && v<100)continue;
          }
          const exposed=hand || v>154 || id===2 && u>145 || id>=4 && (u>144 || id===5 && u<72) ||
            u>=72 && u<=130 && v<124 || id===3 && u>75 && u<142 && v<162;
          if(exposed && warm && (top!==2 || g<r*.77 && b<r*.61 && (u>146 || v>165 || v<112 && u>83 && u<112 || id===3 && u>72 && u<139 || id===5 && u<72)) && r>100 && g>r*.43 && b>r*.27 && b<r*.84 &&
             (top!==3 || b>g*.60) && (top!==4 || g>r*.46)) {
            const ref=top===4?[199,129,92]:[255,199,160];
            r*=skin[0]/ref[0];g*=skin[1]/ref[1];b*=skin[2]/ref[2];
          }
        }
        if(tint) {
          r=tint[0]*factor;g=tint[1]*factor;b=tint[2]*factor;
        }
        if(kind==='body' && j===100)for(let t=1;t<=rise;t++)pixel(x+k,y+j-t,r,g,b);
        if(page==='sides'){
          const u=k*112/width, v=j*136/height;
          const q=((y+j)*224+(mirror?223-x-k:x+k))*4;
          if(u>42 && u<71 && v>57+(u-44)*.49 && out[q+3]){
            const weight=Math.min(1,(v-57-(u-44)*.49)/5);
            r+=(out[q]-r)*weight;g+=(out[q+1]-g)*weight;b+=(out[q+2]-b)*weight;
          }
        }
        pixel(x+k+dx+shift,y+j+dy,r,g,b);
      }
    }
  }
  const item=(n,x,y,w,h)=>tile('kit',n,4,96,96,x,y,w,h);
  function headwear(cx,eyeX,eyeY,neckY,dir=1) {
    const w=seated?82:60;
    const h=seated?42:30;
    const y=Math.max(0,eyeY-h-(seated?8:6));
    if(hat==='cap' && !rear) tile('kit',0,4,96,96,cx-w/2+dir*5,y,w,h,'',dir<0);
    if(hat==='cap' && rear) tile('kit',0,4,96,96,cx-w/2,y,w,h,'capBack');
    if(hat==='beanie') item(1,cx-w/2,y,w,h);
    if(hat==='goggles'&&!rear)item(3,eyeX-(seated?38:31),eyeY-(seated?14:11),seated?70:56,seated?29:23);
    if(hat==='scarf')item(2,cx-(seated?36:28),neckY,seated?72:56,seated?48:38);
  }
  // Sample the jaw and hair silhouette before placing the head. Its
  // projected shadow follows the artwork as the actor nods or turns.
  function neck(page,x,y,w,h,[lx,ly,rx,ry,scoop],blend=false) {
    const edge=new Int16Array(224);
    const head=headTile(atlas[page],rear?cut:id,w,h,rear,page);
    for(let i=0;i<w;i++)if(head.edge[i])edge[x+i]=y+head.edge[i];
    const sample=(u,v)=>((mirror?223-u:u)+224*v)*4;
    const scale=seated?1.22:.89;
    for(let u=x;u<x+w;u++){
      if(!edge[u])continue;
      for(let j=1;j<=10*scale;j++){
        const k=sample(u,edge[u]+j);
        if(!out[k+3])continue;
        const t=1-.28*(1-j/(10*scale))**2;
        out[k]*=t;out[k+1]*=t;out[k+2]*=t;
      }
    }
    const profile=page==='sides';
    const anchor=x+w*(rear ? .50 : profile ? .47 : .49);
    const start=y+Math.round(h*.34);
    // The seated torso plates have a straight cut through the painted
    // skin. Continue the gradient through that cut, stopping at the shirt.
    const fade=blend?9:0;
    for(let v=start;v<=Math.max(ly,ry)+scoop-rise+fade;v++){
      const p=Math.min(1,(v-start)/((ly+ry)/2-rise-start));
      // The base stays in the collar. Flare at the trapezius and let the
      // front edge slope back under the jaw, instead of a parallel tube.
      const left=Math.round((anchor-8*scale)*(1-p)+lx*p+(profile ? -2 : 7)*scale*p*(1-p));
      const right=Math.round((anchor+9*scale)*(1-p)+rx*p+(profile ? -5 : -2)*scale*p*(1-p));
      for(let u=left;u<=right;u++){
        const d=(u-left)/(right-left);
        const gap=ly+(ry-ly)*d+scoop*4*d*(1-d)-rise-v;
        if(gap<-.5-fade)continue;
        const k=sample(u,v);
        const onSkin=blend && out[k+3] && out[k]>out[k+1]*1.14 && out[k+1]>out[k+2]*1.07 &&
          out[k+2]>out[k]*.22 && out[k]>skin[0]*.33;
        if(gap<-.5 && !onSkin)continue;
        const dist=Math.max(0,v-(edge[u-1]+2*edge[u]+edge[u+1])*.25)/scale;
        const shade=(profile ? .21 : .31)*Math.exp(-dist/4);
        const contour=Math.min(u-left,right-u);
        const rim=contour<1 && (!blend || !out[k+3]);
        const t=rim ? .40 : .94+.05*d-shade-.11*Math.exp(-((d-.16)**2)*15)
          +.05*Math.exp(-((d-.33-.25*p)**2)*70)-(!blend && gap<1 ? .07 : 0);
        const feather=Math.min(gap+.5+(onSkin ? fade : 0),contour+1);
        const a=blend && out[k+3]?Math.min(1,Math.max(0,feather/(onSkin?10:5))):1;
        pixel(u,v,skin[0]*t*a+out[k]*(1-a),skin[1]*t**1.46*a+out[k+1]*(1-a),skin[2]*t**1.7*a+out[k+2]*(1-a));
      }
    }
  }
  const id=cut*5+face;
  function animateEyes(x,y,width,coords){
    if(!atlas.lids)return;
    const closed=motion.blink==null && pose==='lose'?1:blink;
    const gx=Math.round(motion.gazeX??0), gy=Math.round(motion.gazeY??0);
    if(!closed && !gx && !gy)return;
    for(let eye=0;eye<coords.length/2;eye++){
      const ex=x+Math.round(coords[eye*2]*width/112);
      const ey=y+Math.round(coords[eye*2+1]*width/112);
      const w=Math.round((coords.length===2?7:eye?5:9)*width/112), h=Math.round(6*width/112);
      // Sample against the direction of travel so a shifted iris always
      // reads the unmodified pixel. Keep the lid and outer corners fixed.
      for(let i=-w;i<=w;i++)for(let j=-h;j<=h;j++){
        const u=gx>0?-i:i, v=gy>0?-j:j;
        const radius=u*u/w/w+v*v/h/h;
        if(radius>1.05)continue;
        const sx=id%5*40+eye*20+10+Math.round(u*(eye?5:9)/w);
        const sy=Math.floor(id/5)*14+7+Math.round(v*6/h);
        const k=4*((ey+v)*224+(mirror?223-ex-u:ex+u));
        const from=k-4*(gy*224+(mirror?-gx:gx));
        const shift=Math.min(1,Math.max(0,(.76-radius)*2.6));
        // Advance the painted lid down across the iris. Keep the lower
        // iris covered once the lash line reaches its resting position.
        const edge=(closed*2.45-1.14)*h;
        const cover=closed===0?0:Math.min(1,Math.max(0,edge-v+.5));
        const lid=4*(sy*atlas.lids.width+sx), data=atlas.lids.pixels;
        if(data[lid+3]<120)continue;
        const ref=cheeks[face];
        for(let c=0;c<3;c++){
          const open=out[k+c]+(out[from+c]-out[k+c])*shift;
          out[k+c]=open*(1-cover)+cover*data[lid+c]*skin[c]/ref[c];
        }
      }
    }
  }
  if(seated) {
    const frame=motion.deskFrame ?? ({submit:2,think:3,lose:3,ready:4,win:5})[pose] ?? typingFrame(tick);
    const focus=frame<2 || frame===3;
    const page=motion.expression ?? (focus?'focus':frame===5?'joy':'heads');
    const coords=page==='focus'?focusEyes[id]:eyes[id];
    const cx=[105,106,104,106,102][top];
    // Varya’s smiling portrait uses a shorter crop than her reading pose.
    const width=cut===4 && face===1 && page!=='focus' ? 116 : 108, height=Math.round(width*136/112);
    const chin=headTile(atlas[page],id,width,height,false,page).chin;
    const y=84+Math.round(motion.seatY ?? [10,10,8,10,10,10][frame])-chin-rise+lift;
    const x=cx-width/2+pan+Math.round(motion.seatX ?? [7,7,8,5,1,0][frame])-(cut===4?5:0);
    if(bag)item(field?7:6,9,94,54,94);
    tile('desk',frame,3,216,216,14,-rise,196,196,'desk');
    const seam=deskJoin[top][frame===1?0:Math.max(0,frame-1)];
    neck(page,x,y,width,height,seam,top!==1);
    if(a.badge!=='badge.none'){
      const pin=top===2?25:18;
      const px=frame===5?92:top===2?36:top===3?68:47;
      item(badge,px,(top===2 && frame!==5?115:127)-rise,pin,pin);
    }
    tile(page,id,5,112,136,x,y,width,height,'head');
    if(page!=='joy')animateEyes(x,y,width,coords);
    headwear(x+width/2,x+Math.round((coords[0]+coords[2])*width/224),y+Math.round(coords[1]*width/112),95-rise);
    if(frame===3)tile('desk',frame,3,216,216,14,-rise,196,196,'finger');
    return out;
  }

  const hand=book && !side && !rear;
  const row=rear?3:side?2:hand?1:0;
  // Collar centres depend on the view and on the cut of the jacket.
  const center=rear?112:side?[115,116,115,115,114][top]:[116,117,114,115,116][top];
  const offset=walking && motion.headX==null?[0,1,2,1,0,-1,-2,-1][tick%8]:0;
  const size=rear?74:cut===4 && face===1?84:76;
  const height=Math.round(size*136/(rear?108:112));
  const x=center-size/2+offset+pan-(cut===4?5:0)-(side?3:0);
  const page=rear?'rear':side?'sides':motion.expression ?? (happy && atlas.joy?'joy':'heads');
  const chin=headTile(atlas[page],rear?cut:id,size,height,rear,page).chin;
  const y=(rear ? 16 : 68-chin)+(motion.headY==null?nod:0)-rise+lift;
  if(bag && !rear)item(field?7:6,side?51:54,77-rise,side?47:52,91);
  const step=walking && side && atlas.walk && (tick%4===1 || tick%4===2);
  const adjust=atlas.gesture && !rear && !side && a.heldItem==='held.none' &&
    (happy || pose==='idle' && (motion.gesture ?? (tick%61>=6 && tick%61<12)));
  if(step)tile('walk',(tick%8<4?0:5)+top,5,160,216,32,64,160,216,'body');
  else if(adjust)tile('gesture',top,5,112,216,56,64,112,216,'body');
  else tile('outfits',row*5+top,5,112,216,56,64,112,216,'body');
  if(bag && rear)item(field?5:4,76,78-rise,72,83);

  const eyeX=x+Math.round((side?sideEyes[id][0]:eyes[id][0]+8)*size/112);
  const eyeY=y+Math.round((side?sideEyes[id][1]:eyes[id][1])*size/112);
  const seam=rear?[103,68,120,68,0]:side?(step?strideJoin:profileJoin)[top]:frontJoin[top];
  neck(page,x,y,size,height,seam);
  if(rear)tile('rear',cut,5,108,136,x,y,size,height,'head');
  else {
    tile(page,id,5,112,136,x,y,size,height,'head');
    if(page!=='joy')animateEyes(x,y,size,side?sideEyes[id]:page==='focus'?focusEyes[id]:eyes[id]);
  }
  if(a.badge!=='badge.none'&&!rear)item(badge,side?92:88,89-rise,14,14);
  if(side && (book || a.heldItem==='held.pencil')){
    // Keep the near fingers in front of the top bezel, including the
    // two outstretched poses in the original walk sprite sheet.
    const grip=step?(tick%8<4?[68,68,67,66,61]:[68,65,65,64,60])[top]:[102,100,100,99,101][top];
    const wrist=step?154-rise:156-rise;
    if(book)tile('kit',a.heldItem==='held.tablet'?8:9,4,96,96,grip-10,wrist,43,48,'grip');
    else tile('kit',10,4,96,96,grip-7,wrist,15,25,'grip');
  }
  if(a.heldItem==='held.pencil'&&!side)item(10,rear?132:76,164-rise,15,25);
  headwear(x+size/2,eyeX,eyeY,66-rise);
  if(a.companion==='companion.tit')item(13,52,61-rise-(tick%36===19?3:0),32,26);
  if(a.companion==='companion.squirrel')item(14,157,219,61,62);
  return out;
}
