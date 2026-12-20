import * as T from 'three';

// A hand-built low-poly backdrop beyond the playable fence, inspired by the
// fields and canal in Vĩnh Bảo. All static triangles share one vertex palette.
export function buildCountry(scene) {
  const vertices = [], colors = [];
  const tint = new T.Color();
  let seed = 3706;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  function tri(a,b,c,color) {
    vertices.push(...a,...b,...c);
    tint.setHex(color);
    for (let i=0;i<3;i++) colors.push(tint.r,tint.g,tint.b);
  }
  function quad(a,b,c,d,color) {
    tri(a,b,d,color);
    tri(b,c,d,color);
  }
  function plot(x,z,w,d,y,color) {
    quad([x,y,z],[x+w,y,z],[x+w,y,z+d],[x,y,z+d],color);
  }
  const rice=[0x89ad58,0xa1b960,0xd0bf67,0x689e58,0x72ac65,0x538553,0x98b464];
  plot(-680,-680,1360,1360,-1.4,0x768b51);
  for (let z=-530;z<420;z+=25) {
    for (let x=-480;x<480;) {
      const w=22+Math.floor(random()*44);
      plot(x,z,w-.9,24.1,-1.2,rice[Math.floor(random()*rice.length)]);
      for(let i=1;i<7;i++) plot(x+i*w/7,z,.12,24,-1.18,0x728f48);
      x+=w;
    }
  }
  // Clear the ground apron at the rear of the GLB (extending to z = -240).
  const river = x => -270 + 9*Math.sin(x/52) + 3*Math.cos(x/26);
  function tree(x,y,z) {
    const h = 2.4+random()*4.5, w = h*(.22+random()*.13);
    quad([x-.13,y,z],[x+.13,y,z],[x+.1,y+h*.65,z],[x-.1,y+h*.65,z],0x56412e);
    const shade=[0x2a684c,0x518049,0x3b7247,0x53874b][Math.floor(random()*4)];
    const ring = i=>[x+Math.cos(i*Math.PI/3)*w,y+h*.64,z+Math.sin(i*Math.PI/3)*w];
    for(let i=0;i<6;i++){
      tri(ring(i),ring(i+1),[x+.15,y+h,z],i%3===0?0x60934f:shade);
      tri(ring(i+1),ring(i),[x,y+h*.31,z],0x275a42);
    }
  }
  for(let x=-430;x<430;x+=10) {
    const a=river(x), b=river(x+10);
    function strip(lo,hi,y,c){
      quad([x,y,a+lo],[x+10,y,b+lo],[x+10,y,b+hi],[x,y,a+hi],c);
    }
    strip(-21,21,-.8,0x54834f);
    strip(-15,15,-.63,0x408e95);
    strip(10,15,-.61,0x529e92);
    strip(-18,-15.8,-.6,0xc5ae81);
    if(random()<.8 && Math.abs(x+24)>6) tree(x,-.8,a+17);
    if(random()<.85 && Math.abs(x+21)>6) tree(x+3,-.8,a-19);
    for(let i=0;i<3;i++) plot(x+random()*6,a-10+random()*17,1+random()*4,.16,-.58,0x9acbbb);
  }
  // A small crossing for the aerial route. The approach meets both banks.
  const mid=river(-24);
  plot(-26,mid-126,4,104,-1.08,0xcba66a);
  plot(-26,mid+22,4,-240-mid-22,-1.07,0xcba66a);
  for(let z=mid-23;z<mid+23;z+=2) {
    const height=t=>-1.1+2.48*Math.max(0,1-((t-mid)/23)**2);
    const h=height(z), k=height(z+2);
    quad([-26,h,z],[-22,h,z],[-22,k,z+2],[-26,k,z+2],0xc7b38f);
    for(const x of [-26,-22]){
      quad([x,h-.34,z],[x,h,z],[x,k,z+2],[x,k-.34,z+2],0x877562);
      quad([x,h+.6,z],[x,h+.75,z],[x,k+.75,z+2],[x,k+.6,z+2],0xb44429);
      quad([x,h,z],[x,h+.74,z],[x,h+.74,z+.13],[x,h,z+.13],0x8b432b);
      if(Math.abs(z-mid)===9) quad([x,-1,z],[x,h,z],[x,h,z+1],[x,-1,z+1],0x635448);
    }
  }
  for(const [x,z] of [[-53,-319],[-39,-324],[12,-306],[27,-303],[46,-298],[-122,-311]]) {
    for(const end of [z,z+7]) {
      quad([x,-1.25,end],[x,2.5,end],[x+10,2.5,end],[x+10,-1.25,end],0xf7dcab);
      tri([x,2.5,end],[x+10,2.5,end],[x+5,5,end],0xebcb98);
      const face=end+(end===z?-.04:.04);
      quad([x+4,-1.25,face],[x+6,-1.25,face],[x+6,1.5,face],[x+4,1.5,face],0x235856);
    }
    for(const side of [x,x+10]) {
      quad([side,-1.25,z],[side,2.5,z],[side,2.5,z+7],[side,-1.25,z+7],0xe6bd84);
      quad([side,2.5,z-.3],[x+5,5,z-.3],[x+5,5,z+7.3],[side,2.5,z+7.3],side===x?0xc15431:0x8e3928);
    }
    tree(x+12,-1.2,z+5);tree(x+8,-1.2,z+12);
  }
  for (let z=-175;z<155;z+=7) {
    tree(-215+random()*6,-1,z);
    tree(218+random()*5,-1,z);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const fields=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  fields.name='Vĩnh Bảo • Đồng lúa và kênh nước';
  scene.add(fields);
}

export function pennants(parent, a, b, count, sag=.7) {
  const pos=[], colors=[];
  const color=new T.Color();
  const palette=[0xf95443,0xffcd54,0x39ceb5,0xff8157,0xfdf2c9];
  const point=t=>[T.MathUtils.lerp(a[0],b[0],t),T.MathUtils.lerp(a[1],b[1],t)-sag*4*t*(1-t),T.MathUtils.lerp(a[2],b[2],t)];
  const span=new T.Vector3(...a).distanceTo(new T.Vector3(...b))/count;
  for(let i=0;i<count;i++){
    const p=point(i/count), q=point((i+1)/count), m=point((i+.5)/count);
    pos.push(...p,...q,q[0],q[1]+.034,q[2],...p,q[0],q[1]+.034,q[2],p[0],p[1]+.034,p[2]);
    for(let k=0;k<6;k++) colors.push(.25,.16,.1);
    m[1]-=span*.8; m[2]+=.06*Math.sin(i);
    pos.push(...point((i+.08)/count),...point((i+.92)/count),...m);
    color.setHex(palette[i%palette.length]);
    for(let k=0;k<3;k++)colors.push(color.r,color.g,color.b);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const flags=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false}));
  parent.add(flags);
}

// The banner and its pennants are attached to the two blue posts already
// planted in the courtyard. The entrance adds no walls or collision boxes.
export function festivalSign(scene) {
  pennants(scene,[2.46,7.4,-46.15],[12.8,7.4,-39],27,1.22);
  const canvas=document.createElement('canvas');
  canvas.width=512; canvas.height=320;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#193e40';ctx.fillRect(0,0,512,320);
  ctx.fillStyle='#fff3cc';ctx.fillRect(8,8,496,304);
  ctx.fillStyle='#bf382b';ctx.fillRect(8,222,496,90);
  ctx.textAlign='center';
  ctx.fillStyle='#193e40';
  ctx.font='900 54px "Segoe UI",sans-serif';ctx.fillText('HỘI THAO',256,85,282);
  ctx.fillStyle='#bd392d';
  ctx.font='italic bold 74px Georgia,serif';ctx.fillText('Phượng Đỏ',256,172);
  ctx.fillStyle='#fff8de';ctx.font='bold 36px "Segoe UI",sans-serif';ctx.fillText('VÀO CHƠI   →',256,279);
  for (const x of [76,436]){
    ctx.save();ctx.translate(x,63);
    for(let i=0;i<5;i++){
      ctx.rotate(2*Math.PI/5);ctx.fillStyle=i===0?'#ff9358':'#e44c35';
      ctx.beginPath();ctx.ellipse(0,-17,11,18,0,0,7);ctx.fill();
    }
    ctx.fillStyle='#ffcc56';ctx.beginPath();ctx.arc(0,0,8,0,7);ctx.fill();ctx.restore();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const sign=new T.Mesh(new T.PlaneGeometry(2.24,1.4),new T.MeshBasicMaterial({map,toneMapped:false}));
  sign.position.set(12.8,2.63,-38.70);
  scene.add(sign);
  return sign;
}

export function foldedPlane(gold) {
  const paper=new T.BufferGeometry();
  const tip=[0,.16,-1.55], keel=[0,-.24,.85];
  const pos=[],colors=[];
  for(const side of [-1,1]){
    const fin=[side*.18,.03,.8], edge=[side*1.2,.24,1.1];
    function face(a,b,c,col){
      pos.push(...a,...b,...c);
      const t=new T.Color(col);
      for(let i=0;i<3;i++)colors.push(t.r,t.g,t.b);
    }
    const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
    face(tip,keel,fin,gold?0xcf8624:0x75bac5);
    face(tip,fin,edge,gold?0xffd052:side===1?0xfff7dd:0xe1f4ff);
    const band=(t,p)=>{const v=mix(tip,mix(fin,edge,p),t);v[1]+=.009;return v;};
    face(band(.82,0),band(.82,1),band(.91,1),0xf85536);
    face(band(.82,0),band(.91,0),band(.91,1),0xf85536);
  }
  paper.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  paper.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return new T.Mesh(paper,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false}));
}

export function groundShadow(parent,radius) {
  const shadow = new T.Mesh(new T.CircleGeometry(radius,22),new T.MeshBasicMaterial({
    color:0x132726,opacity:.48,transparent:true,depthWrite:false
  }));
  shadow.rotation.x=-Math.PI/2;
  parent.add(shadow);
  return shadow;
}

export function halo(parent, radius, color, width=.055) {
  const mesh = new T.Mesh(new T.TorusGeometry(radius,width,7,48),
    new T.MeshBasicMaterial({color,toneMapped:false}));
  parent.add(mesh);
  return mesh;
}

// All resources in a temporary game group are local to that round.
export function releaseRound(group) {
  const geometry = new Set(), materials = new Set();
  group.traverse(object=>{
    if(object.isInstancedMesh) object.dispose();
    if(object.geometry) geometry.add(object.geometry);
    if(object.material) materials.add(object.material);
  });
  group.removeFromParent();
  for(const item of geometry) item.dispose();
  for(const material of materials) {material.map?.dispose();material.dispose();}
}
