// Integer, unpremultiplied RGBA. The same drawing pass is used in Node and in
// the fitting. Every source tile has its own padding, origin and draw order.
export const heroRevision = 'station-r16';
const names = ['sasha','varya','misha','lera','zhenya'];
const haircuts = ['short','wave','bob','curl','long'];
const tops = ['center-jacket','field-jacket','shirt','sweater','hoodie'];
const natural = [1,4,0,2,3];
const coats = [[53,98,187],[45,113,115],[209,195,178],[231,152,45],[169,49,56]];
const hairTints = {brown:[147,79,52],black:[67,53,60],blond:[247,187,102],auburn:[213,87,35]};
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

export function paintHero(atlas,a,direction='down',pose='idle',tick=0,seated=false) {
  const out = new Uint8ClampedArray(224 * (seated ? 192 : 288) * 4);
  const face = names.indexOf(identity(a)), cut = index(haircuts,a.hair), top = index(tops,a.top);
  const rear = direction==='up', side = !rear && direction!=='down';
  const hair = hairTints[a.hairColor.split('.')[1]], skin = skinTints[a.skinTone.split('.')[1]];
  const mirror = (direction==='left') !== (seated && face===1);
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
      let offset=((sy+Math.floor(j*h/height))*src.width+sx)*4;
      for(let k=0;k<width;k++){
        // The back of the cap uses the plain side panels without the visor or crest.
        const column=kind==='capBack'?Math.min(k,width-1-k)*.8:flip?width-1-k:k;
        const i=offset+Math.floor(column*w/width)*4;
        if(data[i+3]<120) continue;
        let r=data[i],g=data[i+1],b=data[i+2], dx=0,dy=0;
        let tint, factor=1;
        const warm=r>g*1.13 && g>b*.98 && r>66;
        if(kind==='head'){
          const skinArea = !rear && j>18 && j<79 && k>27 && r>(face===4?115:195) && g>r*.51 && b>r*.34 && r>g*1.12;
          if(skinArea) {tint=skin;factor=r/(face===4?173:250)}
          else if(r>g*1.12 && r>35 && g<161) {tint=hair;factor=(r+g*.4)/177}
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
          } else if(warm && (top!==3 || j>79) && (top!==2 || j>38 && (k<39 || k>84)) && r>115 && g>r*.47 && b<r*.83) {
            tint=skin;factor=r/245;
          }
          if(book && !side && !rear && a.heldItem==='held.tablet' && j>23 && j<78 && k>52 && b>r*1.35) {
            tint=[50,194,233];factor=b/165;
          }
        } else if(kind==='desk'){
          // The cuff, collar, thumb and face overlap in several gestures.
          // Limit the fabric pass to the material of the original jacket.
          const fabric = face===0 ? b>r*1.24 : face===1 ? g>r*1.08 && b>r*1.08 :
            face===2 ? r>100 && b>r*.7 && g>r*.79 : face===3 ? r>g*1.18 && g>b*1.85 : r>g*1.8 && b>g*.65;
          if(j>height*.38 && fabric && (face!==3 || j>98 || k>95) && top!==face) {
            tint=coats[top];factor=Math.max(r,g,b)/[175,120,223,233,170][face];
          } else if(warm && r>110 && g>r*.51 && b>r*.32 && (!fabric||j<height*.38)){
            tint=skin;factor=r/(face===4?171:246);
          } else if(j<height*.55 && r>g*1.15 && r>38 && (g<r*.56 || face===3)){
            tint=hair;factor=r/[148,189,99,241,115][face];
          }
        }
        if(tint) {
          r=tint[0]*factor;g=tint[1]*factor;b=tint[2]*factor;
        }
        pixel(x+k+dx,y+j+dy,r,g,b);
      }
    }
  }
  const item=(n,x,y,w,h)=>tile('kit',n,4,96,96,x,y,w,h);
  function headwear(cx,eyeX,eyeY,neckY,dir=1) {
    const w=seated?94:86;
    const h=Math.min(seated?54:45,eyeY-5);
    const y=Math.max(0,eyeY-h-9);
    if(hat==='cap' && !rear) tile('kit',0,4,96,96,cx-w/2+dir*5,y,w,h,'',dir<0);
    if(hat==='cap' && rear) tile('kit',0,4,96,96,cx-w/2,y,w,h,'capBack');
    if(hat==='beanie') item(1,cx-w/2,y,w,h);
    if(hat==='goggles'&&!rear)item(3,eyeX-41-dir*7,eyeY-17,82,34);
    if(hat==='scarf')item(2,cx-36,neckY,72,48);
  }
  if(seated) {
    const frame=({submit:2,think:3,lose:3,ready:4,win:5})[pose] ?? (blink?1:0);
    const dir=face===1?-1:1;
    // Eye anchors in right-facing screen coordinates for each individual pose.
    const [ex,ey]=[
      [[129,74],[129,74],[139,60],[128,61],[121,57],[120,54]],
      [[128,73],[128,73],[133,57],[126,59],[125,52],[121,50]],
      [[125,72],[125,72],[136,58],[128,59],[120,52],[122,51]],
      [[128,72],[128,72],[136,58],[130,58],[122,55],[121,53]],
      [[121,70],[121,70],[127,56],[120,57],[119,56],[119,54]],
    ][face][frame];
    const eyeX=dir===1?ex:223-ex;
    const y=frame<3?2:-2;
    if(bag)item(field?7:6,dir===1?11:158,95,54,94);
    tile('desk',frame,3,216,216,14,y-rise,196,196,'desk');
    if(a.badge!=='badge.none')item(badge,dir===1?70:132,130-rise,19,19);
    headwear(eyeX-20*dir,eyeX,ey-rise,ey+33-rise,dir);
    return out;
  }

  const hand=book && !side && !rear;
  const row=rear?3:side?2:hand?1:0;
  const center=side?114:rear?112:116;
  const offset=walking?[0,1,2,1,0,-1,-2,-1][tick%8]:0;
  const x=center-56+offset, y=7+nod-rise;
  if(bag && !rear)item(field?7:6,side?51:54,77-rise,side?47:52,91);
  const step=walking && side && atlas.walk && (tick%4===1 || tick%4===2);
  const adjust=atlas.gesture && !rear && !side && a.heldItem==='held.none' &&
    (happy || pose==='idle' && tick%61>=6 && tick%61<12);
  if(step)tile('walk',(tick%8<4?0:5)+top,5,160,216,32,64,160,216,'body');
  else if(adjust)tile('gesture',top,5,112,216,56,64,112,216,'body');
  else tile('outfits',row*5+top,5,112,216,56,64,112,216,'body');
  if(bag && rear)item(field?5:4,76,78-rise,72,83);

  // Neck stays behind the jaw in all views.
  for(let j=56;j<78;j++) for(let k=-9;k<=9;k++){
    const t=k<0?.66:.84;
    pixel(center+k, j-rise,skin[0]*t,skin[1]*t,skin[2]*t);
  }
  if(rear)tile('rear',cut,5,108,136,58,y,108,136,'head');
  else {
    const id=cut*5+face;
    tile(side?'sides':happy && atlas.joy?'joy':'heads',id,5,112,136,x,y,112,136,'head');
    if(!side && !(happy && atlas.joy) && (blink || pose==='win'||pose==='lose')) {
      const coords=eyes[id];
      for(let eye=0;eye<2;eye++){
        const ex=x+coords[eye*2],ey=y+coords[eye*2+1],w=eye?5:7;
        for(let u=-w;u<=w;u++)for(let v=-5;v<=5;v++){
          if(u*u/w/w+v*v/36>1.1)continue;
          const curve=Math.round((happy?-1:1)*(1-u*u/w/w)*2);
          const l=v===curve||v===curve-1?.18:1+v*.006;
          pixel(ex+u,ey+v,skin[0]*l,skin[1]*l,skin[2]*l);
        }
      }
    }
  }
  if(a.badge!=='badge.none'&&!rear)item(badge,side?92:88,89-rise,14,14);
  if(book && side)item(a.heldItem==='held.tablet'?8:9,117,155-rise,43,48);
  if(a.heldItem==='held.pencil')item(10,rear?132:side?97:76,164-rise,15,25);
  const [eyeX,eyeY]=eyes[cut*5+face];
  headwear(center+offset,side?x+85:x+eyeX+10,y+(side?48:eyeY),73-rise);
  if(a.companion==='companion.tit')item(13,52,61-rise-(tick%36===19?3:0),32,26);
  if(a.companion==='companion.squirrel')item(14,157,219,61,62);
  return out;
}
