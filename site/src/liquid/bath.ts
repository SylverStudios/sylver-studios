import * as T from 'three'
const vert=`
varying vec2 v;
void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}
`
const capacity=6
const lifetime=1.52
const shared=`
varying vec2 v;
uniform sampler2D field,paint,pressure;
uniform vec2 dims,view,box,impulse,at;
uniform vec4 waves[${capacity}];
uniform int count;
uniform sampler2D rings;
uniform float time,hit,seed,dt,brim;
float bell(float x){return exp(-x*x);}
float crestAt(vec2 p,vec4 w){return (length(p-w.xy)-w.z*500.)/23.;}
float waveStrength(vec4 w){return 1.-smoothstep(.05,${lifetime},w.z);}

vec2 flow(vec2 uv){return texture2D(field,uv).xy;}
vec3 tone(float a){return .5+.5*cos(a+vec3(0.,2.22,4.13));}
vec3 palette(float a){
 vec3 pink=vec3(1.,.075,.48),blue=vec3(.01,.83,1.),amber=vec3(1.,.43,.065),violet=vec3(.51,.15,1.);
 float s=mod(a,4.);
 float k=smoothstep(.58,1.,fract(s));
 if(s<1.)return mix(pink,blue,k);
 if(s<2.)return mix(blue,violet,k);
 if(s<3.)return mix(violet,amber,k);
 return mix(amber,pink,k);
}

`
const motion=`
float spin(vec2 q,vec2 x,vec2 y){return .5*(flow(q+x).y-flow(q-x).y-flow(q+y).x+flow(q-y).x);}

void main(){
 vec2 p=(v-.5)*dims;
 vec2 stepUV=1./vec2(textureSize(field,0));
 vec2 z=v-dt*flow(v)/dims;
 vec4 state=texture2D(field,z);
 vec2 vel=state.xy;
 float swell=0.;
 for(int i=0;i<count;i++){
  vec4 w=waves[i];
  float crest=crestAt(p,w);
  float push=waveStrength(w)*(bell(crest)-.67*bell(crest+1.8));
  swell+=push;
  vel+=normalize(p-w.xy+.001)*push*.53*dt;
 }
 vec2 dx=vec2(stepUV.x,0.),dy=vec2(0.,stepUV.y);
 vec4 l=texture2D(field,z-dx),r=texture2D(field,z+dx),b=texture2D(field,z-dy),t=texture2D(field,z+dy);
 vec4 avg=(l+r+b+t)*.25;
 vec2 q=(p-at)/min(49.,view.x*.09);
 float rad=length(q);
 float strength=bell(rad*1.45);
 float twist=spin(z,dx,dy);
 vec2 grad=vec2(abs(spin(z+dy,dx,dy))-abs(spin(z-dy,dx,dy)),abs(spin(z-dx,dx,dy))-abs(spin(z+dx,dx,dy)));
 vel+=grad/(.2+length(grad))*twist*.18*dt;
 float phase=time*.35;
 vec2 drift=vec2(sin(phase+p.y*.009)+cos(p.x*.005+phase),cos(phase+p.x*.008)-sin(p.y*.006-phase));
 vel=mix(vel,avg.xy,.065)*pow(.989,dt)+drift*.018*dt;
 vel+=impulse*strength*.235+hit*7.*q*bell(rad*1.05)+vec2(-q.y,q.x)*bell(rad*1.52)*length(impulse)*.13;
 vec2 axis=impulse/max(length(impulse),.01);
 vec2 side=vec2(-axis.y,axis.x);
 vec2 va=q-side*.68+axis*.55,vb=q+side*.68+axis*.55;
 vec2 whirl=va*bell(length(va)*1.6)-vb*bell(length(vb)*1.6);
 vel+=vec2(-whirl.y,whirl.x)*min(length(impulse),9.)*.39;
 vec2 vortex=q+axis*.62;
 float turn=.14+.17*sin(time*1.62);
 vel+=vec2(-vortex.y,vortex.x)*bell(length(vortex)*.86)*min(length(impulse),9.)*turn;
 float wave=state.z+swell*.56*dt;
 float rate=(state.w+.355*(avg.z-state.z)*4.)*.916;
 rate+=.009*length(impulse)*(1.-rad*rad*2.)*strength+hit*(1.-rad*rad*3.)*strength*1.18;
 wave=clamp((wave+rate)*.991,-4.,4.);
 vec2 edge=min(v,1.-v)*dims;
 float absorb=smoothstep(0.,52.,min(edge.x,edge.y));
 vel=vel*(.87+.13*absorb);
 wave*=.82+.18*absorb;
 rate*=.82+.18*absorb;
 if(abs(v.x-.5)>.494)vel.x=0.;
 if(abs(v.y-.5)>.494)vel.y=0.;
 gl_FragColor=vec4(vel/max(1.,length(vel)/9.),wave,rate);
}`
const solve=`
void main(){
 vec2 h=1./vec2(textureSize(field,0));
 vec2 x=vec2(h.x,0.),y=vec2(0.,h.y);
 float div=.5*(flow(v+x).x-flow(v-x).x+flow(v+y).y-flow(v-y).y);
 float sum=texture2D(pressure,v+x).x+texture2D(pressure,v-x).x+texture2D(pressure,v+y).x+texture2D(pressure,v-y).x;
 gl_FragColor=vec4((sum-div)*.248,0.,0.,1.);
}`
const project=`
void main(){
 vec2 h=1./vec2(textureSize(field,0));
 vec2 x=vec2(h.x,0.),y=vec2(0.,h.y);
 vec4 state=texture2D(field,v);
 vec2 grad=.5*vec2(texture2D(pressure,v+x).x-texture2D(pressure,v-x).x,texture2D(pressure,v+y).x-texture2D(pressure,v-y).x);
 state.xy=state.xy-grad*.96;
 gl_FragColor=state;
}`
const fronts=`
void main(){
 vec2 p=(v-.5)*dims;
 vec4 color=vec4(0.);
 for(int i=0;i<count;i++){
  vec4 w=waves[i];
  float ring=waveStrength(w)*bell(crestAt(p,w));
  color+=vec4(palette(w.w),1.)*ring;
 }
 gl_FragColor=color/max(1.,color.a);
}`
const pigment=`
void main(){
 vec2 p=(v-.5)*dims;
 vec2 z=v-flow(v-flow(v)*dt*.5/dims)*dt/dims;
 vec2 d=1./vec2(textureSize(paint,0));
 vec2 x=vec2(d.x,0.),y=vec2(0.,d.y);
 vec4 avg=(texture2D(paint,z+x)+texture2D(paint,z-x)+texture2D(paint,z+y)+texture2D(paint,z-y))*.25;
 vec4 ink=mix(texture2D(paint,z),avg,.077)*pow(.99855,dt);
 float k=length(p-at)/min(21.,view.x*.042);
 float amt=min(length(impulse)*.051,.74)*bell(k);
 ink=mix(ink,vec4(palette(time*1.72),1.),amt);
 if(count>0){
  vec4 ring=texture2D(rings,v);
  float wake=.023*dt/sqrt(float(count));
  ink=ink*(1.-wake*ring.a)+wake*ring;
  vec4 latest=waves[count-1];
  ink=mix(ink,vec4(palette(latest.w),1.),hit*.63*bell(length(p-latest.xy)/27.));
 }
 gl_FragColor=ink;
}`
const smoothField=`
void main(){
 vec2 h=1.36/vec2(textureSize(field,0));
 vec4 avg=texture2D(field,v)*4.;
 for(int i=0;i<8;i++){
  float a=float(i)*.785398;
  vec2 dir=vec2(cos(a),sin(a));
  avg+=texture2D(field,v+dir*h)*2.+texture2D(field,v+dir*h*2.);
 }
 gl_FragColor=avg/28.;
}`
const silver=`
uniform sampler2D soft,mirror;
float heightAt(vec2 uv){
 vec4 s=texture2D(soft,uv);
 return 1.23*s.z+.28*length(s.xy);
}
float panel(float d,float width,float feather){
 return 1.-smoothstep(width-feather,width+feather,abs(d));
}
void main(){
 vec2 p=(v-.5)*dims;
 vec2 u=p/max(300.,view.y*.56);
 vec2 h=vec2(6.,0.)/dims.x,j=vec2(0.,6.)/dims.y;
 vec2 slope=vec2(heightAt(v+h)-heightAt(v-h),heightAt(v+j)-heightAt(v-j))*.08333;
 vec4 ink=texture2D(paint,v);
 if(count>0){
  vec4 ring=texture2D(rings,v);
  ink=ink*(1.-.62*ring.a)+.62*ring;
 }
 vec2 current=texture2D(soft,v).xy;
 float a=time*.226;
 vec2 w=u+.013*current;
 w+=vec2(.28*sin(2.6*u.y+.71*a+cos(u.x*1.88-a)),.24*cos(2.25*u.x-.83*a+sin(u.y*2.8+a)));
 float m=sin(2.75*w.x+1.34*w.y+a+.76*sin(w.y*3.31-1.17*a));
 float n=cos(2.62*w.y-1.57*w.x-1.22*a+.59*cos(w.x*3.12+.64*a));
 float k=sin(3.52*w.x-2.71*w.y+.77*a+sin(m*1.84+a*.313));
 vec3 normal=normalize(vec3(.38*m+.13*n+.079*k,.3*n-.16*m+.107*k,1.)+vec3(slope*1.24,0.));
 vec3 R=reflect(vec3(0.,0.,-1.),normal);
 float y=.84*R.y+.24*R.x+.09*sin(4.*R.x);
 float x=R.x-.19*R.y;
 float toneValue=.765+.15*cos(R.y*4.7)+.09*sin(6.*x+1.7*y);
 toneValue+=.25*panel(y-.39,.18,.048)+.15*bell((y+.25)*5.);
 toneValue-=.31*panel(y-.104,.082,.035)+.115*bell((y-.14)*9.);
 toneValue-=.23*panel(x+.62,.067,.034)*smoothstep(-.59,.3,y);
 toneValue-=.15*panel(y+.45,.145,.055);
 toneValue+=.31*panel(y+.465,.025,.016)+.22*panel(x-.52,.096,.039)+.23*panel(y-.018,.018,.012);
 toneValue+=.21*bell((x+.38)*12.)*smoothstep(-.1,.6,y);
 vec3 base=vec3(.973,.989,1.018)*clamp(toneValue,.445,1.02);
 base+=.037*smoothstep(.48,.98,toneValue)*(tone(y*11.+R.x*4.+time*.112)-.5);
 float dye=clamp(ink.a,0.,1.);
 vec3 tint=ink.rgb/max(.003,dye);
 float amount=smoothstep(.012,.72,dye);
 float shine=smoothstep(.85,1.11,toneValue);
 vec3 film=tone(dot(R,vec3(2.4,4.1,2.)) + dye*5. + 2.*tint.b);
 vec3 alloy=mix(tint,film,.19);
 vec3 absorption=exp(-1.26*(1.-alloy)*amount*(1.-.87*shine));
 vec3 rgb=base*absorption+.19*amount*alloy*(1.-shine);
 rgb+=.19*amount*bell((y-.022)*33.);
 vec2 reverse=vec2(1.-v.x,v.y);
 float lift=min(1.,view.x/580.);
 vec2 shadowUV=reverse+vec2(12.,37.)*lift/dims;
 float shade=0.;
 for(int i=0;i<8;i++){
  float theta=float(i)*.785398;
  shade+=textureLod(mirror,shadowUV+vec2(cos(theta),sin(theta))*26.*lift/dims,4.2).a;
 }
 rgb*=1.-.46*step(v.y,brim)*shade/8.;
 gl_FragColor=vec4(rgb,1.);
}`
const copy=`
uniform sampler2D shown;
void main(){gl_FragColor=texture2D(shown,v);}`
/** The most pixels to a CSS pixel the liquid is drawn at. It has no fine detail, and its shader is the costly one. */
export const LIQUID=1.8
/** The liquid, which has nothing to draw into until `fit` is called, and again each time `dims`, `view` or the pixel ratio changes. `dims` is the canvas, and `view` the window it is seen through, which sizes the liquid's features: the canvas may reach past the window. `u.brim` is how far up the canvas the window's top is, from 0 to 1: above it no card casts a shadow. */
export function bath(renderer:T.WebGLRenderer,dims:T.Vector2,view:T.Vector2,box:T.Vector2,mirror:T.Texture){
 const at=new T.Vector2(),impulse=new T.Vector2()
 const pool:T.WebGLRenderTarget[]=[]
 function target(scale:number){
  const r=new T.WebGLRenderTarget(Math.round(dims.x/scale),Math.round(dims.y/scale),{type:T.HalfFloatType,depthBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter})
  pool.push(r);return r
 }
 let f:T.WebGLRenderTarget,g:T.WebGLRenderTarget,a:T.WebGLRenderTarget,b:T.WebGLRenderTarget,ink:T.WebGLRenderTarget,other:T.WebGLRenderTarget,soft:T.WebGLRenderTarget
 let shown:T.WebGLRenderTarget|null=null
 const waves=Array.from({length:capacity},()=>new T.Vector4())
 let hue=0
 const none=():{value:T.Texture|null}=>({value:null})
 const u={shown:none(),mirror:{value:mirror},soft:none(),field:none(),pressure:none(),paint:none(),dims:{value:dims},view:{value:view},box:{value:box},at:{value:at},impulse:{value:impulse},waves:{value:waves},count:{value:0},rings:none(),time:{value:0},seed:{value:1},dt:{value:1},hit:{value:0},brim:{value:1}}
 const mats=[motion,solve,project,pigment,silver,smoothField,copy,fronts].map(x=>new T.ShaderMaterial({uniforms:u,vertexShader:vert,fragmentShader:shared+x,depthTest:false,depthWrite:false}))
 const scene=new T.Scene(),camera=new T.Camera(),quad=new T.Mesh(new T.PlaneGeometry(2,2),mats[0])
 quad.frustumCulled=false;scene.add(quad)
 function draw(i:number,dest:T.WebGLRenderTarget|null){
  quad.material=mats[i];renderer.setRenderTarget(dest);renderer.render(scene,camera)
 }
 function show(){
  const own=renderer.getPixelRatio()>LIQUID?shown:null
  draw(4,own);if(own)draw(6,null)
 }
 function retire(){
  waves.push(waves.shift()!)
  u.count.value--
 }
 /** Starts the liquid afresh at the size it is now seen at. The materials stay, because the programs compiled for them go when they do, and compiling those again holds the page up. */
 function fit(){
  for(const r of pool.splice(0))r.dispose()
  const step=Math.max(2.4,Math.max(view.x,view.y)/395)
  f=target(step);g=target(step);a=target(step);b=target(step);ink=target(step*.46);other=target(step*.46);soft=target(step)
  // On a screen finer than the liquid is drawn, the liquid goes to a picture of its own size, and that is stretched over the canvas.
  shown=renderer.getPixelRatio()>LIQUID?new T.WebGLRenderTarget(Math.round(dims.x*LIQUID),Math.round(dims.y*LIQUID),{depthBuffer:false}):null
  if(shown)pool.push(shown)
  u.shown.value=shown?.texture??null;u.soft.value=soft.texture;u.field.value=f.texture
  u.pressure.value=a.texture;u.paint.value=ink.texture;u.rings.value=b.texture
  u.count.value=u.time.value=u.hit.value=hue=0
  u.seed.value=u.dt.value=1
  at.set(9999,9999);impulse.set(0,0)
 }
 return {u,fit,splash(point:T.Vector2){
  if(u.count.value===capacity)retire()
  waves[u.count.value++].set(point.x,point.y,0,hue)
  hue=(hue+1)%4
  at.copy(point)
  u.hit.value=1
 },run(dt:number){
  if(dt===0&&u.seed.value===0){show();return}
  for(let i=0;i<u.count.value;i++)waves[i].z+=dt/60
  while(u.count.value && waves[0].z>=lifetime)retire()
  u.time.value+=dt/60;u.dt.value=dt
  draw(0,g);u.field.value=g.texture
  for(let i=0;i<12;i++){draw(1,b);[a,b]=[b,a];u.pressure.value=a.texture}
  draw(2,f);u.field.value=f.texture
  if(u.count.value){draw(7,b);u.rings.value=b.texture}
  draw(3,other);[ink,other]=[other,ink];u.paint.value=ink.texture
  draw(5,soft);show();u.seed.value=0;u.hit.value=0;impulse.set(0,0)
 },dispose(){pool.forEach(r=>r.dispose());mats.forEach(m=>m.dispose());quad.geometry.dispose()}}
}
