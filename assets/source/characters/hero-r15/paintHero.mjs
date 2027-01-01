export const heroRevision = 'station-r15';

// Shadow, local colour, lit plane, edge light. Shared ramps keep the sleeves
// and collar in the same light when the hands change positions.
const ramps={
  'skin.light': 'b15248 eb8861 ffc499 ffe4bc', 'skin.warm': '9e4140 d66e45 f5a268 ffd598',
  'skin.medium': '773338 b8553b dc8656 ffb97b', 'skin.deep': '542939 873c33 ab5b40 df9160',
  'haircolor.brown': '321c29 582a28 87432c c2703b', 'haircolor.auburn': '541c28 9b3226 db5826 ffad49',
  'haircolor.black': '141126 26213b 403959 746887', 'haircolor.blond': '88482f c07935 eead4d ffe48b',
  'top.center-jacket': '18234e 254488 3971ca 7fbfff', 'top.field-jacket': '17313e 236063 3d9391 93dace',
  'top.hoodie': '431f49 842846 ca4152 ff9974', 'top.sweater': '662939 b4512c e68b34 ffdb70',
  'top.shirt': '475480 889bc4 cddcf3 fff6e1',
  'bottom.jeans': '172449 22447c 34609e 698bc5', 'bottom.dark-trousers': '17152b 302b42 474059 75617a',
  'bottom.field-trousers': '282133 51414a 75584b b08658',
  'footwear.sneakers': '252442 6e7295 c1cee0 fffff0', 'footwear.boots': '321e2b 714034 b96a40 f3aa5b',
  'footwear.shoes': '110e23 29243b 3e3952 797697',
  'backpack.city': '161833 273664 3559a2 749ee3', 'backpack.field': '402437 833f29 b86a33 fac069',
};

export function paintHero(c, a, direction, pose, tick, seated){
  const ramp= (id)=> (ramps[id] || ramps['top.center-jacket']).split(' ').map(v=> '#' + v);
  const skin= ramp(a.skinTone), hair= ramp(a.hairColor), coat= ramp(a.top), pants= ramp(a.bottom);
  const ink= '#100e21', gold= '#ffb634', white= '#fff5df', red= '#da4334';
  const back= direction=== 'up', side= direction=== 'left' || direction=== 'right';
  const stride= pose=== 'walk' ? [0, 3, 5, 3, 0, -3, -5, -3][tick % 8] : 0;
  const lift= pose=== 'win' ? [0,-2,-4,-3,-1,0,0,0][tick % 8] : stride ? -1 : tick % 26 < 10 ? 0 : -1;
  const lean= (pose=== 'think' ? 3 : pose=== 'ready' ? 2 : 0) + (seated && tick % 40 > 23 ? 2 : 0);
  function box(color, x, y, w, h){
    c.fillStyle= color;
    c.fillRect(x, y, w, h);
  }
  // Scan conversion at pixel centres, without antialiasing or subpixel seams.
  function p(color, ...v){
    const rows= [];
    for (let i= 0, j= v.length - 2; i < v.length; j= i, i += 2){
      const x= v[i], y= v[i+1], dy= v[j+1] - y;
      for (let k= Math.min(y, y+dy); k < Math.max(y, y+dy); k++){
        (rows[k + 32] ??= []).push(Math.round(x + (v[j]-x)*(k+.5-y)/dy));
      }
    }
    c.fillStyle= color;
    rows.forEach((xs, y)=>{
      xs.sort((u,v)=> u-v);
      for (let i= 0; i < xs.length; i+=2) c.fillRect(xs[i], y - 32, xs[i+1]-xs[i], 1);
    });
  }
  function patch(col, x, y, w, h, r= 2){
    box(col, x+r,y,w-2*r,h);
    box(col, x,y+r,w,h-2*r);
    if (r>1) box(col,x+1,y+1,w-2,h-2);
  }
  function local(x, y, mirror, draw){
    c.save(); c.translate(x,y); if (mirror) c.scale(-1,1); draw(); c.restore();
  }

  if (!seated) for (const sign of [1,-1]){
    const shoe= ramp(a.footwear), boot= a.footwear=== 'footwear.boots';
    local(56+sign*(side ? 7 : 10), Math.min(0,stride*sign), sign<0 && !side, ()=>{
      const d= stride*sign + (side ? sign*2 : 1);
      p(ink,-11,77,10,77,11+d,105,9+d,130,-9+d,130,-10+d,113,-8,101);
      p(pants[0],-9,80,9,81,9+d,105,7+d,128,-7+d,128,-8+d,117,-5,104);
      p(pants[1],-6,85,8,83,7+d,99,2+d,105,7+d,103,6+d,112,1+d,119,6+d,118,4+d,125,-6+d,124,-3+d,116,-6+d,113,-2+d,104,-5,100);
      p(pants[2],-5,88,4,87,0,91,5,90,-3,101,-5,99);
      local(d,0,false,()=>{
        p(pants[2],-6,110,4,105,-3,112,1,111,-4,117);
        box(pants[3],7,107,1,9);
        if (a.bottom=== 'bottom.field-trousers' || back){
          patch(ink,0,91,11,12);box(pants[2],1,92,9,3);box(pants[1],1,96,8,5);box(gold,5,94,2,2);
        }
        box(pants[2],-7,123,12,2);
        patch(ink,-9,boot?122:126,17,14);
        p(ink,-9,130,6,128,14,134,14,139,11,141,-9,141);
        box(shoe[1],-7,boot?124:128,13,10);
        p(shoe[2],-6,130,4,130,12,135,12,138,-1,138);
        box(shoe[0],-7,130,4,6);box(shoe[3],3,135,8,2);
        box(boot?gold:red,-2,129,5,2);
        for (let i=0;i<2;i++) box(white,-1+i,132+i*2,6,1);
        box(boot?shoe[0]:shoe[2],-8,138,20,2);box(shoe[3],-7,138,11,1);
      });
    });
  }
  c.save();
  c.translate(lean,lift + (seated ? 6 : 0));
  const bag= a.backpack !== 'backpack.none';
  function pack(x){
    const b= ramp(a.backpack);
    patch(ink,x,49,32,39,3); patch(b[0],x+2,51,28,34);
    patch(b[1],x+3,52,24,28);box(b[2],x+5,53,15,3);
    patch(ink,x+3,64,25,18);patch(b[2],x+4,65,22,15);
    box(b[1],x+6,70,19,10);box(gold,x+6,67,18,1);box(white,x+7,68,2,3);
    box(b[3],x+4,57,2,6);box(ink,x+23,54,3,10);
  }
  if (bag && !back) pack(side?23:29);
  p(ink,34,53,44,46,66,46,78,53,74,86,68,90,39,89);
  patch(coat[0],38,51,35,36);
  p(coat[1],39,54,56,51,69,54,70,81,63,79,67,84,39,84,45,78,39,79);
  p(coat[2],42,55,64,55,60,68,50,75,44,76,49,71,41,72);
  const centre=side?65:56;
  if (!back){
    const jacket= a.top.endsWith('jacket');
    p(ink,centre-10,51,centre+8,51,centre,67);
    p(skin[1],centre-6,51,centre+5,51,centre,59);
    if (jacket || a.top=== 'top.shirt'){
      p(white,centre-6,56,centre,60,centre+5,56,centre,75);
      box(ink,centre,72,2,13);box(gold,centre,71,1,11);
      box(red,centre-2,67,3,3);
    } else{
      for(const s of [-1,1]) box(white,centre+s*4,58,1,9);
      box(coat[0],centre-9,76,16,2);box(coat[2],centre-8,78,14,2);
    }
    for (const x of [centre-13,centre+9]){
      if(x>70) continue;
      if (bag){box(ink,x,51,5,20);box('#51415a',x+1,53,2,12);box(gold,x,63,5,4);box(ink,x+1,64,3,2);}
      if(jacket){box(coat[0],x-1,74,7,5);box(coat[3],x-1,74,6,1);}
    }
  }
  patch(ink,33,43,44,11,3);patch(coat[0],35,44,40,9);
  p(coat[2],36,50,42,45,60,45,48,48,44,53);
  box(coat[3],39,47,7,1);
  if (back && bag) pack(40);
  // Hands have separate wrist targets for writing, thinking and celebration.
  for (const sign of [1,-1]){
    const raised= pose=== 'win' && sign=== 1;
    const thinking= pose=== 'think' && sign=== 1;
    const reach= seated || pose=== 'ready' || !!stride;
    const holding= sign < 0 && a.heldItem !== 'held.none';
    const x= raised ? 32 : thinking ? 11 : holding ? 5 : reach ? 14-sign*stride : 20;
    const y= raised ? 34+lift : thinking ? 55 : holding ? 73 : reach ? 71+(tick%4<2?0:2) : 81;
    local(56,0,sign<0,()=>{
      const elbow= raised?30:24, ey=raised?57:thinking?69:70;
      p(ink,11,53,19,50,24,55,elbow+5,ey,elbow+4,ey+6,elbow-7,ey+5,13,61);
      p(coat[0],13,54,19,52,23,56,elbow+3,ey,elbow+2,ey+5,elbow-5,ey,15,62);
      p(coat[2],14,55,19,53,22,57,elbow+2,ey-2,elbow-3,ey-5,elbow-4,ey);
      box(coat[3],19,55,2,5);
      if (raised){
        patch(ink,25,34+lift,11,26-lift);patch(coat[1],26,36+lift,9,22-lift);box(coat[2],27,39+lift,5,16);box(coat[3],27,40+lift,2,12);
      } else if (holding || thinking || reach){
        p(ink,elbow-5,ey-5,x-5,y-5,x-4,y+5,elbow+3,ey+6,elbow+5,ey);
        p(coat[1],elbow-5,ey-4,x-4,y-3,x-3,y+4,elbow+2,ey+4,elbow+3,ey);
        p(coat[2],elbow-5,ey-3,x,y-2,x+2,y+2,elbow+1,ey);
        box(coat[3],elbow-6,ey-3,4,2);
      } else{
      p(ink,elbow-6,ey-3,elbow+4,ey-4,elbow+4,ey+5,x+5,y,x-5,y);
      p(coat[1],elbow-5,ey-2,elbow+3,ey-3,elbow+2,ey+3,x+4,y,x-4,y);
      p(coat[2],elbow-4,ey,elbow+1,ey-2,x+3,y-2,x-2,y-1);
      }
      patch(ink,x-5,y-4,10,9);patch(skin[1],x-4,y-3,8,7);box(skin[2],x-3,y-3,6,4);
      box(skin[3],x-2,y-3,4,1);box(skin[0],x,y+2,3,1);
      if (sign===-1 && a.badge!=='badge.none'){
        patch(ink,15,57,10,10);patch(gold,16,58,8,8);patch('#20489d',17,59,6,6);
        box(white,19,60,2,4);if(a.badge==='badge.meteo')box(white,18,62,4,1);
      }
    });
  }
{
    const x= 5, y= 73;
    if (a.heldItem!=='held.none'){
      local(56-x,y,false,()=>{
        if (a.heldItem==='held.pencil'){
          p(ink,-4,7,1,-14,4,-16,5,-12,0,7);
          p(gold,-3,6,2,-13,4,-13,-1,6);box(red,-3,5,3,2);
        } else{
          const map=a.heldItem==='held.map-folder';
          p(ink,-3,5,3,-18,26,-11,19,11);
          p(map?'#9b4a25':'#5b5365',-1,4,4,-16,24,-10,18,9);
          p(map?'#2553aa':'#14326b',1,3,5,-14,22,-9,17,7);
          p(map?gold:'#61cce4',7,-6,13,-7,16,-3,10,-4,10,0);
          box(white,12,-8,3,2);box(gold,17,-3,2,2);
        }
        patch(ink,-6,-5,11,9);patch(skin[2],-5,-4,9,7);box(skin[0],0,0,4,1);
      });
    }
  }
  const long=a.hair==='hair.long', bob=a.hair==='hair.bob', curl=a.hair==='hair.curl';
  const wave=a.hair==='hair.wave', cap=a.headwear==='headwear.cap';
  const gaze= tick%43>34?2:0;
  local(56+(side?2:0)+lean,4+(pose==='think'?2:0)+(tick%34>30?1:0),false,()=>{
    const length= long?62:bob?45:37;
    patch(ink,-21,10,42,back ? length-10 : 26,3);
    patch(hair[0],-20,11,39,back ? length-13 : 24);
    for(const s of [-1,1]) local(0,0,s<0,()=>{
      p(ink,14,15,22,19,21,30,24,length,19,length-3,13,length,10,22);
      p(hair[1],14,18,20,21,19,30,22,length-3,19,length-6,16,length-2);
      box(hair[2],18,25,1,length-29);
    });
    if (!back) local(side?5:0,0,false,()=>{
      p(ink,-18,15,14,16,18,23,17,36,12,42,5,46,-4,46,-14,40,-18,33);
      p(skin[0],-17,16,13,17,17,23,16,35,11,41,4,44,-4,44,-13,39,-17,32);
      p(skin[1],-15,18,14,18,16,24,16,35,10,41,3,44,-10,38,-14,32);
      p(skin[2],-12,24,13,20,16,25,16,35,10,41,3,43,-7,38,-11,33);
      patch(ink,-21,27,8,10);patch(skin[1],-20,28,7,8);box(skin[0],-18,30,3,3);
      const blink= tick%37===24 || tick%53===42;
      for(const s of [-1,1]){
        const x= (side ? (s<0?-2:11) : s*7+2)+ (side?0:gaze);
        box(hair[0],x-3,23,6,1);box(hair[0],x-2*s,24,2,1);
        if(blink || pose==='win'){
          box(ink,x-3,30,6,2); if(!blink){box(ink,x-3,32,1,1);box(ink,x+2,32,1,1);}
        } else{
          box(white,x-3,28,6,6);box(ink,x-3,26,6,2);box(ink,x-4,27,8,2);
          box(ink,x-2,28,5,6);box(hair[2],x-1,32,3,2);box(white,x-1,28,2,2);
        }
        box(skin[1],x-3,35,5,2);box(skin[3],x-2,35,2,1);
      }
      const m=side?6:1;
      box(skin[1],m,34,2,2);box(skin[3],m,33,1,1);
      box('#842c37',m-2,39,5,1);
      if(pose==='win'){box('#842c37',m-3,38,7,3);box(white,m-2,38,5,1);box(red,m-1,40,3,1);}
      else if(pose!=='think')box('#842c37',m+3,38,1,1);
    });
    // Crown, fringe and rim highlights share the head anchor.
    p(ink,-20,28,-25,25,-22,22,-27,16,-22,16,-20,9,-14,5,-10,5,-6,0,-7,5,7,3,14,0,13,5,21,7,19,10,26,11,23,16,26,21,21,21,19,28,14,24,11,18,7,24,3,22,-5,27,-4,22,-11,24,-13,28,-15,26);
    p(hair[0],-19,26,-23,24,-20,21,-24,18,-20,17,-18,10,-12,7,8,5,17,8,16,11,23,12,21,16,23,19,19,18,18,25,12,16,7,21,5,20,-2,24,0,19,-11,23,-13,26,-15,23);
    p(hair[1],-19,20,-17,11,-9,7,9,5,16,9,13,9,21,14,16,14,17,20,10,14,8,19,4,16,-4,21,-1,15,-11,21,-9,16);
    p(hair[2],-16,14,-11,8,-2,7,-6,10,7,6,14,10,8,9,11,13,2,10,-6,15,-5,12);
    box(hair[3],-7,10,3,2);box(hair[3],4,9,4,1);box(hair[3],14,12,2,2);
    if (wave){ p(hair[1],-18,14,-24,9,-18,10,-12,5,-14,10,0,9,-6,17,-8,14,-14,22,-14,17,-22,21);
      p(hair[2],-19,14,-12,9,-15,15,-9,12,-14,18);box(hair[3],-14,11,2,2);
      p(ink,10,6,18,3,16,8,26,6,21,12,16,12);p(hair[1],12,6,16,5,15,9,23,8,18,11);
    }
    if (curl) for(let i=0;i<8;i++){
      const x=-24+i*6, y=7+Math.round(5*Math.cos(i*1.6));
      patch(ink,x,y,11,11,3);patch(hair[1],x+1,y+1,9,10,3);
      box(hair[2],x+2,y+2,5,3);box(hair[3],x+4,y+2,3,1);
      if(curl)patch(hair[1],x,y+7,7,7);
    }
    if(bob || long){
      p(hair[1],-18,15,15,13,19,23,12,21,9,17,9,22,-8,23,-11,19,-13,25);
      box(hair[2],-9,16,13,2);box(hair[3],-6,16,4,1);
    }
    if (back){
      patch(hair[0],-18,17,36,length-18);patch(hair[1],-16,16,32,length-21);
      for(const x of [-14,-9,-6,5,12])p(hair[2],x,18,x+3,17,x+1,length-8);
    }
    if(cap || a.headwear==='headwear.beanie'){
      const b=cap?ramps['top.center-jacket']:ramps['top.hoodie'];
      const [dark,mid,light]=b.split(' ').map(v=>'#'+v);
      patch(ink,-22,0,44,19,3);patch(mid,-20,2,40,15);
      box(light,-16,3,19,3);box(dark,10,3,7,11);
      patch(ink,-23,12,46,8);box(light,-21,13,42,5);
      for(let x=-19;x<20;x+=4)box(mid,x,14,2,4);
      if(cap&&!back){patch(ink,side?-4:-16,16,35,6);box(mid,side?-3:-15,17,32,3);}
      patch(gold,side?6:-3,6,7,7);box(white,side?8:-1,7,3,3);
    }
    if (a.headwear==='headwear.goggles'){
      box(ink,-21,28,42,4);
      if(!back)for(const x of side?[2,17]:[-8,8]){
        patch(ink,x-7,24,14,12);patch('#196397',x-5,26,10,8);box('#85ecff',x-4,27,6,2);box(white,x-4,27,2,2);
      }
    }
    if(a.headwear==='headwear.scarf'){
      patch(ink,-16,43,32,9);patch(red,-15,44,30,6);box('#ff9451',-11,45,19,2);
      box('#90273b',-12,49,7,15);box(red,-11,49,5,13);box(gold,-11,58,5,2);
    }
  });
  c.restore();
  if(!seated && a.companion==='companion.tit')local(20,49+lift+(tick%25>20?-3:0),false,()=>{
    p(ink,6,11,-6,8,1,15,10,14,12,5,5,6);patch(gold,3,7,8,6);
    patch(ink,5,2,8,8);box(white,9,4,2,2);box(gold,13,6,3,2);box('#5375bb',1,9,6,3);
  });
  if(!seated && a.companion==='companion.squirrel')local(86,116,false,()=>{
    patch(ink,11,2,13,20);patch('#c55629',12,3,11,18);box('#ffb04a',16,4,5,3);
    patch(ink,3,9,14,15);patch('#e47a34',4,10,12,13);patch(white,5,12,6,10);
    p(ink,1,10,4,0,8,5,13,0,14,13,1,14);patch('#e47a34',0,6,12,7);
    box(ink,4,7,3,4);box(white,4,7,1,1);box(ink,0,11,2,2);
  });
}
