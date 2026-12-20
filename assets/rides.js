import * as THREE from 'three';
import { makeMotorbike, setParkingPose } from '../campus-parking.js';
import { bikes, scooters, inMainGate, nearSideGate } from './ride-rules.mjs';

const nameOf = THREE.PropertyBinding.sanitizeNodeName;
const distance = (a,b) => Math.hypot(a.x - b.x, a.z - b.z);
const xyz = ({ x,y,z,yaw }) => ({ x,y,z,yaw });

// Extract just the iron leaves before the masonry enters the static collision grid.
function splitGate(campus, scene) {
  const entrance = campus.getObjectByName(nameOf('Side entrance masonry • +2/+0'));
  const steel = entrance?.children.find(child => /Cong_phu_sat/.test(child.material?.name));
  if (!steel) return [];
  steel.updateWorldMatrix(true, false);
  const geometry = steel.geometry.index ? steel.geometry.toNonIndexed() : steel.geometry.clone();
  geometry.applyMatrix4(steel.matrixWorld);
  const p = geometry.attributes.position;
  const leaves = [-1, 1].map(side => {
    const indices = [];
    for (let i = 0; i < p.count; i += 3) {
      if ((p.getX(i) + p.getX(i+1) + p.getX(i+2) - 3 * 64.164) * side > 0) indices.push(i,i+1,i+2);
    }
    const hinge = new THREE.Vector3(64.164 + side * 3.603, 0, -3.88);
    const half = geometry.clone().translate(-hinge.x, 0, -hinge.z);
    half.setIndex(indices);
    const mesh = new THREE.Mesh(half, steel.material);
    mesh.position.copy(hinge);
    scene.add(mesh);
    return mesh;
  });
  geometry.dispose();
  steel.removeFromParent();
  return leaves;
}

export function createRides({ scene, walker, post, identity, notice, sound, resetInput,
  floor, collides, canUse, mobile, settle }) {
  const fleet = new Map();
  const panel = document.querySelector('#rideControls');
  const mount = panel.querySelector('.ride-toggle');
  const gateButton = panel.querySelector('.gate-toggle');
  const info = panel.querySelector('span');
  info.setAttribute('role','status');
  let feedback = '', feedbackUntil = 0;
  function report(text) {
    feedback = text;
    feedbackUntil = performance.now() + 4000;
    info.textContent = text;
  }
  let leaves = [], gateOpen = false, fraction = 0, revision = -1;
  let key = null, pending = false, speed = 0, pushing = false, generation = 0;

  function prepare(campus) {
    leaves = splitGate(campus, scene);
    const original = campus.getObjectByName(nameOf('Bike_02'));
    const spare = original?.clone();
    bikes.forEach(([name,x,z], index) => {
      const model = name ? campus.getObjectByName(nameOf(name)) : spare;
      if (!model) return;
      const root = new THREE.Group();
      root.position.set(x, model.position.y, z);
      const forward = new THREE.Vector3(1,0,0).applyQuaternion(model.quaternion);
      root.rotation.y = name ? Math.atan2(forward.x, forward.z) : Math.PI;
      model.position.set(0,0,0);
      model.rotation.set(0,-Math.PI/2,0);
      root.add(model);
      scene.add(root);
      add('bike-' + index, root);
    });
  }
  function add(id, root, slot) {
    fleet.set(id, { root, slot, home: root.position.clone(), angle: root.rotation.y });
  }
  function init(parking) {
    scooters.forEach(([x,z], index) => {
      const root = makeMotorbike([0xa83833,0x245a72,0xd9c694][index]);
      root.position.set(x, floor(x,z,.34) ?? .34, z);
      root.rotation.y = Math.PI / 2;
      scene.add(root);
      add('moto-' + index, root);
    });
    for (const {mesh, vehicles} of parking?.models ?? []) {
      vehicles.forEach((vehicle,index) => {
        const original = new THREE.Matrix4();
        mesh.getMatrixAt(index, original);
        const root = new THREE.InstancedMesh(mesh.geometry, mesh.material, 1);
        root.setMatrixAt(0, new THREE.Matrix4());
        root.setColorAt(0, new THREE.Color().fromArray(mesh.instanceColor.array, index * 3));
        root.position.copy(vehicle.approach);
        root.rotation.y = Math.PI;
        root.visible = false;
        scene.add(root);
        add(vehicle.id, root, { mesh, index, vehicle, original });
      });
    }
  }
  function sync(data) {
    if (!data || data.revision <= revision) return;
    revision = data.revision;
    if (data.gate !== gateOpen && nearSideGate(walker.x, walker.z)) sound.effect('door');
    gateOpen = data.gate;
    const active = new Map(data.vehicles.map(v => [v.key,v]));
    let mine = null;
    for (const [id, item] of fleet) {
      const state = active.get(id);
      const { slot, root } = item;
      if (slot && Boolean(state) !== Boolean(slot.vehicle.away)) {
        slot.vehicle.away = Boolean(state);
        slot.mesh.setMatrixAt(slot.index, state ? new THREE.Matrix4().makeScale(0,0,0) : slot.original);
        slot.mesh.instanceMatrix.needsUpdate = true;
        root.visible = Boolean(state);
      }
      item.owner = state?.owner;
      if (!state) {
        root.position.copy(item.home);
        root.rotation.y = item.angle;
      } else if (!state.owner) {
        root.position.copy(state.position);
        root.rotation.y = state.position.yaw + Math.PI;
      } else if (state.owner === identity()) mine = id;
    }
    if (mine !== key) {
      key = mine;
      speed = 0;
      pushing = false;
      resetInput();
      document.body.classList.toggle('driving', Boolean(key));
      if (key) {
        sound.effect('parking-horn');
        notice('Tiến/lùi bằng W/S, rẽ bằng A/D hoặc dùng cần điều khiển.');
      }
    }
  }
  function reset() {
    generation++;
    feedbackUntil = 0;
    pending = false;
    revision = -1;
    sync({ revision: 0, vehicles: [], gate: false });
    revision = -1;
    panel.hidden = true;
  }
  function canGate() {
    return leaves.length && !gateOpen && nearSideGate(walker.x,walker.z) && Math.abs(walker.y) < 2;
  }
  function closest() {
    let id, best = 2.4;
    for (const [k, item] of fleet) {
      if (item.owner || Math.abs(item.root.position.y - walker.y) > 1.35) continue;
      const d = distance(item.root.position, walker);
      if (d < best) { best = d; id = k; }
    }
    return id;
  }
  async function interact(action) {
    if (pending || !canUse() || !walker.onGround) return;
    const selected = key || closest();
    if (action === 'gate' ? !canGate() : !selected) return;
    const id = identity();
    if (!id) return report('Đang chờ kết nối phòng chơi…');
    const token = generation;
    const position = xyz(walker);
    if (action === 'take') {
      const root = fleet.get(selected).root;
      if (!collides(root.position.x, root.position.z, root.position.y)) {
        Object.assign(position, { x:root.position.x, y:root.position.y, z:root.position.z });
      }
      position.yaw = root.rotation.y - Math.PI;
    }
    pending = true;
    feedbackUntil = 0;
    info.textContent = 'Đang xử lý…';
    speed = 0;
    resetInput();
    try {
      const state = await post('/api/ride', { id, action, key:selected, position }, AbortSignal.timeout(5500));
      if (generation !== token) return;
      if (!Array.isArray(state.vehicles)) return report('Máy chủ này chưa hỗ trợ lái xe.');
      sync(state);
      if (action === 'take') {
        if (key !== selected) return report('Chưa nhận được xe. Hãy thử lại.');
        Object.assign(walker, position);
        report(mobile ? 'Đã lên xe · Dùng cần điều khiển' : 'Đã lên xe · W/S tiến lùi · A/D rẽ');
      }
      if (action === 'park') {
        for (const side of [1,-1]) {
          const x = walker.x + .76 * side * Math.cos(walker.yaw);
          const z = walker.z - .76 * side * Math.sin(walker.yaw);
          const y = floor(x,z,walker.y,.38);
          if (y !== null && !collides(x,z,y)) { Object.assign(walker,{x,y,z}); break; }
        }
        notice('Đã xuống xe. Sau 30 giây không ai lấy, xe sẽ về chỗ cũ.');
      }
    } catch (error) {
      if (token === generation) {
        if (error.status === 404) report('Máy chủ này chưa hỗ trợ lái xe.');
        else if (error.name === 'TimeoutError' || error.name === 'TypeError') report('Mất kết nối với máy chủ. Hãy thử lại.');
        else report(error.message);
      }
    } finally {
      if (token === generation) pending = false;
    }
  }
  mount.onclick = () => interact(key ? 'park' : 'take');
  gateButton.onclick = () => interact('gate');
  function handleKey(event) {
    if (event.code === 'KeyE' && canGate() && canUse()) {
      if (!event.repeat) gateButton.click();
      return true;
    }
    if (event.code === 'KeyR' && canUse() && (key || closest())) {
      if (!event.repeat) mount.click();
      return true;
    }
    return Boolean(key && ['KeyP','KeyE','KeyF','Space'].includes(event.code));
  }
  function drive(dt, forward, side, move) {
    const lead = inMainGate(walker.x, walker.z);
    if (lead !== pushing) {
      pushing = lead;
      notice(lead ? 'Cổng chính · Đang dắt xe qua cổng.' : 'Đã lên xe lại.');
    }
    const limit = lead ? 2.25 : key.startsWith('bike-') ? 8.5 : 13;
    const turn = side * (forward < 0 ? -1 : 1);
    walker.yaw = THREE.MathUtils.euclideanModulo(walker.yaw - turn * dt * 2.25 + Math.PI, Math.PI*2) - Math.PI;
    const target = forward < 0 ? 2 * forward : Math.min(1,forward) * limit;
    speed = THREE.MathUtils.clamp(THREE.MathUtils.lerp(speed, target, 1 - Math.exp(-dt * (forward ? 5 : 10))), -2, limit);
    if (Math.abs(speed) < .05) speed = 0;
    const beforeX = walker.x, beforeZ = walker.z;
    move(-Math.sin(walker.yaw) * dt * speed, -Math.cos(walker.yaw) * dt * speed);
    if (Math.hypot(walker.x - beforeX,walker.z - beforeZ) < Math.abs(speed) * dt * .1) speed = 0;
  }
  function pose(id, avatar, velocity, dt) {
    const item = fleet.get(id);
    if (!item) return;
    const { root } = item;
    root.position.copy(avatar.position);
    root.rotation.y = avatar.rotation.y;
    if (inMainGate(root.position.x, root.position.z)) {
      const across = Math.cos(root.rotation.y);
      const side = (root.position.x + across * .54 < 4.1 || root.position.x + across * .54 > 10.7) ? -1 : 1;
      root.position.x += side * across * .54;
      root.position.z -= side * Math.sin(root.rotation.y) * .54;
      root.position.y = floor(root.position.x,root.position.z,root.position.y,.38) ?? root.position.y;
      avatar.userData.arms[side > 0 ? 1 : 0].rotation.x = -.93;
      return;
    }
    settle(avatar);
    const bike = id.startsWith('bike-');
    const data = avatar.userData;
    data.bodyPivot.rotation.x = bike ? .19 : .1;
    setParkingPose(avatar, 1, 0);
    avatar.position.y += (bike ? .90 : .84) - data.gait.hipHeight;
    const back = bike ? -.18 : -.1;
    avatar.position.x += back * Math.sin(root.rotation.y);
    avatar.position.z += back * Math.cos(root.rotation.y);
    if (bike) {
      item.pedal = ((item.pedal ?? 0) + velocity * dt * 1.35) % (2 * Math.PI);
      for (let i=0; i<2; i++) {
        const bend = Math.sin(item.pedal + i * Math.PI);
        data.legs[i].rotation.x = -.81 + bend * .42;
        data.knees[i].rotation.x = 1.15 - bend * .53;
      }
    }
  }
  function update(dt, started) {
    fraction = THREE.MathUtils.clamp(fraction + (gateOpen ? 1 : -1) * dt * 1.45, 0, 1);
    for (let i=0; i<leaves.length; i++) leaves[i].rotation.y = (i ? -1 : 1) * fraction * Math.PI / 2;
    const available = started && canUse() && walker.onGround;
    const candidate = available && !key ? closest() : null;
    const gate = available && canGate();
    const hide = !available || !(candidate || key || gate);
    if (panel.hidden !== hide) panel.hidden = hide;
    if (panel.hidden) return;
    if (gateButton.hidden === Boolean(gate)) gateButton.hidden = !gate;
    if (mount.hidden === Boolean(key || candidate)) mount.hidden = !(key || candidate);
    if (mount.disabled !== pending) mount.disabled = gateButton.disabled = pending;
    const caption = key ? 'Xuống xe' : candidate?.startsWith('bike-') ? 'Đi xe đạp' : candidate?.startsWith('parking-') ? 'Lái xe điện' : 'Lái xe máy';
    const label = (mobile ? '' : '[R] ') + caption;
    if (mount.textContent !== label) mount.textContent = label;
    const note = pending ? 'Đang xử lý…' : !identity() ? 'Đang chờ kết nối phòng chơi…'
      : performance.now() < feedbackUntil ? feedback
      : key ? (pushing ? 'Đang dắt xe' : Math.round(Math.abs(speed)*3.6) + ' km/h') : '';
    if (info.textContent !== note) info.textContent = note;
  }
  function blocked(x,z,y) {
    if (!leaves.length || y > 4.42 || x < 60.1 || x > 68.25 || z > -3.45 || z < -7.95) return false;
    // Distance to each moving leaf, including while it swings.
    for (const [i, leaf] of leaves.entries()) {
      const dx = x - leaf.position.x, dz = z - leaf.position.z;
      const a = leaf.rotation.y;
      const along = (dx * Math.cos(a) - dz * Math.sin(a)) * (i ? -1 : 1);
      if (along >= -.28 && along <= 3.89 && Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) < .38) return true;
    }
    return false;
  }
  return { prepare, init, reset, sync, handleKey, update, blocked, drive, pose,
    get key() { return key; }, get busy() { return Boolean(key || pending); }, get pending() { return pending; } };
}
