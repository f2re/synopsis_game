// Integer, unpremultiplied RGBA. The same drawing pass is used in Node and in
// the fitting. Every source tile has its own padding, origin and draw order.
export const heroRevision = 'station-r17';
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

export function paintHero(atlas,a,direction='down',pose='idle',tick=0,seated=false) {
  const out = new Uint8ClampedArray(224 * (seated ? 192 : 288) * 4);
  const face = names.indexOf(identity(a)), cut = index(haircuts,a.hair), top = index(tops,a.top);
  const rear = direction==='up', side = !rear && direction!=='down';
  const hair = hairTints[a.hairColor.split('.')[1]], skin = skinTints[a.skinTone.split('.')[1]];
  const mirror = direction==='left';
  const blink = tick%41===22 || tick%67===52;
  const rise = tick%33>=12 && tick%33<25 ? 1 : 0;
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
    const src=atlas[page], sx=id%cols*w, sy=Math.floor(id/cols)*h;
    const data=src.pixels;
    for(let j=0;j<height;j++){
      const row=Math.floor(j*h/height);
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
        if(kind==='head'){
          const u=k*112/width, v=j*136/height;
          const brow=page==='focus'?focusEyes[id]:eyes[id];
          const cheek=!rear && v<81 && v>brow[1]-12 && u>brow[0]-12 && u<brow[2]+9;
          const base=face===4?180:252;
          if(!rear && v>19 && v<81 && u>28 && (cheek || v>brow[1]-3 || u>brow[0] && u<brow[2]) && r>base*.67 && g>r*.49 && b>r*.31 && r>g*1.09) {
            const ref=cheeks[face];
            r*=skin[0]/ref[0];g*=skin[1]/ref[1];b*=skin[2]/ref[2];
          } else if(!cheek && r>g*1.12 && r>35 && g<184) {
            tint=hair;factor=(r+g*.4)/177;
          }
        } else if(kind==='body'){
          const stride=walking && !side?[0,2,4,2,0,-2,-4,-2][tick%8]:0;
          if(j>115 && stride) {
            dx=Math.round((k<56?1:-1)*stride*(j-115)/100);
            dy=Math.min(0,(k<56?1:-1)*stride);
          }
          if(j<100)dy=-rise;
          if(j===100 && rise) pixel(x+k,y+j-1,r,g,b);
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
          const hand=id===3 && u>=(top===1?99:102) && u<=(top===2?136:142) && v>=(top===2?101:97) && v<=133 && warm;
          if(kind==='finger' && !hand)continue;
          if(top!==1 && kind==='desk' && !hand){
            const [back,nape,chin,jaw]=seams[top][id];
            const seam=u<80?back:u<97?nape:u<121?chin:jaw;
            const fist=id>=4 && (u>145 || id===5 && u<(top===3?62:68)) && v>=(top===3?94:86);
            if(v<seam && !fist)continue;
            if(top===3 && id===5 && u<62 && v<106 && !warm)continue;
            if(top===3 && v<111 && u<84 && !(id===5 && u<62))continue;
            if(u>121 && id===3 && v<100)continue;
          }
          const exposed=hand || v>154 || id===2 && u>145 || id>=4 && (u>144 || id===5 && u<72) ||
            u>=72 && u<=130 && v<124 || id===3 && u>75 && u<142 && v<162;
          if(exposed && warm && (top!==2 || g<r*.77 && b<r*.61 && (u>146 || v>165 || v<112 && u>83 && u<112 || id===3 && u>72 && u<139 || id===5 && u<72)) && r>100 && g>r*.43 && b>r*.27 && b<r*.84 &&
             (top!==3 || b>g*.60) && (top!==4 || g>r*.46)) {
            const ref=top===4?[174,99,64]:[255,199,160];
            r*=skin[0]/ref[0];g*=skin[1]/ref[1];b*=skin[2]/ref[2];
          }
        }
        if(tint) {
          r=tint[0]*factor;g=tint[1]*factor;b=tint[2]*factor;
        }
        pixel(x+k+dx+shift,y+j+dy,r,g,b);
      }
    }
  }
  const item=(n,x,y,w,h)=>tile('kit',n,4,96,96,x,y,w,h);
  function headwear(cx,eyeX,eyeY,neckY,dir=1) {
    const w=seated?94:72;
    const h=Math.min(seated?54:38,eyeY-5);
    const y=Math.max(0,eyeY-h-9);
    if(hat==='cap' && !rear) tile('kit',0,4,96,96,cx-w/2+dir*5,y,w,h,'',dir<0);
    if(hat==='cap' && rear) tile('kit',0,4,96,96,cx-w/2,y,w,h,'capBack');
    if(hat==='beanie') item(1,cx-w/2,y,w,h);
    if(hat==='goggles'&&!rear)item(3,eyeX-(seated?46:37),eyeY-(seated?17:13),seated?82:66,seated?34:27);
    if(hat==='scarf')item(2,cx-(seated?36:28),neckY,seated?72:56,seated?48:38);
  }
  // The nape fans out into the collar. Shade under the mandible, leave
  // the lit edge at the throat, and stop at the fabric of each neckline.
  function neck(cx,base,radius,depth,lean){
    for(let v=0;v<depth;v++){
      const p=v/depth;
      const half=Math.round(radius*(.8+.19*Math.cos(p*5)+.13*p));
      const mid=cx+Math.round(lean*(1-p)-2*Math.sin(p*3));
      for(let u=-half;u<=half;u++){
        const d=u/half;
        const end=depth-Math.round(radius*(.56*d*d-.15*d));
        if(v>=end)continue;
        const edge=Math.abs(u)===half || v===end-1;
        const t=edge?.29:Math.min(1,.46+.53*p+.08*d-.19*Math.exp(-((d+.55)**2)*8));
        pixel(mid+u,base-depth+v,skin[0]*t,skin[1]*t*t**.65,skin[2]*t*t**.92);
      }
    }
  }
  const id=cut*5+face;
  function shutEyes(x,y,width,coords){
    if(!atlas.lids)return;
    for(let eye=0;eye<2;eye++){
      const ex=x+Math.round(coords[eye*2]*width/112);
      const ey=y+Math.round(coords[eye*2+1]*width/112);
      const w=Math.round((eye?5:9)*width/112), h=Math.round(6*width/112);
      for(let u=-w;u<=w;u++)for(let v=-h;v<=h;v++){
        if(u*u/w/w+v*v/h/h>1.05)continue;
        const sx=id%5*40+eye*20+10+Math.round(u*(eye?5:9)/w);
        const sy=Math.floor(id/5)*14+7+Math.round(v*6/h);
        const i=4*(sy*atlas.lids.width+sx);
        const data=atlas.lids.pixels;
        if(data[i+3]<120)continue;
        const ref=cheeks[face];
        pixel(ex+u,ey+v,data[i]*skin[0]/ref[0],data[i+1]*skin[1]/ref[1],data[i+2]*skin[2]/ref[2]);
      }
    }
  }
  if(seated) {
    const frame=({submit:2,think:3,lose:3,ready:4,win:5})[pose] ?? typingFrame(tick);
    const focus=frame<2 || frame===3;
    const page=focus?'focus':frame===5?'joy':'heads';
    const coords=focus?focusEyes[id]:eyes[id];
    const cx=[105,106,104,106,102][top];
    const y=[9,9,6,9,8,8][frame]-rise;
    const x=cx-64+[9,9,8,6,0,-1][frame]-(cut===4?5:0);
    const width=130;
    if(bag)item(field?7:6,9,94,54,94);
    tile('desk',frame,3,216,216,14,-rise,196,196,'desk');
    neck(cx,[108,102,101,102,106][top]-rise,13,40,frame<4?6:0);
    if(a.badge!=='badge.none'){
      const pin=top===2?25:18;
      const px=frame===5?92:top===2?36:top===3?68:47;
      item(badge,px,(top===2 && frame!==5?115:127)-rise,pin,pin);
    }
    tile(page,id,5,112,136,x,y,width,158,'head');
    if((frame<2 && blink) || pose==='lose')shutEyes(x,y,width,coords);
    headwear(x+64,x+Math.round((coords[0]+coords[2])*width/224),y+Math.round(coords[1]*width/112),95-rise);
    if(frame===3)tile('desk',frame,3,216,216,14,-rise,196,196,'finger');
    return out;
  }

  const hand=book && !side && !rear;
  const row=rear?3:side?2:hand?1:0;
  // Collar centres depend on the view and on the cut of the jacket.
  const center=rear?112:side?[115,116,115,115,114][top]:[116,117,114,115,116][top];
  const offset=walking?[0,1,2,1,0,-1,-2,-1][tick%8]:0;
  const size=rear?90:92;
  const x=center-size/2+offset-(cut===4?5:0)-(side?3:0);
  const y=6+nod-rise+(cut===4?5:0);
  if(bag && !rear)item(field?7:6,side?51:54,77-rise,side?47:52,91);
  const step=walking && side && atlas.walk && (tick%4===1 || tick%4===2);
  const adjust=atlas.gesture && !rear && !side && a.heldItem==='held.none' &&
    (happy || pose==='idle' && tick%61>=6 && tick%61<12);
  if(step)tile('walk',(tick%8<4?0:5)+top,5,160,216,32,64,160,216,'body');
  else if(adjust)tile('gesture',top,5,112,216,56,64,112,216,'body');
  else tile('outfits',row*5+top,5,112,216,56,64,112,216,'body');
  if(bag && rear)item(field?5:4,76,78-rise,72,83);

  const eyeX=x+Math.round((side?81:eyes[id][0]+8)*size/112);
  const eyeY=y+Math.round((side?48:eyes[id][1])*size/112);
  const collar=rear?69:side?76:[79,78,74,72,79][top];
  neck(center,collar-rise,side?10:11,30,offset+(side?1:3));
  if(rear)tile('rear',cut,5,108,136,x,y,size,113,'head');
  else {
    tile(side?'sides':happy && atlas.joy?'joy':'heads',id,5,112,136,x,y,size,112,'head');
    if(!side && !(happy && atlas.joy) && (blink || pose==='lose'))shutEyes(x,y,size,eyes[id]);
  }
  if(a.badge!=='badge.none'&&!rear)item(badge,side?92:88,89-rise,14,14);
  if(book && side)item(a.heldItem==='held.tablet'?8:9,117,155-rise,43,48);
  if(a.heldItem==='held.pencil')item(10,rear?132:side?97:76,164-rise,15,25);
  headwear(x+size/2,eyeX,eyeY,67-rise);
  if(a.companion==='companion.tit')item(13,52,61-rise-(tick%36===19?3:0),32,26);
  if(a.companion==='companion.squirrel')item(14,157,219,61,62);
  return out;
}
