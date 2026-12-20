import * as THREE from 'three';

const species = [
  { name: 'Cá vàng', color: 0xffb526, min: 12, max: 25 },
  { name: 'Cá chép', color: 0xe98b48, min: 24, max: 49 },
  { name: 'Cá koi', color: 0xfff3d2, min: 32, max: 64 }
];
const biteMs = 1700;

// The origin is on the waterline. Local -Z points inwards from the chosen bank.
function makeTackle(scene) {
  const rig = new THREE.Group();
  rig.name = 'Câu cá';
  scene.add(rig);
  function mesh(parent, geometry, color) {
    const part = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
    parent.add(part);
    return part;
  }
  const ball = new THREE.SphereGeometry(1, 12, 8);
  const rod = mesh(rig, new THREE.CylinderGeometry(.012, .035, 1, 8), 0x953f21);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0xfff0c8 }));
  line.frustumCulled = false;
  rig.add(line);
  const bobber = mesh(rig, ball, 0xff4722);
  bobber.scale.set(.065, .11, .065);
  mesh(bobber, new THREE.CylinderGeometry(1.02, 1.02, .36, 12), 0xfff4ca);
  const stem = mesh(bobber, new THREE.CylinderGeometry(.16, .16, 1.25, 6), 0xffdf60);
  stem.position.y = 1.35;
  const ring = mesh(rig, new THREE.RingGeometry(.94, 1, 32).rotateX(-Math.PI / 2), 0xc3fff8);
  ring.material.transparent = true;
  ring.material.depthWrite = false;
  const fish = new THREE.Group();
  rig.add(fish);
  const body = mesh(fish, ball, 0xffac38);
  body.scale.set(.41, .18, .12);
  const tail = mesh(fish, new THREE.ConeGeometry(.19, .31, 4), 0xf35e2e);
  tail.rotation.z = -Math.PI / 2;
  tail.position.x = -.42;
  tail.scale.z = .26;
  for (const side of [-1, 1]) {
    const eye = mesh(fish, ball, 0x221e1a);
    eye.position.set(.27, .045, .086 * side);
    eye.scale.setScalar(.024);
    const fin = mesh(fish, ball, 0xf8642f);
    fin.position.set(-.036, -.04, .115 * side);
    fin.scale.set(.11, .05, .024);
    fin.rotation.z = .42;
  }
  const grip = new THREE.Vector3(.39, .74, -.05);
  const tip = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const points = line.geometry.attributes.position;
  function paint(time, phase, age, size, tension, progress) {
    const bite = phase === 'bite';
    const fight = phase === 'fight';
    const caught = phase === 'caught';
    const cast = Math.min(1, age / .46);
    const lift = caught ? THREE.MathUtils.smoothstep(age, 0, .52) : 0;
    const wave = (time * (bite ? 2.7 : .85)) % 1;
    bobber.visible = !caught && phase !== 'miss';
    line.visible = phase !== 'miss';
    const depth = phase === 'wait' ? .72 + 1.13 * cast : fight ? 2.15 - progress * .84 : caught ? 1.31 : 1.85;
    const height = bite ? -.17 + .075 * Math.sin(time * 26) : .065 + .023 * Math.sin(time * 4);
    bobber.position.set(.055 * Math.sin(time * 2), height + (phase === 'wait' ? .86 * (1 - cast * cast) : 0), -depth);
    if (fight) bobber.position.set(.45 * Math.sin(age * 3.4) * (1 - progress), .04 + .06 * Math.sin(age * 16), -depth);
    ring.visible = bite || fight || (phase === 'wait' && cast === 1);
    ring.position.set(bobber.position.x, .018, -depth);
    ring.scale.setScalar(.1 + wave * (bite ? .53 : .32));
    ring.material.opacity = (1 - wave) * (bite ? .96 : .65);
    fish.visible = caught || bite || fight;
    fish.position.set(caught ? 0 : bobber.position.x - .19, caught ? .08 + lift * .49 : -.08 + .045 * Math.sin(time * 14), -depth);
    fish.scale.setScalar(size);
    fish.rotation.z = (bite ? .14 : .48) + .09 * Math.sin(time * 9);
    fish.rotation.y = .18 * Math.sin(time * 13);
    tip.set(.31, 1.01 + lift * .42 + (bite ? .045 * Math.sin(time * 26) : 0), -1.55);
    if (fight) {
      tip.x += bobber.position.x * .46;
      tip.y += .24 - .51 * tension;
      fish.rotation.y += Math.sin(age * 8) * .68;
    }
    axis.subVectors(tip, grip);
    rod.scale.y = axis.length();
    rod.quaternion.setFromUnitVectors(up, axis.normalize());
    rod.position.lerpVectors(grip, tip, .5);
    const end = caught ? fish.position : bobber.position;
    points.setXYZ(0, tip.x, tip.y, tip.z);
    points.setXYZ(1, end.x + (caught ? size * .32 : 0), end.y + (caught ? size * .18 : .19), end.z);
    points.needsUpdate = true;
  }
  return { rig, body, paint };
}

export function createFishing({ scene, camera, walker, sound, dialog, content, openDialog, resetInput, complete, getProfile }) {
  let tackle, phase, phaseStart, biteAt, fish, cm, size;
  let statsKey, count, best;
  let pulling = false, tension, progress, lastFrame;
  const status = document.createElement('strong');
  status.setAttribute('role', 'status');
  const record = document.createElement('small');
  const action = document.createElement('button');
  action.type = 'button';
  let heldForFight = false;
  action.onclick = event => {
    // Releasing a long pull can arrive after the catch; leave the result on screen.
    if (!heldForFight || event.detail === 0) play();
    heldForFight = false;
  };
  const meter = document.createElement('div');
  meter.className = 'bite-time';
  const fight = document.createElement('div');
  fight.className = 'fish-fight';
  fight.innerHTML = '<span>Độ căng</span><div class="tension"><i></i></div><span>Thu dây</span><progress max="1" value="0" aria-label="Thu dây"></progress>';
  const needle = fight.querySelector('i');
  const reeled = fight.querySelector('progress');
  action.onpointerdown = event => {
    heldForFight = phase === 'fight';
    if (phase !== 'fight' || event.button !== 0) return;
    action.setPointerCapture(event.pointerId);
    pulling = true;
  };
  const relax = () => { pulling = false; };
  action.onpointerup = action.onpointercancel = action.onlostpointercapture = relax;
  window.addEventListener('blur', relax);
  window.addEventListener('keyup', event => {
    if (['KeyE','Space','Enter'].includes(event.code)) relax();
  });

  function register(pool, addTarget) {
    // Keep the positions even after the static campus meshes have been merged.
    const center = new THREE.Box3().setFromObject(pool).getCenter(new THREE.Vector3());
    const vertices = pool.geometry.attributes.position;
    const bank = [];
    for (let i = 0; i < vertices.count; i++) {
      const point = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(pool.matrixWorld);
      if (point.distanceTo(center) < 3 || bank.some(p => point.distanceToSquared(p) < 1)) continue;
      bank.push(point);
    }
    function start() {
      if (dialog.open || !walker.onGround) return;
      const near = p => Math.hypot(walker.x - p.x, walker.z - p.z);
      const edge = bank.reduce((a, b) => near(a) < near(b) ? a : b);
      tackle ??= makeTackle(scene);
      tackle.rig.position.copy(edge);
      tackle.rig.rotation.y = Math.atan2(edge.x - center.x, edge.z - center.z);
      tackle.rig.visible = true;
      const profile = getProfile();
      statsKey = 'nk-fishing:' + [profile.name.toLowerCase(), profile.className, profile.year].join('|');
      count = best = 0;
      try {
        const saved = JSON.parse(localStorage.getItem(statsKey));
        count = Number(saved?.count) || 0;
        best = Number(saved?.best) || 0;
      } catch {}
      resetInput();
      dialog.dataset.fishing = '';
      openDialog('Câu cá ở hồ trường');
      content.append(status, record, action, fight, meter);
      cast();
      action.focus({ preventScroll: true });
    }
    for (const point of bank) {
      addTarget(pool, '[E] Câu cá', 3.25, start, { key: 'KeyE', point, icon: '🎣',
        available: () => walker.onGround && Math.abs(walker.y - point.y) < 1.35 });
    }
  }
  function display(state, text, label) {
    relax();
    phase = state;
    phaseStart = performance.now();
    dialog.dataset.fishing = state;
    status.textContent = text;
    record.textContent = count ? count + ' con · Kỷ lục ' + best + ' cm' : 'Cá câu được sẽ được thả về hồ';
    action.textContent = label;
  }
  function cast() {
    heldForFight = false;
    const roll = Math.random();
    fish = species[roll < .50 ? 0 : roll < .85 ? 1 : 2];
    cm = Math.round(THREE.MathUtils.lerp(fish.min, fish.max, Math.random()));
    tackle.body.material.color.setHex(fish.color);
    size = .4 + cm / 125;
    display('wait', 'Chờ phao chìm rồi giật cần…', 'Giật cần');
    biteAt = phaseStart + 2400 + Math.random() * 4200;
    sound.effect('float-splash');
  }
  function miss(early, reason) {
    display('miss', reason || (early ? 'Giật sớm rồi! Cá chưa cắn câu.' : 'Cá tuột mất rồi!'), 'Thả lại');
    sound.effect('float-splash');
  }
  function play() {
    if (!phase || !dialog.open) return;
    const now = performance.now();
    if (phase === 'wait') return miss(true);
    if (phase === 'fight') return;
    if (phase !== 'bite') return cast();
    if (now - phaseStart > biteMs) return miss(false);
    display('fight', 'Cá đang giằng! Giữ kim trong vùng xanh.', 'Giữ để kéo');
    record.textContent = 'Giữ để thu dây, nhả khi dây quá căng.';
    tension = .48;
    progress = 0;
    lastFrame = now;
    sound.effect('float-splash');
  }
  function struggle(now) {
    const dt = THREE.MathUtils.clamp((now - lastFrame) / 1000, 0, .1);
    lastFrame = now;
    const age = (now - phaseStart) / 1000;
    const surge = Math.sin(age * 3.8) + .6 * Math.sin(age * 6.7);
    const strength = .085 + cm / 700;
    tension += dt * ((pulling ? .40 : -.32) + surge * strength);
    if (tension >= 1) return miss(false, 'Dây đứt! Lần sau nhả tay sớm hơn nhé.');
    if (tension <= 0) return miss(false, 'Dây chùng quá, cá tuột mất rồi!');
    const safe = tension >= .23 && tension <= .78;
    progress = Math.max(0, progress + dt * (safe ? (pulling ? .47 : .04) / (.87 + size * .45) : -.1));
    needle.style.left = tension * 100 + '%';
    reeled.value = progress;
    const hint = safe ? (pulling ? 'Đang kéo…' : 'Giữ để kéo') : tension > .78 ? 'Nhả ngay!' : 'Kéo ngay!';
    if (action.textContent !== hint) action.textContent = hint;
    if (progress < 1) return;
    count++;
    best = Math.max(cm, best);
    try { localStorage.setItem(statsKey, JSON.stringify({ count, best })); } catch {}
    display('caught', fish.name + ' · ' + cm + ' cm', 'Thả cá & câu tiếp');
    sound.effect('flower-gift');
    complete('fishing');
  }
  const look = new THREE.Vector3();
  function update(now) {
    if (phase === 'wait' && now >= biteAt) {
      display('bite', 'Cá cắn câu! Giật ngay!', 'Giật ngay!');
      sound.effect('fish-bite');
    }
    if (phase === 'bite') {
      const left = 1 - Math.max(0, now - phaseStart) / biteMs;
      if (left <= 0) miss(false);
      else meter.style.transform = 'scaleX(' + left + ')';
    }
    if (phase === 'fight') struggle(now);
    const { rig } = tackle;
    camera.position.set(0, 1.74, .45).applyQuaternion(rig.quaternion).add(rig.position);
    camera.lookAt(look.set(0, -.33, -1.85).applyQuaternion(rig.quaternion).add(rig.position));
    tackle.paint(now / 1000, phase, Math.max(0, now - phaseStart) / 1000, size, tension, progress);
  }
  function handleKey(event) {
    if (event.code === 'KeyE' || (['Space','Enter'].includes(event.code) && !event.target.closest?.('.campus-close'))) {
      event.preventDefault();
      if (phase === 'fight') pulling = true;
      else if (!event.repeat) play();
    }
    return true;
  }
  dialog.addEventListener('close', () => {
    if (!phase) return;
    phase = null;
    tackle.rig.visible = false;
    delete dialog.dataset.fishing;
    resetInput();
  });
  return { register, update, handleKey, get active() { return Boolean(phase && dialog.open); } };
}
