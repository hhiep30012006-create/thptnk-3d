import * as THREE from 'three';

// Read the paired curb vertices so the posts and their arms follow the bend in QL37.
function curbLine(campus) {
  const pavement = campus.getObjectByName('Sidewalk_SchoolNorth');
  if (!pavement?.isMesh) return [];
  pavement.updateWorldMatrix(true, false);
  const points = [];
  const attr = pavement.geometry.attributes.position;
  for (let i=0; i<attr.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(attr,i).applyMatrix4(pavement.matrixWorld);
    if (!points.some(p => p.distanceToSquared(point)<.0001)) points.push(point);
  }
  points.sort((a,b) => a.x-b.x);
  const curb = [];
  for (let i=0; i+1<points.length; i+=2) curb.push(points[i].z>points[i+1].z ? points[i] : points[i+1]);
  return curb;
}

function glowMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(48,48,0,48,48,48);
  for (const [r,a] of [[0,1],[.09,.71],[.21,.29],[.48,.087],[1,0]]) {
    gradient.addColorStop(r,'rgba(255,255,255,' + a + ')');
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,96,96);
  return new THREE.CanvasTexture(canvas);
}

export function createRoadLights({campus, scene, pack, addLamp, addObstacle}) {
  const curb = curbLine(campus);
  if (curb.length<2) return;
  const heads = [];
  const roadSpots = [];
  const lamps = new THREE.Group();
  lamps.name = 'QL37 • Đèn đường';
  const poles = new THREE.Group();
  const metal = new THREE.MeshBasicMaterial({color:0x3a515a});
  const trim = new THREE.MeshBasicMaterial({color:0x9babb2});
  const amber = new THREE.MeshBasicMaterial({color:0xffb343});
  const post = new THREE.CylinderGeometry(.064,.108,6.3,9);
  const base = new THREE.CylinderGeometry(.14,.19,.55,9);
  const band = new THREE.CylinderGeometry(.115,.115,.094,9);
  const arm = new THREE.CylinderGeometry(.052,.067,1,8);
  const cover = new THREE.BoxGeometry(.46,.135,.92);
  const up = new THREE.Vector3(0,1,0);
  function piece(geometry,material,position) {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.copy(position);
    poles.add(mesh);
    return mesh;
  }
  function bar(a,b) {
    const link = piece(arm,trim,a.clone().lerp(b,.5));
    link.scale.y = a.distanceTo(b);
    link.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize());
  }
  const positions = [-122,-104,-86,-68,-50,-32,-15,1.3,14.6,30,45,58.7,69.7,86,102,118,134];
  for (const x of positions) {
    const index = curb.findIndex(p => p.x>x);
    if (index<1) continue;
    const a = curb[index-1], b = curb[index];
    const tangent = b.clone().sub(a).normalize();
    const normal = new THREE.Vector3(-tangent.z,0,tangent.x);
    const origin = a.clone().lerp(b,(x-a.x)/(b.x-a.x)).addScaledVector(normal,-.48);
    const at = (height,offset=0) => origin.clone().addScaledVector(up,height).addScaledVector(normal,offset);
    piece(base,metal,at(.275));
    piece(post,metal,at(3.15));
    for (const h of [.66,.87,5.65]) piece(band,amber,at(h));
    addObstacle(new THREE.Box3(at(0).addScalar(-.14),at(6.3).addScalar(.14)));
    roadSpots.push({center:at(0,4.43),angle:Math.atan2(normal.x,normal.z)});

    function fixture(height,length) {
      bar(at(height-.79),at(height-.12,length*.41));
      bar(at(height-.12,length*.41),at(height,length));
      const lid = piece(cover,metal,at(height,length));
      lid.rotation.y = Math.atan2(normal.x,normal.z);
      const face = at(height-.092,length);
      heads.push({position:face,angle:lid.rotation.y});
      // A small vertical offset keeps the shaded pole from eclipsing the source.
      const street = length>0;
      addLamp(at(height-.26,length),street ? 0xffe4bc : 0xffdaa2,
        street ? 23 : 15,street ? 168 : 65,false);
    }
    fixture(6.32,2.62);
    // Lower, inward-facing luminaires on both sides of each entrance.
    if (Math.abs(x-7.5)<8 || Math.abs(x-64.16)<6) fixture(4.65,-1.96);
  }
  if (!heads.length) return;
  pack(poles);
  lamps.add(poles);
  for (const obj of [post,base,band,arm,cover,metal,trim,amber]) obj.dispose();

  const diffuser = new THREE.MeshStandardMaterial({color:0xf7f1de,emissive:0xffebc6,emissiveIntensity:0});
  const faces = new THREE.InstancedMesh(new THREE.BoxGeometry(.41,.075,.83),diffuser,heads.length);
  const matrix = new THREE.Matrix4();
  heads.forEach(({position,angle},i)=>faces.setMatrixAt(i,matrix.makeRotationY(angle).setPosition(position)));
  lamps.add(faces);

  // The far lamps retain their glow without adding any real-time lights.
  const centers = heads.map(({position}) => position.clone().addScaledVector(up,-.065));
  const halo = new THREE.Points(new THREE.BufferGeometry().setFromPoints(centers),
    new THREE.PointsMaterial({size:3.8,color:0xffda9b,map:glowMap(),opacity:0,
      blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}));
  halo.frustumCulled = false;
  lamps.add(halo);
  // Keep the bend readable beyond the nearest active lights, even on mobile.
  const road = campus.getObjectByName('Street_MainRoad');
  let pools;
  if (road?.isMesh) {
    const level = new THREE.Box3().setFromObject(road).max.y;
    const patch = new THREE.PlaneGeometry(22,8.2).rotateX(-Math.PI/2);
    const paint = new THREE.MeshBasicMaterial({
      map:halo.material.map, color:0xffd898, transparent:true, opacity:0,
      depthWrite:false, blending:THREE.AdditiveBlending, toneMapped:false
    });
    pools = new THREE.InstancedMesh(patch,paint,roadSpots.length);
    roadSpots.forEach(({center,angle},i) => {
      center.y = level+.009;
      pools.setMatrixAt(i,matrix.makeRotationY(angle).setPosition(center));
    });
    lamps.add(pools);
  }
  scene.add(lamps);
  return intensity => {
    halo.visible = intensity>.002;
    halo.material.opacity = intensity*.68;
    if (pools) {
      pools.visible = halo.visible;
      pools.material.opacity = intensity*.115;
    }
    diffuser.emissiveIntensity = intensity*2.6;
  };
}
