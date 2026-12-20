import * as THREE from 'three';

const spotX = 24.65;
const railZ = -4.73;
const title = 'Nhà thám hiểm Quốc lộ 37';
const approachZones = [
  new THREE.Box3(new THREE.Vector3(spotX - .78, -.65, -7.45), new THREE.Vector3(spotX + .78, 2.7, -5.32)),
  new THREE.Box3(new THREE.Vector3(spotX - .78, -.65, -4.15), new THREE.Vector3(spotX + .78, 2.7, -2.05))
];
const shopInfo = {
  xoi: { buy: 'Mua 1 gói xôi', receipt: 'Đã mua 1 gói xôi.' },
  bread: { buy: 'Mua 1 ổ bánh mì', receipt: 'Đã mua 1 ổ bánh mì.' }
};

export function createSecretQuest({ scene, camera, walker, keys, getPlayer, floor, outdoorOpen, sound, addTarget, notice, resetInput, animatePlayerGait }) {
  const vector = new THREE.Vector3();
  const marker = new THREE.Mesh(new THREE.RingGeometry(.31, .38, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xf8d280, transparent: true, opacity: .76, depthWrite: false }));
  marker.name = 'SecretClimbMarker';
  marker.visible = false;
  scene.add(marker);
  const cone = new THREE.Mesh(new THREE.CircleGeometry(27, 20, -Math.PI / 2 - .37, .74).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffdb71, transparent: true, opacity: .14, depthWrite: false, side: THREE.DoubleSide }));
  cone.name = 'GuardVision';
  cone.visible = false;
  scene.add(cone);
  let guard;
  let enabled = false;
  let ready = false;
  let storageKey;
  let clue = false;
  let climbed = false;
  let parkingHelmet;
  let helmetFound = false;
  let bought = { xoi: false, bread: false };
  let motion;
  let failed = false;
  let pendingReport = false;
  const office = document.querySelector('#guardOffice');
  const report = document.querySelector('#guardReport');
  const text = document.querySelector('#reportText');
  const caption = document.querySelector('#guardCaption');
  let markerSide;
  const proxy = new THREE.Object3D();
  proxy.position.set(spotX, 1.15, railZ);

  function zoneIndex() {
    vector.set(walker.x, walker.y, walker.z);
    return approachZones.findIndex(zone => zone.containsPoint(vector));
  }

  function persist() {
    if (!storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify({ clue, climbed, bought, helmetFound, failed, pendingReport })); } catch {}
  }

  function profileChanged(profile) {
    if (motion) interrupt();
    enabled = profile.secret === true;
    document.querySelector('#reportStudent').textContent = profile.name + ' · Lớp ' + profile.className;
    const key = 'nk-secret:' + [profile.name.toLocaleLowerCase('vi'), profile.className, profile.year].join('|');
    if (storageKey !== key) {
      storageKey = key;
      clue = climbed = helmetFound = failed = pendingReport = false;
      bought = { xoi: false, bread: false };
      try {
        const data = JSON.parse(localStorage.getItem(key) || '{}');
        failed = data.failed === true;
        pendingReport = data.pendingReport === true;
        clue = data.clue === true;
        climbed = data.climbed === true;
        helmetFound = data.helmetFound === true;
        if (climbed) bought = { xoi: data.bought?.xoi === true, bread: data.bought?.bread === true };
      } catch {}
    }
    ready = false;
    if (parkingHelmet) parkingHelmet.visible = enabled && !helmetFound;
    if (!enabled) marker.visible = cone.visible = false;
  }

  function isWatched() {
    if (!guard) return false;
    const position = guard.root.position;
    const dx = walker.x - position.x;
    const dz = walker.z - position.z;
    const length = Math.hypot(dx, dz);
    return length > .1 && length < 27 && (motion || Math.abs(position.y - walker.y) < 3)
      && (dx * Math.sin(guard.root.rotation.y) + dz * Math.cos(guard.root.rotation.y)) / length > Math.cos(.37);
  }

  function destination(z) {
    const y = floor(spotX, z, .45);
    if (y === null) return null;
    const point = new THREE.Vector3(spotX, y, z);
    return outdoorOpen(point) ? point : null;
  }

  function beginClimb() {
    const side = zoneIndex();
    if (!enabled || !ready || motion || side === -1 || !walker.onGround) return;
    const player = getPlayer();
    const entry = destination(side === 0 ? -5.60 : -3.90);
    const exit = destination(side === 0 ? -2.77 : -6.80);
    if (!player || !entry || !exit) {
      notice('Chưa tìm được chỗ bám an toàn ở điểm này.');
      return;
    }
    const from = new THREE.Vector3(walker.x, walker.y, walker.z);
    const height = Math.max(entry.y, exit.y) + 4.72;
    motion = {
      from, entry, exit, side, player, start: performance.now(), yaw: walker.yaw, cameraStart: camera.position.clone(),
      highEntry: entry.clone().setY(height), highExit: exit.clone().setY(height)
    };
    resetInput();
    if (isWatched()) spotted();
  }

  function finishClimb(arrived) {
    const { player, from, exit, side, yaw } = motion;
    const point = arrived ? exit : from;
    Object.assign(walker, { x: point.x, y: point.y, z: point.z, yaw, velocityY: 0, onGround: true });
    player.position.copy(point);
    player.rotation.y = yaw + Math.PI;
    player.userData.arms.forEach(arm => { arm.rotation.x = 0; });
    player.userData.legs.forEach(leg => { leg.rotation.x = 0; });
    motion = undefined;
    keys.clear();
    if (arrived && side === 0 && !climbed) {
      failed = false;
      climbed = true;
      clue = true;
      persist();
      notice('Đã ra vỉa hè Quốc lộ 37. Tìm cô bán xôi và cô bán bánh mì nhé!');
    }
  }

  function say(message) {
    caption.textContent = message;
    caption.hidden = !message;
  }

  function spotted(resume = false) {
    failed = pendingReport = clue = true;
    climbed = false;
    bought = { xoi: false, bread: false };
    persist();
    resetInput();
    guard.wave?.stop();
    guard.root.visible = true;
    motion.patrol = guard.root.position.clone();
    motion.phase = resume ? 'office' : 'chase';
    motion.since = performance.now();
    document.body.classList.add('guard-scene');
    cone.visible = marker.visible = false;
    if (resume) {
      say('Văn phòng · Tòa giáo viên');
      return;
    }
    sound.effect('warning');
    say('Bác bảo vệ đã phát hiện bạn! “Em ơi, dừng lại!”');
    const outside = walker.z > railZ;
    const pathZ = outside ? -2.55 : -6.15;
    const lane = outside ? -.75 : -8.23;
    const g = motion.patrol;
    // Approach via the open gate or behind the planters. Turn into the player's lane.
    motion.route = outside ? [[g.x,g.z],[7.45,-7.2],[7.45,lane],[21.65,lane],[21.65,pathZ],[16.1,pathZ]]
      : [[g.x,g.z],[g.x,lane],[21.65,lane],[21.65,pathZ],[16.1,pathZ]];
    motion.pathZ = pathZ;
    motion.landing = motion.player.position.clone();
    motion.drop = Math.max(.42, (walker.y-.34)*.18);
    motion.distance = motion.route.reduce((sum,[x,z],i,a) => i ? sum+Math.hypot(x-a[i-1][0],z-a[i-1][1]) : 0, 0);
  }

  function pose(isGuard, x, y, z, angle, stride) {
    const root = isGuard ? guard.root : motion.player;
    const {arms,legs} = guard;
    root.position.set(x,y,z);
    root.rotation.y = angle;
    if (!isGuard) {
      Object.assign(walker,{x,y,z,yaw:angle-Math.PI,onGround:true,velocityY:0});
      root.position.y += animatePlayerGait(root,motion.dt || .016,stride,stride>3,true);
      return;
    }
    arms[0].rotation.x = -stride*.73;
    arms[1].rotation.x = stride*.73;
    legs[0].rotation.x = stride;
    legs[1].rotation.x = -stride;
  }

  function chase(t) {
    const {route, distance, pathZ, landing, drop} = motion;
    const duration = Math.max(distance/6.7,drop+2.6);
    let left = Math.min(t/duration,1)*distance;
    for (let i=1;i<route.length;i++) {
      const [x,z] = route[i-1], dx = route[i][0]-x, dz = route[i][1]-z;
      const length = Math.hypot(dx,dz);
      if (left <= length || i===route.length-1) {
        const p = left/(length||1), gx = x+dx*p, gz = z+dz*p;
        pose(true,gx,floor(gx,gz,.35)??.34,gz,Math.atan2(dx,dz),t<duration ? .72*Math.sin(t*15) : 0);
        break;
      }
      left -= length;
    }
    const down = THREE.MathUtils.smoothstep(t,0,drop);
    const run = THREE.MathUtils.clamp((t-duration+2.58)/2.38,0,1);
    const px = THREE.MathUtils.lerp(landing.x,15,run);
    const pz = THREE.MathUtils.lerp(landing.z,pathZ,down);
    const y = THREE.MathUtils.lerp(landing.y,floor(px,pz,.35)??.34,down);
    pose(false,px,y,pz,t>=duration ? Math.PI/2 : -Math.PI/2,run>0 && run<1 ? 4.05 : 0);
    const g = guard.root.position;
    const outside = pathZ>railZ;
    const span = Math.abs(g.x-px);
    const mid = (px+g.x)*.5;
    const zoom = Math.max(6.45,(span+3.8)/camera.aspect);
    camera.position.set(mid, Math.max(4.6,zoom*.61),pathZ+(outside?1:-1)*zoom*.91);
    camera.lookAt(mid,1.25,pathZ+(g.z-pathZ)*.43);
    if(t>=duration) say('“Bác đưa em lên văn phòng viết bản kiểm điểm.”');
    if(t>duration+1.07) document.body.classList.add('guard-cut');
    if(t>duration+1.35){
      motion.phase='office';
      motion.since=performance.now();
      say('Văn phòng · Tòa giáo viên');
    }
  }

  function escort(t) {
    // Cut to the ground-floor office and walk up to the desk together.
    const walk = Math.min(1,t/1.58);
    const z = -21.35+walk*2.24;
    const stride = walk<1 ? Math.sin(t*8)*.34 : 0;
    pose(false,-19.65,floor(-19.65,z,.5)??.5,z,0,walk<1 ? 1.42 : 0);
    pose(true,-18.36,floor(-18.36,z,.5)??.5,z,walk===1 ? -Math.PI/2 : 0,-stride);
    camera.position.set(-20.45,2.47,camera.aspect<.75 ? -14.45 : -15.98);
    camera.lookAt(-19.05,1.42,z);
    if(t>.4) document.body.classList.remove('guard-cut');
    if(t>=2.35 && !office.open) {
      say('');
      office.showModal();
    }
  }

  function clearScene() {
    if (office.open) office.close();
    report.reset();
    text.setCustomValidity('');
    say('');
    document.body.classList.remove('guard-scene','guard-cut');
    const p = motion.patrol;
    pose(true,p.x,p.y,p.z,Math.PI/2,0);
    // Return control on the open gallery, outside the office door.
    pose(false,-18.7,floor(-18.7,-23.55,.5)??.5,-23.55,0,0);
    motion = undefined;
    resetInput();
  }

  function interrupt() {
    if (motion.phase) clearScene();
    else finishClimb(false);
  }

  office.addEventListener('cancel',e=>e.preventDefault());
  text.oninput = () => text.setCustomValidity('');
  document.querySelector('#reportExample').onclick = () => {
    text.value = 'Em xin hứa sẽ ra vào trường bằng cổng chính và không trèo rào nữa.';
    text.setCustomValidity('');
    text.focus();
  };
  report.onsubmit = event => {
    event.preventDefault();
    if (!text.value.trim()) {
      text.setCustomValidity('Hãy viết lời hứa của em trước khi nộp.');
      text.reportValidity();
      return;
    }
    pendingReport = false;
    persist();
    clearScene();
    notice('Nhiệm vụ thất bại. Đã nộp bản kiểm điểm. Bạn có thể thử lại ở cổng.');
  };

  function init() {
    addTarget(proxy, () => isWatched() ? '[E] Trèo rào · ⚠ Bảo vệ đang nhìn!' : '[E] 🧗 Trèo rào', 3, beginClimb, {
      key: 'KeyE', icon: '🧗', clickable: false, preferAction: true, movingObject: proxy,
      available: () => enabled && ready && !motion && zoneIndex() !== -1,
      priority: () => 2
    });
  }

  function registerGuard(npc) {
    guard = npc;
  }

  function registerVendor(npc, kind) {
    const shop = shopInfo[kind];
    addTarget(npc.root, '[E] ' + shop.buy, 2.75, () => {
      if (!enabled || !climbed || bought[kind]) return;
      bought[kind] = true;
      persist();
      sound.effect('flower-pickup');
      notice(bought.xoi && bought.bread ? 'Đã nhận danh hiệu: ' + title + '!' : shop.receipt);
    }, {
      key: 'KeyE', icon: kind === 'bread' ? '🥖' : '🍚',
      available: () => enabled && climbed && !bought[kind],
      priority: () => 1
    });
  }

  function registerParkingHelmet(helmet) {
    parkingHelmet = helmet;
    addTarget(helmet, '[E] Nhặt mũ bảo hiểm', 1.75, () => {
      if (!helmet.visible) return;
      helmetFound = true;
      helmet.visible = false;
      persist();
      sound.effect('flower-pickup');
      notice('Đã tìm thấy mũ bảo hiểm bí mật trong nhà xe!');
    }, { key: 'KeyE', icon: '🪖', preferAction: true, priority: () => 2, available: () => helmet.visible });
  }

  function revealClue() {
    if (!enabled || clue) return;
    clue = true;
    persist();
    notice('Manh mối: tìm đoạn rào đầu tiên bên phải bảng tên trường. Để ý hướng nhìn của bác bảo vệ nhé!');
  }

  function appendProgress(content) {
    if (!enabled) return;
    const heading = document.createElement('h3');
    heading.textContent = '❓ Nhiệm vụ ẩn';
    const description = document.createElement('p');
    description.textContent = failed ? 'Lần trước thất bại vì bị bảo vệ phát hiện. Quay lại cổng để thử lại.'
      : !clue && !climbed ? 'Hỏi Bùi Quốc Hiệp 06 hoặc tìm điểm đánh dấu gần cổng.'
      : 'Tìm đoạn rào bên phải bảng tên trường rồi đợi bác bảo vệ quay đi.';
    const steps = document.createElement('ul');
    for (const [done, text] of [[climbed, 'Trèo ra Quốc lộ 37'], [bought.xoi, 'Mua 1 gói xôi'], [bought.bread, 'Mua 1 ổ bánh mì']]) {
      const item = document.createElement('li');
      item.textContent = (done ? '✓ ' : '○ ') + text;
      steps.append(item);
    }
    content.append(heading, description, steps);
    if (helmetFound) {
      const souvenir = document.createElement('p');
      souvenir.textContent = '✓ Đã tìm thấy mũ bảo hiểm bí mật trong nhà xe.';
      content.append(souvenir);
    }
    if (bought.xoi && bought.bread) {
      const badge = document.createElement('strong');
      badge.textContent = '🏅 ' + title;
      content.append(badge);
    }
  }

  function moveAvatarAlongClimb(elapsed) {
    const { player, from, entry, exit, highEntry, highExit, side } = motion;
    const interpolate = (a, b, low, high) => vector.lerpVectors(a, b, THREE.MathUtils.smoothstep(elapsed, low, high));
    if (elapsed < 420) interpolate(from, entry, 0, 420);
    else if (elapsed < 1130) interpolate(entry, highEntry, 420, 1130);
    else if (elapsed < 1540) interpolate(highEntry, highExit, 1130, 1540);
    else interpolate(highExit, exit, 1540, 2160);
    Object.assign(walker, { x: vector.x, y: vector.y, z: vector.z, velocityY: 0, onGround: false });
    player.position.copy(vector);
    camera.position.set(motion.cameraStart.x + (vector.x - from.x) * .45,
      motion.cameraStart.y + (vector.y - from.y) * .66, motion.cameraStart.z + (vector.z - from.z) * .21);
    camera.lookAt(vector.x, vector.y + 1.05, vector.z);
    player.rotation.y = side === 0 ? 0 : Math.PI;
    const stride = Math.sin(elapsed / 88) * .31;
    player.userData.arms[0].rotation.x = -1.18 + stride;
    player.userData.arms[1].rotation.x = -1.18 - stride;
    player.userData.legs[0].rotation.x = -stride;
    player.userData.legs[1].rotation.x = stride;
  }

  function update(dt, active, viewBlocked) {
    ready = active && !viewBlocked;
    if (!motion && enabled && pendingReport && ready && guard && getPlayer()) {
      motion = { player:getPlayer() };
      spotted(true);
    }
    if (motion?.phase) {
      if (!active || getPlayer()!==motion.player) { interrupt(); return; }
      motion.dt = dt;
      const seconds = (performance.now()-motion.since)/1000;
      if (motion.phase==='chase') chase(seconds);
      else if (!office.open) escort(seconds);
      return;
    }
    cone.visible = enabled && ready && Boolean(guard)
      && Math.hypot(walker.x - guard.root.position.x, walker.z - guard.root.position.z) < 32;
    if (cone.visible) {
      cone.position.copy(guard.root.position);
      cone.position.y += .052;
      cone.rotation.y = guard.root.rotation.y;
    }
    const side = walker.z > railZ ? 1 : 0;
    const showMarker = enabled && ready && Math.abs(walker.x - spotX) < (clue ? 18 : 6) && Math.abs(walker.z - railZ) < 7;
    if (showMarker && markerSide !== side) {
      const point = destination(side === 1 ? -3.85 : -5.58);
      if (point) {
        marker.position.copy(point);
        marker.position.y += .045;
        markerSide = side;
      }
    }
    marker.visible = showMarker && markerSide === side;
    if (!motion) return;
    if (!active || viewBlocked || getPlayer() !== motion.player) { finishClimb(false); return; }
    const elapsed = performance.now() - motion.start;
    if (isWatched()) { spotted(); return; }
    moveAvatarAlongClimb(elapsed);
    if (elapsed >= 2160) finishClimb(true);
  }

  return { init, update, profileChanged, revealClue, appendProgress, registerGuard, registerVendor, registerParkingHelmet,
    get trafficWarningActive() { return enabled && climbed; },
    get guardBusy() { return Boolean(motion?.phase); },
    get climbing() { return Boolean(motion); } };
}
