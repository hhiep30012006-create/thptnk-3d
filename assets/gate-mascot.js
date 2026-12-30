import * as THREE from 'three';

// Local +Z points out of the gate. Keep the four animated groups independent.
export function buildGateMascot(root, pack) {
  const bay = 0x994b2e, chestnut = 0xb65f36, shadow = 0x74371f, caramel = 0xd38a59;
  const mane = 0x352025, lock = 0x51282a, hoof = 0x312630, cream = 0xffebc7;
  const ink = 0x211823, gold = 0xffc15a, teal = 0x087884, lightTeal = 0x1ca7a4;
  const paints = new Map();
  const ball = new THREE.SphereGeometry(1, 10, 7);
  const box = new THREE.BoxGeometry();
  const up = new THREE.Vector3(0,1,0);
  function shape(parent, geometry, color, x,y,z, sx=1,sy=1,sz=1) {
    if (!paints.has(color)) paints.set(color, new THREE.MeshBasicMaterial({color}));
    const mesh = new THREE.Mesh(geometry, paints.get(color));
    mesh.position.set(x,y,z);
    mesh.scale.set(sx,sy,sz);
    parent.add(mesh);
    return mesh;
  }
  const oval = (parent,color,...args) => shape(parent,ball,color,...args);
  function taper(parent,color,r0,r1,from,to,depth=1) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const center = a.clone().lerp(b,.5);
    const geometry = new THREE.CylinderGeometry(r1,r0,a.distanceTo(b),9);
    const piece = shape(parent,geometry,color,center.x,center.y,center.z,1,1,depth);
    piece.quaternion.setFromUnitVectors(up,b.sub(a).normalize());
    return piece;
  }
  function pivot(parent,x,y,z) {
    const group = new THREE.Group();
    parent.add(group);
    group.position.set(x,y,z);
    return group;
  }

  // Weight on the left hind hoof, the other braced against the gate pier.
  oval(root,bay,0,1.16,.292,.338,.544,.277);
  oval(root,shadow,0,.83,.26,.332,.293,.247);
  oval(root,chestnut,0,1.47,.334,.352,.296,.287);
  oval(root,caramel,0,1.234,.518,.21,.387,.077);
  taper(root,bay,.245,.18,[0,1.51,.321],[0,1.99,.493],.91);
  for (let i=0;i<5;i++) {
    oval(root,i%2 ? mane : lock,0,1.65+i*.084,.144+i*.048,.142,.17,.078).rotation.x=.33;
  }
  oval(root,bay,-.178,.752,.286,.182,.25,.17);
  taper(root,bay,.128,.083,[-.198,.7,.31],[-.233,.388,.374]);
  oval(root,shadow,-.233,.396,.374,.091,.099,.089);
  taper(root,cream,.092,.078,[-.233,.357,.374],[-.238,.132,.42]);
  taper(root,hoof,.122,.091,[-.238,.002,.446],[-.238,.139,.419],1.15);
  oval(root,bay,.19,.77,.31,.17,.22,.176);
  taper(root,chestnut,.126,.093,[.19,.764,.32],[.273,.535,.489]);
  oval(root,chestnut,.273,.535,.489,.102,.11,.107);
  taper(root,shadow,.086,.071,[.274,.53,.49],[.276,.47,.156]);
  taper(root,hoof,.11,.083,[.276,.458,.014],[.276,.47,.158]);

  const tail = pivot(root,-.21,.87,.113);
  for (let i=0;i<3;i++) {
    const out = -.17 - i*.043;
    taper(tail,i===1 ? lock : mane,.059,.088,[-.015,0,.006],[out,-.36,.03+i*.024]);
    taper(tail,i===1 ? lock : mane,.087,.009,[out,-.33,.03+i*.024],[out+.055,-.672+i*.059,.15]);
  }
  for (const s of [-1,1]) {
    const x = s*.303, lift = s>0 ? .078 : 0;
    oval(root,bay,x,1.454,.421,.11,.171,.125);
    taper(root,bay,.099,.077,[x,1.475,.427],[s*.34,1.252+lift,.578]);
    oval(root,chestnut,s*.34,1.252+lift,.578,.082,.087,.084);
    taper(root,chestnut,.074,.064,[s*.34,1.259+lift,.578],[x,1.074+lift,.61]);
    taper(root,hoof,.091,.073,[x,.963+lift,.635],[x,1.093+lift,.606],1.11);
  }

  // Turquoise school scarf with a gold-edged enamel "06" badge, all vertex colours.
  for (const s of [-1,1]) {
    taper(root,teal,.079,.071,[s*.276,1.612,.484],[0,1.451,.624],.59);
    taper(root,lightTeal,.026,.024,[s*.283,1.654,.507],[0,1.506,.65]);
  }
  taper(root,teal,.093,.014,[-.03,1.49,.631],[-.154,1.182,.65],.42);
  taper(root,gold,.135,.135,[0,1.414,.637],[0,1.414,.688]);
  taper(root,0x103e53,.116,.116,[0,1.414,.685],[0,1.414,.695]);
  for (const [x, pattern] of [[-.045,'abcdef'],[.045,'acdefg']]) {
    for (const [i,letter] of [...'abcdefg'].entries()) {
      if (!pattern.includes(letter)) continue;
      const [dx,dy] = [[0,2],[1,1],[1,-1],[0,-2],[-1,-1],[-1,1],[0,0]][i];
      shape(root,box,cream,x+dx*.029,1.414+dy*.029,.7,dx ? .016 : .065,dx ? .065 : .016,.008);
    }
  }

  const head = pivot(root,0,1.943,.511);
  oval(head,chestnut,0,.082,.119,.249,.233,.24);
  oval(head,bay,0,.014,.269,.207,.163,.232);
  oval(head,cream,0,.141,.376,.055,.094,.03).rotation.x=-.68;
  oval(head,cream,0,.087,.467,.032,.072,.025).rotation.x=-.59;
  oval(head,0xe0a678,0,-.059,.426,.211,.131,.153);
  oval(head,0xb97757,0,-.134,.419,.174,.072,.108);
  const eyes = pivot(head,0,.108,.321);
  for (const s of [-1,1]) {
    // Tapered ears, inset pink lining and a windswept forelock.
    oval(head,bay,s*.157,.305,.064,.073,.174,.062).rotation.z=-s*.31;
    oval(head,0xf19980,s*.164,.329,.107,.042,.114,.026).rotation.z=-s*.31;
    oval(head,shadow,s*.093,-.032,.553,.039,.025,.015).rotation.z=s*.27;
    oval(head,ink,s*.093,-.036,.564,.027,.017,.009).rotation.z=s*.27;
    oval(head,ink,s*.053,-.123,.548,.057,.009,.01).rotation.z=s*.146;
    oval(eyes,shadow,s*.15,0,-.016,.078,.087,.044);
    oval(eyes,0xfff6df,s*.151,0,-.006,.069,.077,.044);
    oval(eyes,0x69371b,s*.147,.001,.014,.055,.067,.038);
    oval(eyes,ink,s*.144,.005,.029,.044,.057,.029);
    oval(eyes,0xfffef4,s*.144-.013,.031,.053,.015,.018,.011);
    oval(eyes,cream,s*.144+.018,-.013,.055,.007,.007,.005);
    oval(head,mane,s*.151,.202,.263,.06,.014,.018).rotation.z=-s*.19;
  }
  oval(head,mane,0,.284,.138,.18,.087,.162);
  oval(head,lock,-.075,.274,.25,.077,.143,.084).rotation.z=-.84;
  oval(head,mane,.057,.26,.284,.11,.059,.079).rotation.z=-.33;
  taper(head,lock,.057,.003,[-.123,.258,.293],[-.222,.153,.234]);
  taper(head,mane,.051,.003,[.058,.255,.322],[-.05,.189,.367]);
  const geometries = new Set();
  for (const group of [root,head,tail,eyes]) {
    for (const child of group.children) if (child.isMesh) geometries.add(child.geometry);
    pack(group);
  }
  for (const geo of geometries) geo.dispose();
  for (const paint of paints.values()) paint.dispose();
  return {head,tail,eyes};
}
