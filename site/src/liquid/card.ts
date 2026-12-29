import * as T from "three";
import type { Face } from "./face.ts";
const coverage = `
float over(float d,float w){return clamp(d/w+.5,0.,1.);}
float grade(float d){return max(length(vec2(dFdx(d),dFdy(d))),1e-5);}
`;
const vertexShader = `
varying vec2 v;
varying vec3 eye;
uniform float pixel;
void main(){
 vec2 n=normalize(position.xy-clamp(position.xy,vec2(-178,-263),vec2(178,263)));
 vec3 view=(modelViewMatrix*vec4(position,1.)).xyz*mat3(modelViewMatrix);
 float tilt=dot(view.xy,n)/max(abs(view.z),.001);
 vec2 pad=cameraPosition.z<0.?vec2(0.):n*pixel*min(8.,length(vec2(1.,tilt)));
 v=uv+pad/vec2(400.,570.);
 vec4 p=modelViewMatrix*vec4(position+vec3(pad,0.),1.);
 eye=normalize(-p.xyz)*mat3(modelViewMatrix);
 gl_Position=projectionMatrix*p;
}`;
const fragmentShader = `
varying vec2 v;
varying vec3 eye;
uniform sampler2D lettering,portrait,coins,paint,token;
uniform float back,era,sky,stamped,lit,press,shown;
uniform vec4 figure;
uniform vec2 center;
uniform vec2 dims,box;
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float sd(vec2 p,vec2 d,float r){
 vec2 q=abs(p)-d+r;return length(max(q,0.))+min(0.,max(q.x,q.y))-r;
}
vec4 sampleLayer(sampler2D tex,vec2 p){
 if(any(greaterThan(abs(p-.5),vec2(.5))))return vec4(0.);
 return textureLod(tex,p,0.);
}
// How much of a pixel lies where d is above zero, for a d that changes by w from one pixel to the next.
${coverage}
vec3 spectrum(float l){
 vec3 t=(l-vec3(625.,535.,455.))/vec3(72.,57.,62.);
 return exp(-t*t);
}
void main(){
 vec2 p=(v-.5)*vec2(400.,570.);
 float corner=sd(p,vec2(200,285),22.);
 float wc=grade(corner);
 vec2 view=normalize(eye).xy;
 vec2 shift=view*vec2(74.,52.);
 vec4 lake=texture2D(paint,.5+(center+(v-.5)*box*2.55)/dims);
 vec2 light=normalize(vec2(-.64,.78));
 vec2 tangent=normalize(vec2(.85,.53)+.23*sin(p.yx*.027)+.24*p/260.);
 float path=abs(dot(tangent,view+light*.82)+.69+dot(p,vec2(.00135,.00085)));
 vec3 rainbow=spectrum(path*1020.)+spectrum(path*510.)+.7*spectrum(path*340.)+.52*spectrum(path*255.);
 vec3 foil=.68*rainbow+.3*rainbow.brg+.12;
 float glint=dot(p,vec2(.83,.55))+dot(view,vec2(435.,235.));
 float glare=exp(-pow(abs(glint+58.)/53.,2.))+.38*exp(-pow(abs(glint+133.)/13.,2.));
 vec2 cell=p/3.;
 float grain=hash(floor(cell));
 float flakes=smoothstep(.91,.999,cos(grain*110.+view.x*15.+view.y*11.))*smoothstep(.56,.94,grain)*(1.-smoothstep(.06,.36,length(fract(cell)-.5)));
 vec2 fleck=p/21.;
 vec2 local=abs(fract(fleck)-.5);
 float stars=smoothstep(.94,1.,sin(hash(floor(fleck))*60.+view.x*14.-view.y*9.))*exp(-local.x*local.y*430.-length(local)*3.);
 float lines=.5+.5*sin(length(p-vec2(0.,65.))*.81+.86*sin(p.x*.21));
 vec3 metal=vec3(.86,.88,.93)+.082*cos(glint*.026)+.42*(foil-.54)+.18*(lake.rgb-.42*lake.a)+.026*lines;
 bool classic=era>.5;
 vec2 art=p-vec2(0.,classic?144.:105.);
 float frame=sd(art,vec2(181.,classic?121.:160.),12.);
 float wf=grade(frame);
 vec2 across=dFdx(art)/vec2(362.,242.),down=dFdy(art)/vec2(362.,242.);
 float d=length(p);
 float wd=grade(d);
 vec2 stamp=mat2(.994,-.11,.11,.994)*(p-vec2(-126.,-234.));
 float seal=sd(stamp,vec2(44.,16.),5.);
 float ws=grade(seal);
 float sweep=dot(p,vec2(.9,.34))+dot(view,vec2(598.,262.));
 float beam=exp(-pow(abs(sweep)/78.,2.));
 vec3 prism=.5+.5*cos(sweep*.042+lines*.18+vec3(.4,2.38,4.44));
 // Every edge below is drawn by how much of the pixel it covers. A plain test (frame<1.5) gives
 // a line no smoothing, and a line thinner than a pixel then comes and goes as the card tilts.
 vec3 col=metal;
 float sparkle=.16*glare+.56*flakes+.76*stars;
 vec3 hairline=vec3(.4,.42,.54);
 float window=1.-over(frame,wf);
 if(back>.5){
  float motif=sin(atan(p.y,p.x)*36.+sin(d*.088)*2.);
  col=vec3(.095,.095,.18)+.42*foil+.1*motif+.055*lines;
  col=mix(col,metal,over(d-110.,wd)-over(d-114.,wd)+over(d-117.,wd)-over(d-119.,wd));
  col=mix(col,metal,over(corner+12.,wc));
  vec3 rim=.63*foil+.47+.16*lines;
  col+=(hairline-metal)*(over(corner+9.7,wc)-over(corner+8.3,wc));
  col+=(rim-metal)*over(corner+8.,wc);
  col+=(.99-rim)*(over(corner+3.,wc)-over(corner+1.,wc));
  col+=sparkle;
 }else{
  // Around the art: a dark line, a white line, then the foil.
  col=mix(col,vec3(.57)+.48*prism,.18+.32*beam);
  col+=.09*glare+.11*beam;
  vec3 ink=vec3(.14,.12,.24);
  col=ink+(1.-ink)*over(frame-1.5,wf)+(col-1.)*over(frame-3.,wf)+sparkle;
  // Along the card's edge: a hairline, then the rim.
  col=mix(col,hairline+sparkle,over(corner+9.7,wc));
  col+=(.23+.58*prism+.32*foil+.25*beam+.45*flakes-hairline-sparkle)*over(corner+9.,wc);
  if(stamped>.5){
   vec3 rainbowStamp=.5+.5*cos(stamp.x*.096+view.x*11.+stamp.y*.09+vec3(.4,2.38,4.44));
   col=mix(col,.42+.57*rainbowStamp+.18*lines+.6*stars,1.-over(seal,ws));
  }
  if(classic)col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,.29)*vec3(1.02,1.,.96);
 }
 vec3 around=col;
 if(back<.5 && window>0. && classic){
  col=textureGrad(portrait,art/vec2(362.,242.)+.5,across,down).rgb+.045*glare;
  col*=1.-.2*exp(frame*.15);
 }else if(back<.5 && window>0.){
  vec2 z=art-shift*.54;
  float angle=atan(z.y+56.,z.x);
  float ray=pow(abs(cos(angle*17.)),6.);
  col=mix(vec3(.17,.086,.42),vec3(.98,.53,.14),(1.-smoothstep(.0,.92,length(z/260.))));
  if(sky>.5){
   col=mix(vec3(.16,.08,.46),vec3(.01,.57,.78),.5+z.y/350.);
   col+=vec3(.09,.48,.35)*exp(-length(z)/155.);
  }
  col+=.46*foil+.13*ray+.07*lines+.15*glare;
  col+=.28*exp(-abs(length(z)-108.)*.48);
  vec4 c=sampleLayer(coins,(art-shift*.24)/vec2(400.,352.)+.5);
  col=mix(col,c.rgb,c.a);
  vec4 hero=sampleLayer(portrait,(art+shift*figure.w+vec2(0.,figure.z))/figure.xy+.5);
  col=mix(col,hero.rgb,hero.a);
  col+=.068*glare+(.32*flakes+.92*stars)*(1.-hero.a);
  vec2 fg=art+shift*.8;
  vec4 leftCoin=sampleLayer(token,(fg-vec2(-144.,-101.))/vec2(59.,60.)+.5);
  vec4 rightCoin=sampleLayer(token,(fg-vec2(156.,-35.))/vec2(45.,46.)+.5);
  col*=1.-.27*exp(-pow(length(fg-vec2(-142.,-107.))/35.,4.));
  col=mix(col,leftCoin.rgb+.13*glare,leftCoin.a);
  col=mix(col,rightCoin.rgb+.13*glare,rightCoin.a);
  col*=1.-.28*exp(frame*.16);
 }
 if(back<.5)col=mix(around,col,window);
 vec4 type=texture2D(lettering,v);
 if(!classic && back<.5 && p.y< -64. && p.y> -109.){
  type.rgb+=beam*(.09+.32*prism)+.23*foil*glare+.47*stars+.35*flakes;
 }
 col=mix(col,type.rgb,type.a);
 // Under the pointer the rim catches the light all the way around the card, which is all of what
 // a click reaches. Pressed, the card is pushed toward the silver and out of that light.
 col+=lit*(1.-.75*press)*(.62*over(corner+9.,wc)*(1.-col)+.03);
 col*=1.-.16*press;
 gl_FragColor=vec4(col,shown*(cameraPosition.z<0.?1.:over(-corner,wc)));
}`;
const INK = "#121122";
const TITLE = '"Barlow Condensed",Impact,sans-serif';
const TEXT = '"DM Sans",Arial,sans-serif';

/** Lucide's keyboard, mouse and pointer icons, on its 24 unit grid. */
const ICONS: Record<string, ReadonlyArray<string>> = {
  keyboard: [
    "M10 8h.01",
    "M12 12h.01",
    "M14 8h.01",
    "M16 12h.01",
    "M18 8h.01",
    "M6 8h.01",
    "M7 16h10",
    "M8 12h.01",
    "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
  ],
  mouse: ["M12 2a7 7 0 0 1 7 7v6a7 7 0 0 1-14 0V9a7 7 0 0 1 7-7z", "M12 6v4"],
  touch: [
    "M22 14a8 8 0 0 1-8 8",
    "M18 11v-1a2 2 0 0 0-2-2a2 2 0 0 0-2 2",
    "M14 10V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v1",
    "M10 9.5V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v10",
    "M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15",
  ],
};

function surface(w: number, h: number, scale = 3) {
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const g = c.getContext("2d")!;
  g.scale(scale, scale);
  return g;
}

/**
 * A texture drawn on a canvas of its own. The canvas is let go of as soon as the graphics card has
 * the picture: kept, it takes as much memory again. To change the picture, or to send it again,
 * it has to be drawn again.
 */
function drawn() {
  const texture = new T.Texture();
  let canvas: HTMLCanvasElement | undefined;
  const clear = () => {
    // An emptied canvas gives its memory back at once, not when it is next collected.
    if (canvas) canvas.width = canvas.height = 0;
    canvas = undefined;
    texture.image = null;
  };
  texture.onUpdate = clear;
  return {
    texture,
    clear,
    put(next: HTMLCanvasElement) {
      clear();
      texture.image = canvas = next;
      texture.needsUpdate = true;
    },
  };
}

/** Breaks a blurb into lines no wider than max, in the font given. A line break in the blurb is kept. */
function wrap(g: CanvasRenderingContext2D, blurb: string, font: string, max: number) {
  g.font = font;
  return blurb.split("\n").flatMap((sentence) => {
    const lines: Array<string> = [];
    for (const word of sentence.split(/\s+/).filter(Boolean)) {
      const longer = lines.length ? lines.at(-1) + " " + word : word;
      if (lines.length && g.measureText(longer).width <= max) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  });
}

/** Draws the input icons in a row from x, centered on y. */
function inputs(
  g: CanvasRenderingContext2D,
  controls: ReadonlyArray<string>,
  x: number,
  y: number,
  size: number,
) {
  const gap = size * 0.42;
  let left = x;
  g.save();
  g.strokeStyle = INK;
  g.lineCap = g.lineJoin = "round";
  for (const control of controls) {
    g.save();
    g.translate(left, y - size / 2);
    g.scale(size / 24, size / 24);
    g.lineWidth = 2;
    for (const d of ICONS[control] ?? []) g.stroke(new Path2D(d));
    g.restore();
    left += size + gap;
  }
  g.restore();
}

/**
 * Draws a picture as a shape: only where it is drawn counts, and the color is the one given. It
 * is fitted into a square with its middle at x and y.
 */
function shape(
  g: CanvasRenderingContext2D,
  picture: HTMLImageElement,
  color: string,
  x: number,
  y: number,
  size: number,
) {
  const s = surface(size, size);
  const k = Math.min(size / picture.naturalWidth, size / picture.naturalHeight);
  const w = picture.naturalWidth * k,
    h = picture.naturalHeight * k;
  s.drawImage(picture, (size - w) / 2, (size - h) / 2, w, h);
  s.globalCompositeOperation = "source-in";
  s.fillStyle = color;
  s.fillRect(0, 0, size, size);
  g.drawImage(s.canvas, x - size / 2, y - size / 2, size, size);
}

/** Where the rule under a card's description is drawn, and the middle of the row beneath it. */
const RULE = 486,
  ROW = 519;
/**
 * The sizes of a card's lettering: where the title's baseline is and how big it is set, the same
 * for the description with the distance between its lines, how wide a line may be, the size of
 * the input icons and of the date, and how thick the rule is.
 */
const MODERN = {
  title: [388, 46],
  text: [418, 17, 22],
  measure: 342,
  icon: 21,
  date: 18,
  rule: 1.5,
};
const CLASSIC = {
  title: [323, 49],
  text: [365, 24, 31],
  measure: 350,
  icon: 24,
  date: 23,
  rule: 1.5,
};
const SMALL = { title: [323, 50], text: [366, 29, 35], measure: 330, icon: 30, date: 29, rule: 2 };

function label(back: boolean, card: Face, small: boolean, width: number, glyph?: HTMLImageElement) {
  const g = surface(400, 570, width / 400);
  function text(str: string, x: number, y: number, font: string, max = 370) {
    g.font = font;
    g.fillText(str, x, y, max);
  }
  const name = card.title.replace(/'/g, "’").toUpperCase();
  g.fillStyle = INK;
  if (back) {
    g.textAlign = "center";
    g.fillStyle = "#fcf9ff";
    // The symbol sits in the middle of the ring. A game without one shows its initial.
    if (card.glyph === undefined) text(card.title.charAt(0), 200, 337, `800 162px ${TITLE}`);
    else if (glyph && complete(glyph)) shape(g, glyph, "#fcf9ff", 200, 285, 200);
    text(name, 200, 453, `800 31px ${TITLE}`, 348);
    if (card.hint) text(card.hint, 200, 488, `650 18px ${TEXT}`, 335);
  } else {
    // Every card is arranged the same way: the art, the title, the description, a thin rule, then
    // one row with the Alpha stamp, the input icons and the date. Only the sizes differ: a classic
    // card's art is shorter and its type larger, and larger again where the cards are small.
    const size = !card.classic ? MODERN : small ? SMALL : CLASSIC;
    text(name, 24, size.title[0], `800 ${size.title[1]}px ${TITLE}`, 352);
    const font = `500 ${size.text[1]}px ${TEXT}`;
    wrap(g, card.blurb, font, size.measure).forEach((line, i) =>
      text(line, 26, size.text[0] + i * size.text[2], font, 348),
    );
    g.fillStyle = "#27253877";
    g.fillRect(24, RULE - size.rule / 2, 352, size.rule);
    g.fillStyle = INK;
    g.textAlign = "right";
    if (card.date) text(card.date, 375, ROW + size.date * 0.36, `650 ${size.date}px ${TEXT}`);
    inputs(g, card.controls, card.stamped ? 137 : 26, ROW, size.icon);
    if (card.stamped) {
      g.translate(74, ROW);
      g.rotate(-0.11);
      g.strokeStyle = INK;
      g.lineWidth = 1.6;
      g.beginPath();
      g.roundRect(-44, -16, 88, 32, 5);
      g.stroke();
      g.textAlign = "center";
      g.letterSpacing = "1.25px";
      text("ALPHA", 0.6, 5.5, "bold 17px monospace");
    }
  }
  return g.canvas;
}

/** Where the small pieces are scattered behind the figure: x, y, radius and turn. */
const SCATTER: ReadonlyArray<readonly [number, number, number, number]> = [
  [42, 66, 31, -0.28],
  [104, 33, 15, 0.34],
  [338, 104, 26, -0.49],
  [298, 49, 13, 0],
  [39, 206, 19, 0.44],
  [374, 266, 44, -0.38],
  [99, 119, 16, 0.53],
];

/**
 * The pictures the cards are made with. Each is asked for once and kept for as long as the pool
 * lives, because the cards are dealt afresh at every change of page and of the window's size. A
 * card that asked the server again each time lost its art whenever the answer did not come: with
 * the connection gone, or after a deploy that moved the picture. What is drawn from them for one
 * card, its lettering and its scattered pieces, is kept the same way: drawing it for every card at
 * once holds the page up as a game closes.
 */
function album(arrived: () => void) {
  const loader = new T.TextureLoader();
  const textures = new Map<string, T.Texture>();
  const drawings = new Map<string, HTMLImageElement>();
  const prints = new Map<string, ReturnType<typeof print>>();
  const pictures = {
    /** A picture to draw with in the shader. It is clear until it arrives. */
    texture(address: string) {
      let texture = textures.get(address);
      if (texture === undefined) {
        // One that does not arrive is asked for again by the next card that wants it.
        texture = loader.load(address, arrived, undefined, () => textures.delete(address));
        textures.set(address, texture);
      }
      return texture;
    },
    /** A picture to draw onto a canvas, once it is complete. */
    drawing(address: string) {
      let drawing = drawings.get(address);
      if (drawing === undefined) {
        drawing = new Image();
        drawing.addEventListener("error", () => drawings.delete(address), { once: true });
        drawing.src = address;
        drawings.set(address, drawing);
      }
      return drawing;
    },
  };
  return {
    texture: pictures.texture,
    /** What is drawn for a card, with anything that did not arrive the last time asked for again. */
    print(card: Face) {
      const small = matchMedia("(max-width:720px)").matches;
      const key = JSON.stringify(card);
      let made = prints.get(key);
      if (made === undefined)
        prints.set(key, (made = print(card, small, pictures.drawing, arrived)));
      made.ask(small);
      return made;
    },
    dispose() {
      for (const texture of textures.values()) texture.dispose();
      for (const made of prints.values()) made.dispose();
      textures.clear();
      drawings.clear();
      prints.clear();
    },
  };
}
type Album = ReturnType<typeof album>;

const complete = (picture: HTMLImageElement) => picture.complete && picture.naturalWidth > 0;

/** Draws the lettering of a card's two sides, and the pieces scattered behind its figure. */
function print(
  card: Face,
  small: boolean,
  drawing: (address: string) => HTMLImageElement,
  arrived: () => void,
) {
  const away = new AbortController();
  let glyph: HTMLImageElement | undefined;
  const labels = [drawn(), drawn()];
  let width = 0,
    requested = 0;
  let timer: number | undefined;
  const write = () => {
    if (width) labels.forEach((side, i) => side.put(label(!!i, card, small, width, glyph)));
  };
  const resize = () => {
    if (width === requested || timer !== undefined) return false;
    if (width) for (const side of labels) side.texture.dispose();
    width = requested;
    write();
    return true;
  };
  const letter = () => {
    if (away.signal.aborted) return;
    write();
    arrived();
  };
  void Promise.all([
    document.fonts.load('800 46px "Barlow Condensed"'),
    document.fonts.load('500 17px "DM Sans"'),
    document.fonts.load('800 21px "DM Sans"'),
  ]).then(letter);
  // Clear until the piece it is drawn with arrives.
  const coins = card.scatter === undefined ? undefined : drawn();
  const scatter = (piece: HTMLImageElement) => {
    const g = surface(400, 352);
    for (const [x, y, r, a] of SCATTER) {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.shadowColor = "#4d1638";
      g.shadowBlur = 12;
      g.drawImage(piece, -r, -r, r * 2, r * 2);
      g.restore();
    }
    coins?.put(g.canvas);
    arrived();
  };
  /** The pictures it is drawn with that it does not have yet, each with what to do with it. */
  const wanted = new Map<string, (picture: HTMLImageElement) => void>();
  if (card.glyph) wanted.set(card.glyph, (picture) => ((glyph = picture), letter()));
  if (card.scatter) wanted.set(card.scatter, scatter);
  return {
    labels: labels.map((side) => side.texture),
    coins: coins?.texture,
    fit(pixels: number) {
      const next = Math.min(1200, Math.ceil(pixels / 40) * 40);
      if (!next || next === requested) return;
      requested = next;
      if (!width) resize();
      else {
        clearTimeout(timer);
        timer = window.setTimeout(() => {
          timer = undefined;
          arrived();
        }, 180);
      }
    },
    resize,
    ask(compact: boolean) {
      if (compact !== small) {
        small = compact;
        if (card.classic) write();
      }
      for (const [address, draw] of wanted) {
        const picture = drawing(address);
        const use = () => {
          if (wanted.delete(address)) draw(picture);
        };
        if (complete(picture)) use();
        else picture.addEventListener("load", use, { once: true, signal: away.signal });
      }
    },
    dispose() {
      clearTimeout(timer);
      away.abort();
      for (const side of coins ? [...labels, coins] : labels) {
        side.clear();
        side.texture.dispose();
      }
    },
  };
}

/**
 * One card: a thin slab with a foil face on each side. It is blank until it is dressed as a
 * game's card, and can be dressed again as another's.
 */
function object3d(u: Record<string, T.IUniform>, pictures: Album) {
  const center = new T.Vector2(),
    box = new T.Vector2();
  const group = new T.Group(),
    shape = new T.Shape();
  shape.moveTo(-178, -285);
  shape.lineTo(178, -285);
  shape.absarc(178, -263, 22, -Math.PI / 2, 0, false);
  shape.lineTo(200, 263);
  shape.absarc(178, 263, 22, 0, Math.PI / 2, false);
  shape.lineTo(-178, 285);
  shape.absarc(-178, 263, 22, Math.PI / 2, Math.PI, false);
  shape.lineTo(-200, -263);
  shape.absarc(-178, -263, 22, Math.PI, Math.PI * 1.5, false);
  const body = new T.ExtrudeGeometry(shape, {
    depth: 4,
    bevelSegments: 4,
    bevelSize: 1.5,
    bevelThickness: 1.5,
  });
  body.translate(0, 0, -2);
  const edge = new T.MeshPhongMaterial({
    color: 11713233,
    shininess: 90,
    specular: 16777215,
    transparent: true,
  });
  const pixel = { value: 1 };
  edge.onBeforeCompile = (shader) => {
    shader.uniforms.pixel = pixel;
    const shared = `
      uniform float pixel;
      varying vec3 point,ray;
      vec3 offset(vec3 p){
        vec2 q=p.xy-clamp(p.xy,vec2(-178,-263),vec2(178,263));
        return vec3(q*max(0.,1.-22./max(length(q),.001)),p.z-clamp(p.z,-2.,2.));
      }
    `;
    shader.vertexShader =
      shared +
      shader.vertexShader
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal=normalize(offset(position));")
        .replace(
          "#include <project_vertex>",
          `point=position+(cameraPosition.z<0.?0.:pixel)*objectNormal;
       transformed=point;
       #include <project_vertex>
       ray=mvPosition.xyz*mat3(modelViewMatrix);
       if(cameraPosition.z>0.){
         float pad=pixel/max(abs(normalize(ray).z),.01);
         vec4 depth=projectionMatrix*(mvPosition+vec4(normalize(mvPosition.xyz)*pad*length(modelViewMatrix[0].xyz),0.));
         gl_Position.z=depth.z/depth.w*gl_Position.w;
       }`,
        );
    shader.fragmentShader =
      shared +
      coverage +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `vec3 dir=normalize(ray);
       float d=0.;
       float lo=0.,hi=720.;
       vec2 middle=point.xy-dir.xy*point.z/(abs(dir.z)<1e-5?1e-5:dir.z);
       if(cameraPosition.z>0.&&(abs(middle.x)>178.||abs(middle.y)>263.)){
         for(int i=0;i<12;i++){
           float t=(lo+hi)*.5;
           if(dot(offset(point+dir*t),dir)<0.)lo=t;
           else hi=t;
         }
         d=length(offset(point+dir*hi));
       }
       diffuseColor.a*=over(1.5-d,grade(d));
       if(diffuseColor.a==0.) discard;
       #include <opaque_fragment>`,
      );
  };
  const rim = new T.Mesh(body, edge);
  rim.renderOrder = -1;
  group.add(rim);
  const blank = new T.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  const sheet = new T.ShapeGeometry(shape);
  const spots = sheet.getAttribute("position"),
    uv = sheet.getAttribute("uv");
  for (let i = 0; i < spots.count; i++)
    uv.setXY(i, spots.getX(i) / 400 + 0.5, spots.getY(i) / 570 + 0.5);
  // How far the card is lit by the pointer, how far it is pressed, and how much of it shows
  // while it comes and goes between pages.
  const lit = { value: 0 },
    press = { value: 0 },
    shown = { value: 1 };
  // What the two sides show of the card's game, set by dress.
  const era = { value: 0 },
    sky = { value: 0 },
    stamped = { value: 0 },
    figure = { value: new T.Vector4() },
    portrait = { value: blank as T.Texture },
    coins = { value: blank as T.Texture },
    token = { value: blank as T.Texture },
    lettering = [{ value: blank as T.Texture }, { value: blank as T.Texture }];
  const faces = lettering.map((side, i) => {
    const material = new T.ShaderMaterial({
      transparent: true,
      vertexShader,
      fragmentShader,
      uniforms: {
        ...u,
        pixel,
        lit,
        press,
        shown,
        center: { value: center },
        box: { value: box },
        era,
        sky,
        stamped,
        figure,
        lettering: side,
        portrait,
        coins,
        token,
        back: { value: i },
      },
    });
    const plane = new T.Mesh(sheet, material);
    plane.position.z = i ? -3.6 : 3.6;
    plane.rotation.y = i * Math.PI;
    group.add(plane);
    return plane;
  });
  const picture = (address: string | undefined) => (address ? pictures.texture(address) : blank);
  let print: ReturnType<Album["print"]>;
  return {
    group,
    pixel,
    faces,
    /** Makes it the card of a game, whose facts the page writes from the game's game.json. */
    dress(card: Face) {
      print = pictures.print(card);
      const { labels, coins: pieces = blank } = print;
      era.value = card.classic ? 1 : 0;
      sky.value = card.sky === "deep" ? 1 : 0;
      stamped.value = card.stamped ? 1 : 0;
      figure.value.set(...card.frame);
      lettering.forEach((side, i) => (side.value = labels[i]!));
      portrait.value = picture(card.classic ? card.shot : card.figure);
      coins.value = pieces;
      token.value = picture(card.token);
    },
    fit: (pixels: number) => print.fit(pixels),
    resize: () => print.resize(),
    /** The pictures it is dressed in. */
    textures: () => [...lettering, coins, portrait, token].map(({ value }) => value),
    center,
    box,
    lit,
    press,
    /** Shows the whole card this strongly, from 0 to 1. */
    fade(amount: number) {
      shown.value = edge.opacity = amount;
    },
    // The pictures and what is drawn from them stay in the album for the next card that wants them.
    dispose() {
      for (const mesh of faces) mesh.material.dispose();
      for (const t of [blank, edge, body, sheet]) t.dispose();
    },
  };
}
export { album, object3d };
