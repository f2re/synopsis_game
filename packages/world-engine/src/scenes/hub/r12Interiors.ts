import Phaser from 'phaser';
import type { R09PhaseStyle } from './r09SceneModel';

/** Insets are specified in the native pixels of architecture-ground (y origin
 * 20 px below the sky). One transparent atlas, independent of camera zoom.
 * Left, top, width, height, atlas left, atlas top. */
export const INSETS = {
  classroom: [32, 251, 276, 118, 0, 0],
  balcony: [395, 116, 144, 140, 276, 0],
  sphere: [411, 325, 88, 100, 420, 0],
  aerology: [666, 108, 166, 144, 0, 120],
  hall: [800, 242, 163, 154, 166, 140],
  sonde: [615, 28, 48, 80, 332, 146],
} as const;
const ATLAS = 'station.r12.workrooms';
const WIDTH = 512, HEIGHT = 296;
const ink = '#10152c', brass = '#d39350', gold = '#ffcc72', light = '#fff4cb';
const palette: Record<string, string> = {
  k: ink, a: '#253053', b: '#485781', c: '#7790af', d: '#9fc5da', e: '#e7f4ed',
  h: '#412330', j: '#713e36', f: '#e99e69', s: '#ffcf90',
  r: '#b84849', o: brass, g: gold, w: light, m: '#296582', y: '#67d8e8',
};

function instruments(c: CanvasRenderingContext2D, room: keyof typeof INSETS, warm: boolean, quay: boolean) {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const px = (x: number, y: number, color: string) => rect(x, y, 1, 1, color);
  function stamp(x: number, y: number, rows: string[], flip = false) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const col = row[flip ? row.length - i - 1 : i];
        if (col !== '.') px(x + i, y + j, palette[col]);
      }
    });
  }
  function ellipse(x: number, y: number, rx: number, ry: number, color: string) {
    for (let j = -ry; j <= ry; j++) {
      const span = Math.round(rx * Math.sqrt(1 - (j / ry) ** 2));
      rect(x - span, y + j, span * 2 + 1, 1, color);
    }
  }
  // Figures at a smaller apparent size behind the glass. Their feet are
  // hidden by the desks or balcony rail, not by scaling a plaza actor.
  function analyst(x: number, y: number, left: boolean, coat = false) {
    stamp(x, y, [
      '...khhhk...', '..khjjhhk..', '..khhfhhkk.', '..khfsssfk.', '..khffskf..',
      '...kjfsso..', '...kkffk...', '..kabegk...', '.kbcbdack..',
      '.kbcbdack..', '.kabcbbkk..', '.kabcbbakk.', '.kaabbabbck',
      '.kabbakksff', '.kbaaak....', '.kaaaak....', '.kkkkkk....',
      '..kakbk....', '..kakak....', '..kakak....', '..kk.kkk...',
    ].map(row => coat ? row.replace(/b/g, 'd').replace(/a/g, 'c') : row), left);
  }
  function consoleAt(x: number, y: number) {
    rect(x, y, 12, 8, ink); rect(x + 1, y + 1, 10, 5, '#265889');
    rect(x + 2, y + 2, 5, 1, '#93e4ed'); rect(x + 2, y + 4, 8, 1, '#4c98c7');
    rect(x + 5, y + 8, 2, 2, ink); rect(x + 3, y + 10, 6, 1, '#8796b0');
  }
  // The new panes already contain instruments. Add only the people and desk edges.
  if (quay) {
    if (room === 'classroom') {
      analyst(102,301,false); analyst(154,300,true,true); analyst(231,306,true);
      for (const x of [105,147,219]) { consoleAt(x,312); rect(x-3,322,22,2,ink); }
    } else if (room === 'balcony') {
      analyst(445,235,false); analyst(466,235,true); analyst(505,235,true,true);
      rect(439,250,85,2,ink);
    } else if (room === 'aerology') {
      analyst(735,232,false,true); analyst(782,232,true); consoleAt(747,242);
    } else if (room === 'hall') {
      for (const x of [837,861,884,906]) { analyst(x,368,x>865); consoleAt(x+4,374); }
    }
    return;
  }
  if (room === 'classroom') {
    // Decorative chalk contours behind the west glazing. No task fields,
    // pressure labels or forecast answers belong to this artwork.
    rect(88, 260, 133, 55, '#18243f');
    for (let y = 0; y < 51; y++) {
      rect(90, y + 262, 129, 1, ['#254771','#245184','#276398','#447eae'][Math.floor(y / 13)]);
      for (let x = 0; x < 129; x++) {
        // Broken coastline, a narrow gulf and a scatter of small islands.
        const shore = 33 + 5*Math.sin(y*.8) + 10*Math.cos(y*.37) - y*.25;
        const gulf = 72 + 34*Math.sin(y*.14+.8) - y*.53 + 3*Math.sin(y*1.6);
        const relief = 3*Math.sin(x*.48+y*.22) + 2*Math.sin(x+y*.83) + Math.sin(x*3+y*.21);
        const edge = Math.min(x-shore+relief, gulf-x+relief);
        if (edge < 0) px(x+90,y+262, edge > -2 ? '#8db59a' : relief > 1 ? '#5da08c' : relief > -2 ? '#45877e' : '#407774');
        if ((y+3)%14===0 || (x+7)%21===0) px(x+90,y+262,'#e9fffa22');
      }
    }
    for (let band = 0; band < 7; band++) {
      for (let i = 0; i < 320; i++) {
        const t = i * Math.PI / 160;
        const x = Math.round(144 + (6 + band * 8) * Math.cos(t) + Math.sin(3 * t) * band * .6);
        const y = Math.round(294 + (3 + band * 5) * Math.sin(t) - (x - 144)*.16 + Math.sin(x*.13)*band*.68);
        if (x>=91 && x<218 && y>=263 && y<312) px(x, y, band % 2 ? '#8cc2ca' : '#cce2dc');
      }
    }
    for (const [x, y] of [[101,287],[124,304],[157,288],[182,295],[198,278],[205,305]]) {
      rect(x-1,y-1,3,3,'#24446d');px(x,y,light);rect(x+3,y-2,4,1,'#c2dcdf');
    }
    rect(92, 310, 124, 2, '#1c4266');
    for (const x of [99, 239]) consoleAt(x, 314);
    analyst(128, 300, false, true);
    stamp(134, 310, ['cdeeeeff','ccdde..f']); // gesture towards the board
    analyst(183, 306, true);
    stamp(182,306,['.khh...','khjhk..','khhhhk.','.hjjhkk','...hhhk','....khk']);
    analyst(252, 303, true, true);
    consoleAt(175, 314);
    rect(88,260,132,64,'#13438422');
    for (const [x,w] of [[89, 55], [148, 54], [229, 36]]) {
      rect(x, 325, w, 1, warm ? gold : '#b1b5aa'); rect(x, 326, w, 2, '#233856');
      rect(x + 4, 328, 2, 8, ink); rect(x + w - 5, 328, 2, 8, ink);
    }
    // Glazing remains in front of instruments.
    for (const x of [112, 198]) {
      for (let y = 0; y < 52; y++) {
        const dx = x - Math.floor(y * .6);
        if (dx > 90) rect(dx, 262 + y, 4, 1, '#daffff25');
      }
    }
    for (const x of [116, 171]) { rect(x, 258, 2, 65, '#1b3858'); rect(x+2, 258, 1, 65, '#7eabc4'); }
    for (const x of [92, 106, 120, 134, 148, 162, 176, 190]) rect(x, 326, 1, 15, ink);
    rect(89, 324, 114, 2, ink); rect(89, 324, 114, 1, '#b7c4c6');
    // Exterior monitors occupy the recessed space below the stairs.
    for (const [x,w] of [[52,26],[92,50]]) {
      rect(x, 340, w, 23, '#142649');
      for (let j=0; j<4; j++) {
        rect(x+3, 344+j*4, w-7, 1, '#264c75');
        rect(x+3, 344+j*4, 3+(j*9)%15, 1, j===1 ? '#efac62' : '#5bafd2');
      }
    }
    for(let i=0;i<23;i++) {
      rect(116+i,342,1,18,'#173560');
      rect(116+i,350+Math.round(4*Math.sin(i*.43)+Math.sin(i*.9)),1,2,'#6edee3');
    }
  }
  if (room === 'balcony') {
    analyst(411,233,false,true);
    analyst(468,238,true);
    analyst(517,231,true);
    stamp(522,230,['.khhk','khjjhk','khhhhk','.khhk.']);
    stamp(513,242,['wwaacc','ggbaba','..kaba']);
    consoleAt(428,244);
    consoleAt(460,244);
    rect(501,243,11,12,'#372742');
    rect(502,243,9,1,'#eaad5e');
    rect(401,226,132,22, warm ? '#c87b3926' : '#33578926');
    for (const x of [414,461,504]) for (let y=225;y<248;y++) {
      rect(x + Math.floor((247-y)/4),y,3,1,'#ffebaa26');
    }
    for (let x=402; x<532; x+=6) rect(x, 249, 1, 7, '#181934');
    rect(399, 248, 135, 2, ink); rect(399, 248, 135, 1, '#db9c5c');
    // Enamel on the cupola, with top-left brass highlights.
    const x = 467, y = 149;
    for (const [r, color] of [[22,ink],[20,brass],[19,light],[18,'#814636'],[17,'#172447'],[15,'#274778']] as const) ellipse(x,y,r,r,color);
    ellipse(x+3,y-3,7,7,'#df8142'); ellipse(x+3,y-4,6,6,gold);
    for (let i=0;i<8;i++) {
      const a = i*Math.PI/4;
      rect(x+2+Math.round(11*Math.cos(a)), y-4+Math.round(11*Math.sin(a)), 2, 2, gold);
    }
    for (const [ox,oy,r] of [[-8,4,4],[-3,1,6],[3,4,4],[8,5,3]]) {
      ellipse(x+ox,y+oy,r,r,'#7596c6'); ellipse(x+ox,y+oy-1,r-1,r-1,'#fffbea');
    }
    rect(x-9,y+4,18,3,'#fffbea'); rect(x-8,y+7,17,1,'#bbd6e8');
  }
  if (room === 'aerology') {
    // The instrument cage and the two coats sit on the laboratory floor.
    analyst(706, 229, false); analyst(776, 229, true, true);
    consoleAt(791, 238);
    rect(721,245,38,2,'#1d4560'); rect(723,247,3,5,ink); rect(754,247,3,5,ink);
    rect(760,222,1,13,'#eedfb9');
    ellipse(761,211,10,12,'#789dac'); ellipse(761,210,9,12,'#ddc292');
    ellipse(759,210,7,11,warm ? '#ffdc8d' : '#f1e4c2');
    ellipse(757,208,4,8,warm ? '#fff3bd' : '#fff5d6'); rect(760,222,3,2,brass);
    rect(808,111,2,50,'#263956'); rect(808,112,1,48,'#a8acbc');
    rect(807,110,4,3,ink); rect(808,110,2,1,gold);
  }
  if (room === 'hall') {
    for (const [left,base,deep] of [[841,'#98384b','#4c2543'],[904,'#294887','#182955']] as const) {
      rect(left-1,323,18,3,ink);rect(left,323,16,1,gold);
      for (let i=0;i<16;i++) {
        const height=38-Math.abs(8-i);
        rect(left+i,326,1,height,i<2 || i>13 || i===10 ? deep : base);
        px(left+i,326+height,gold);
      }
      stamp(left+3,333,['....g.....','....w.....','..o.g.o...','...ggg....','gwggwggwg.','...ggg....','..o.g.o...','....w.....','....g.....']);
    }
    ellipse(881,264,17,17,'#2a233b'); ellipse(881,264,15,15,brass); ellipse(881,264,14,14,'#532f38');
    stamp(871,254,[
      '...ggggggggggggg...','...owwwwwggggggo...','ggggwggooooggoggggg','g..gwgoooooggoo...g',
      'wo.owgoooooggoo..og','og.owgoooooggoo..go','.ogowgggoogggooogo.','..ggoggggggggoogg..',
      '....oogggggggo.....','.....oggggggo......','......oogogo.......','........go.........',
      '........go.........','.......gggo........','.....ggggggoo......','.....oooooooo......',
    ]);
  }
  if (room === 'sphere') {
    // Restore the inner globe inside the existing armillary rings.
    const cx=453, cy=370;
    // An enamel inlay on the ornament, deliberately without labels.
    const world = [
      '    XX   X     XX', '   XXX  XX  XXXXXX', '   XX   X  XXXXXXXXX',
      '    X   XXX XXXXXXXXX', '       XXXXXXXXXXXXX', '    X XXXXXXXXX XXXX',
      '     XXXX  XXXXXXX  X', '      XX  XX  XXX X', '       X   X  XX',
      '     XXXX       X', '    XXXXXX XX    X', '    XXXXXXX X',
      '    XXXXXXXX  X', '    XXXXXXXXX  X', '     XXXXXXX',
      '       XXXXX', '        XXX', '        XXX  X', '        XXX X',
      '        XX  X', '        XX', '         X', '', '', '', '', '',
    ];
    ellipse(cx,cy,24,24,'#472e36');ellipse(cx,cy,23,23,gold);
    for(let v=-21;v<=21;v++) for(let u=-21;u<=21;u++) {
      const z2=21*21-u*u-v*v;
      if(z2<0) continue;
      const z=Math.sqrt(z2);
      const shade= z*.78 - .6*u - .54*v;
      const band=shade>22 ? 0 : shade>14 ? 1 : shade>4 ? 2 : 3;
      const lon=Math.atan2(u,z);
      const lat=Math.asin(v/21);
      const grid=Math.abs(Math.sin(lon*6))<.13 || Math.abs(Math.sin(lat*6))<.13;
      const land = (v >= -13 && v <= 13) && (world[v+13] ?? '').slice(Math.floor((u+21)*.5),Math.floor((u+21)*.5)+1)==='X';
      px(cx+u,cy+v,land ? ['#ffe7a2','#e5b265','#c28d4c','#97633a'][band]
        : grid ? '#7194af' : ['#739eca','#436699','#203968','#102448'][band]);
    }
    for(let x=-29;x<=29;x++) {
      const y = cy+Math.round(x*.43 + Math.sqrt(29*29-x*x)*.18);
      rect(cx+x,y,1,3,'#96532f'); px(cx+x,y,light);
    }
    // Narrow streams, leaving the stone rim untouched.
    for (const x of [414,420,430,477,486,494]) {
      rect(x,400,3,16,'#385e82');rect(x,400,1,15,'#aecfce');
      rect(x+1,403,1,10,'#659ab8');
      rect(x-1,416,5,1,'#91bab6');
    }
  }
  if (room === 'sonde') {
    // Daytime radiosonde in the far field, with seam shading and a payload.
    const cx=639;
    for (let y=-16;y<=22;y++) {
      const w = Math.round(y<2 ? Math.sqrt(1-(y/17)**2)*14 : 14*(22-y)/20);
      for(let x=-w;x<=w;x++) {
        const q=x/Math.max(1,w);
        px(cx+x,54+y, Math.abs(x)===w ? '#665c7b' : Math.abs(q-.39)<.047 || Math.abs(q+.54)<.047 ?
          '#9985a1' : q<-.55 ? '#8c819c' : q<-.05 ? '#b7a7b6' : q<.42 ? '#d5b7ae' : q<.87 ? '#ecc6a4' : '#ffdfaf');
      }
    }
    rect(cx-1,75,3,2,'#6e5968');rect(cx,77,1,10,'#827585');
    rect(cx-1,87,3,4,'#493b5b');px(cx+1,87,gold);
  }
}

/** One upload on a light change, no image allocation in the update loop. */
export class StationInteriors {
  private readonly windows = new Map<keyof typeof INSETS, Phaser.GameObjects.Image>();
  private readonly texture?: Phaser.Textures.CanvasTexture;
  private readonly signal: Phaser.GameObjects.Graphics;
  private lightKey = '';
  private packet = -1;
  private beacon = false;

  constructor(private readonly scene: Phaser.Scene, private readonly quay = false) {
    this.signal = scene.add.graphics().setDepth(3.6);
    const canvas = scene.game.canvas?.ownerDocument.createElement('canvas');
    if (!canvas) return;
    canvas.width=WIDTH;
    canvas.height=HEIGHT;
    const ctx=canvas.getContext('2d', {alpha:true});
    if (!ctx) return;
    const texture=scene.textures.addCanvas(ATLAS,canvas);
    if (!texture) return;
    this.texture=texture;
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    for(const room of Object.keys(INSETS) as (keyof typeof INSETS)[]) {
      const [x,y,w,h,u,v] = INSETS[room];
      texture.add(room,0,u,v,w,h);
      const image=scene.add.image(x/2,(y+20)/2,ATLAS,room).setOrigin(0,0).setScale(.5).setDepth(3.4);
      this.windows.set(room,image);
    }
  }

  light(style:R09PhaseStyle, rain:boolean, night:boolean) {
    const key = [style.scenery,style.lights,rain,night].join('/');
    if (!this.texture || this.lightKey===key) return;
    this.lightKey=key;
    const ctx=this.texture.getContext();
    ctx.clearRect(0,0,WIDTH,HEIGHT);
    this.beacon=style.lights>.4;
    this.packet=-1;
    for (const [room,image] of this.windows) {
      const [x,y,w,h,u,v]=INSETS[room];
      ctx.save();
      ctx.beginPath();
      ctx.rect(u,v,w,h);
      ctx.clip();
      ctx.translate(u-x,v-y);
      instruments(ctx,room,this.beacon,this.quay);
      ctx.globalCompositeOperation='source-atop';
      ctx.fillStyle=night ? '#111b493b' : rain ? '#28365747' : this.beacon ? '#ffa74b12' : '#5682a51a';
      ctx.fillRect(x,y,w,h);
      ctx.restore();
      if (room==='sonde') image.setVisible(!night && !rain).setAlpha(.86);
    }
    this.texture.refresh();
  }

  /** A pixel-aligned streamer, the mast flash and glints on the narrow falls
   * share the parent clock. The sky probe remains below the top HUD. */
  update(ms:number, still:boolean) {
    const packet = still ? 0 : Math.floor(ms/200);
    if (packet===this.packet) return;
    this.packet=packet;
    const g = this.signal.clear();
    if (this.quay) {
      if (packet%14<2 || packet%14===3) {
        for (const [x,y] of [[134,24],[130,31],[138,31]]) {
          g.fillStyle(0xff433b,.34).fillRect(x-1,y-1,2.5,2.5);
          g.fillStyle(0xfff6b3,1).fillRect(x-.5,y-.5,1,1);
        }
      }
      for (let i=0;i<12;i++) {
        const y = 211 + (packet + 5*i)%8;
        g.fillStyle(0xdaf7ff,.68).fillRect(203+i*4,y,.5,1.5);
      }
      return;
    }
    this.windows.get('sonde')?.setPosition(307.5 + Math.round(Math.sin(packet*.08)*4)/2,24 + Math.round(Math.cos(packet*.17)*3)/2);
    for(let i=0; i<7; i++) {
      const y=113+Math.round(i*.45+1.2*Math.sin(packet*1.1-i*.75));
      const h=9-Math.floor(i*.8);
      g.fillStyle(0x392139,.8).fillRect(405+i*1.5,(y+20)/2,1.5,(h+1)/2);
      g.fillStyle(i%2 ? 0xffe4c7 : 0xc44639,1).fillRect(405+i*1.5,(y+20)/2,1.5,h/2);
      g.fillStyle(i%2 ? 0xffffff : 0xff9a63,1).fillRect(405+i*1.5,(y+20)/2,1.5,.5);
    }
    if(this.beacon && (packet%14<2 || packet%14===3)) {
      g.fillStyle(0xff5438,.24).fillRect(133,19,4,4);
      g.fillStyle(0xff7d48,1).fillRect(134,20,2,2);
      g.fillStyle(0xffecbc,1).fillRect(134.5,20.5,1,1);
    }
    for(const [index,x] of [414,420,430,477,486,494].entries()) {
      const y=421+(packet*2+index*5)%13;
      g.fillStyle(0xd1faff,.73).fillRect(x/2,y/2,.5,1.5);
    }
  }

  destroy() {
    this.signal.destroy();
    this.windows.forEach(image => image.destroy());
    this.windows.clear();
    if(this.texture) this.scene.textures.remove(ATLAS);
  }
}
