import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { OBB } from 'three/addons/math/OBB.js';

export const classroomConfig = Object.freeze({
  doorOpenRadius: 2.5,
  doorCloseRadius: 3.5,
  doorAngle: Math.PI / 2,
  doorSeconds: .4,
  seatRadius: 1.5,
  seatSeconds: .6,
  boardRadius: 2.5
});

const CELL = 6;
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = '#fff5dc';
const PRACTICE_BOARD = 'practice-c1';
const BOARD_PREVIEW_MS = 220;
const BOARD_KEEPALIVE_MS = 40_000;
const CHALK_REQUEST_TIMEOUT_MS = 5000;
const BOARD_PROMPT_PRIORITY_RADIUS = 1.35;
const chairHitGeometry = new THREE.BoxGeometry(.44, .6, .44);
const chairHitMaterial = new THREE.MeshBasicMaterial();
const smooth = t => t * t * (3 - 2 * t);
const originalName = object => object.userData.name || object.userData.detailedCampusName || object.name;
const boardId = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const cellKey = (x, z) => x * 4096 + z;
const angleBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function setDeskPose(avatar, amount) {
  avatar.userData.legs.forEach((leg, index) => {
    leg.rotation.x = -1.45 * amount;
    avatar.userData.knees[index].rotation.x = 1.42 * amount;
  });
  avatar.userData.arms.forEach(arm => { arm.rotation.x = -.32 * amount; });
}

export function createClassroomSystems({ walker, getPlayer, getRoom, post, floor, collides, notice, resetInput,
  positionCamera, playerBox, openDialog, stand, sound, onBoardSaved }) {
  const doorGrid = new Map();
  const targetGrid = new Map();
  const movingDoors = new Set();
  const nearbyTargets = [];
  const boards = new Map();
  const scratch = new THREE.Vector3();
  const hitBox = new THREE.Box3();
  const rotation = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const cameraDoorHit = new THREE.Vector3();
  let doorTestBox;
  let seating;
  let pending;
  let pose = 0;
  let activeEditor;

  function index(grid, point, item) {
    const key = cellKey(Math.floor(point.x / CELL), Math.floor(point.z / CELL));
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(item);
  }

  function nearby(grid, x, z, visit) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const bucket = grid.get(cellKey(ix, iz));
        if (bucket) for (const item of bucket) if (visit(item)) return true;
      }
    }
    return false;
  }

  function addDoor(leaf, gallery) {
    const world = leaf.matrixWorld.clone();
    const local = new THREE.Box3().setFromObject(leaf, true);
    if (local.isEmpty()) return;
    // Transform the source geometry into hinge space, preserving the real thin leaf.
    const inverse = world.clone().invert();
    const meshBox = new THREE.Box3();
    const transform = new THREE.Matrix4();
    local.makeEmpty();
    leaf.traverse(mesh => {
      mesh.userData.classroomMovingDoor = true;
      if (!mesh.isMesh) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      transform.multiplyMatrices(inverse, mesh.matrixWorld);
      local.union(meshBox.copy(mesh.geometry.boundingBox).applyMatrix4(transform));
    });
    const closed = leaf.quaternion.clone();
    if (gallery && leaf.parent === gallery.parent) closed.copy(gallery.quaternion);
    const hinge = leaf.getWorldPosition(new THREE.Vector3());
    const size = local.getSize(new THREE.Vector3()).multiplyScalar(.5);
    const scale = leaf.getWorldScale(new THREE.Vector3());
    const door = { leaf, hinge, closed, center: local.getCenter(new THREE.Vector3()),
      collider: new OBB(new THREE.Vector3(), size.multiply(scale)), normal: new THREE.Vector3(),
      angle: 0, goal: 0, from: 0, age: 0 };
    setDoorAngle(door, 0);
    door.normal.set(0, 0, 1).transformDirection(leaf.matrixWorld);
    index(doorGrid, hinge, door);
  }

  function setDoorAngle(door, angle) {
    door.leaf.quaternion.copy(door.closed).multiply(turn.setFromAxisAngle(UP, angle));
    door.leaf.updateMatrixWorld(true);
    door.collider.center.copy(door.center).applyMatrix4(door.leaf.matrixWorld);
    door.collider.rotation.setFromMatrix4(rotation.extractRotation(door.leaf.matrixWorld));
  }

  function doorNear(door, x, y, z, limit) {
    return Math.abs(door.hinge.y - y) < 1.5 && Math.hypot(door.hinge.x - x, door.hinge.z - z) <= limit;
  }

  function openNearbyDoor(door) {
      if (door.goal === 0 && doorNear(door, walker.x, walker.y, walker.z, classroomConfig.doorOpenRadius)) {
        const side = scratch.set(walker.x, walker.y, walker.z).sub(door.hinge).dot(door.normal);
        // A positive local Y turn sweeps a +X leaf toward local -Z.
        door.goal = Math.sign(side || 1) * classroomConfig.doorAngle;
        door.from = door.angle;
        door.age = 0;
        movingDoors.add(door);
        sound.effect('door');
      }
      return false;
  }

  function updateDoors(dt, active) {
    if (active) nearby(doorGrid, walker.x, walker.z, openNearbyDoor);
    if (!movingDoors.size) return;
    playerBox(hitBox, walker.x, walker.y, walker.z);
    for (const door of movingDoors) {
      if (door.goal !== 0 && (!active || !doorNear(door, walker.x, walker.y, walker.z, classroomConfig.doorCloseRadius))) {
        door.goal = 0;
        door.from = door.angle;
        door.age = 0;
      }
      if (door.angle === door.goal) {
        if (door.goal === 0) movingDoors.delete(door);
        continue;
      }
      const age = Math.min(door.age + dt, classroomConfig.doorSeconds);
      const angle = age === classroomConfig.doorSeconds ? door.goal
        : THREE.MathUtils.lerp(door.from, door.goal, smooth(age / classroomConfig.doorSeconds));
      // Sample the swept leaf; a door pauses while its next motion would hit the player.
      const increments = Math.max(1, Math.ceil(Math.abs(angle - door.angle) / .14));
      let blocked = false;
      for (let step = 1; step <= increments; step++) {
        setDoorAngle(door, THREE.MathUtils.lerp(door.angle, angle, step / increments));
        if (door.collider.intersectsBox3(hitBox)) { blocked = true; break; }
      }
      if (blocked) setDoorAngle(door, door.angle);
      else { door.age = age; door.angle = angle; }
    }
  }

  function collidesDoor(box) {
    doorTestBox = box;
    return nearby(doorGrid, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, doorTouchesPlayer);
  }

  function doorTouchesPlayer(door) {
    return Math.abs(door.hinge.y - doorTestBox.min.y) < 3 && door.collider.intersectsBox3(doorTestBox);
  }

  function traceCameraDoors(ray, extent, nearest) {
    // The hinge bin can sit just beyond the swept camera area when a leaf is open.
    const minX = Math.floor((extent.min.x - 2) / CELL), maxX = Math.floor((extent.max.x + 2) / CELL);
    const minZ = Math.floor((extent.min.z - 2) / CELL), maxZ = Math.floor((extent.max.z + 2) / CELL);
    for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) {
      const bucket = doorGrid.get(cellKey(x, z));
      if (!bucket) continue;
      for (const { collider } of bucket) {
        if (collider.center.y < extent.min.y - 2 || collider.center.y > extent.max.y + 2) continue;
        if (collider.containsPoint(ray.origin)) return 0;
        if (collider.intersectRay(ray, cameraDoorHit)) nearest = Math.min(nearest, cameraDoorHit.distanceTo(ray.origin));
      }
    }
    return nearest;
  }

  function addSeat(chair, desk, name) {
    const point = chair.localToWorld(new THREE.Vector3(0, .43, 0));
    const direction = desk.getWorldPosition(new THREE.Vector3()).sub(point).setY(0).normalize();
    if (direction.lengthSq() < .5) return;
    const seat = { point, direction, side: new THREE.Vector3(direction.z, 0, -direction.x),
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), yaw: Math.atan2(-direction.x, -direction.z) };
    // Keep a tiny raycast-only target even when static batching merges the chairs.
    const hitTarget = new THREE.Mesh(chairHitGeometry, chairHitMaterial);
    hitTarget.position.copy(point);
    hitTarget.updateMatrixWorld();
    index(targetGrid, point, { object: hitTarget, point, label: '[E] Ngồi vào bàn', key: 'KeyE', icon: '🪑',
      range: classroomConfig.seatRadius, available: () => !seating && !pending && walker.onGround,
      priority: () => 1, activate: () => { void beginSeat(seat); } });
  }

  function openSpace(point, referenceY) {
    const y = floor(point.x, point.z, referenceY, .14);
    if (y === null || Math.abs(y - referenceY) > .33 || collides(point.x, point.z, y)) return false;
    const room = getRoom();
    for (const remote of room.players.values()) {
      if (Math.abs(remote.target.y - y) < .8 && Math.hypot(remote.target.x - point.x, remote.target.z - point.z) < .5) return false;
    }
    point.y = y;
    return true;
  }

  function safeBySeat(seat, from) {
    const options = [seat.point.clone().addScaledVector(seat.direction, -.58),
      seat.point.clone().addScaledVector(seat.side, -.61), seat.point.clone().addScaledVector(seat.side, .61)];
    options.sort((a, b) => a.distanceToSquared(from) - b.distanceToSquared(from));
    return options.find(point => openSpace(point, seat.point.y - .43));
  }

  async function beginSeat(seat) {
    if (seating || pending || !walker.onGround) return;
    const player = getPlayer();
    const origin = new THREE.Vector3(walker.x, walker.y, walker.z);
    const approach = safeBySeat(seat, origin);
    if (!player || !approach) { notice('Không có lối trống để vào ghế này.'); return; }
    for (const fraction of [.25, .5, .75]) {
      const test = new THREE.Vector3().lerpVectors(origin, approach, fraction);
      if (collides(test.x, test.z, test.y)) { notice('Hãy đi vòng qua bàn để đến ghế.'); return; }
    }
    const id = getRoom().id;
    const token = { seat, id };
    pending = token;
    resetInput();
    try {
      if (id) await post('/api/classroom/seat', { id, seat: seat.id, action: 'claim' }, AbortSignal.timeout(3000));
      if (pending !== token || player !== getPlayer() || (id && getRoom().id !== id)) {
        release(token);
        return;
      }
      const end = seat.point.clone().setY(seat.point.y - .81);
      seating = { ...token, origin, approach, end, fromYaw: walker.yaw, phase: 'sit', elapsed: 0 };
      stand.textContent = 'Đứng dậy [E / Space]';
      stand.hidden = false;
    } catch (error) {
      if (error.name === 'TimeoutError') release(token);
      if (pending === token) notice(error.name === 'TimeoutError' ? 'Chưa giữ được ghế. Hãy thử lại.' : error.message);
    }
    finally { if (pending === token) pending = undefined; }
  }

  function release(state) {
    if (state?.id) post('/api/classroom/seat', { id: state.id, seat: state.seat.id, action: 'release' }).catch(() => {});
  }

  function standUp() {
    if (!seating || seating.phase !== 'seated') return;
    const exit = safeBySeat(seating.seat, seating.approach) || seating.origin.clone();
    if (!openSpace(exit, seating.seat.point.y - .43)) { notice('Lối ra đang bị chắn.'); return; }
    seating.exit = exit;
    seating.phase = 'stand';
    seating.elapsed = 0;
    resetInput();
  }

  function updateSeat(dt) {
    if (!seating || seating.phase === 'seated') return;
    const player = getPlayer();
    if (!player) { reset(); return; }
    seating.elapsed = Math.min(seating.elapsed + dt, classroomConfig.seatSeconds);
    const t = seating.elapsed / classroomConfig.seatSeconds;
    const sitting = seating.phase === 'sit';
    if (sitting && t < .4) scratch.lerpVectors(seating.origin, seating.approach, smooth(t / .4));
    else if (sitting) scratch.lerpVectors(seating.approach, seating.end, smooth((t - .4) / .6));
    else scratch.lerpVectors(seating.end, seating.exit, smooth(t));
    pose = sitting ? smooth(Math.max(0, (t - .4) / .6)) : 1 - smooth(t);
    walker.x = scratch.x; walker.y = scratch.y; walker.z = scratch.z;
    walker.yaw = seating.fromYaw + angleBetween(seating.fromYaw, seating.seat.yaw) * (sitting ? smooth(t) : 1);
    player.position.copy(scratch);
    player.rotation.y = walker.yaw + Math.PI;
    setDeskPose(player, pose);
    positionCamera();
    if (t === 1) {
      if (sitting) seating.phase = 'seated';
      else reset();
    }
  }

  function reset() {
    if (seating) {
      release(seating);
      stand.textContent = 'Đứng dậy';
      stand.hidden = true;
    }
    seating = undefined;
    pending = undefined;
    pose = 0;
  }

  function registerBoard(id, fields) {
    const shared = { id, text: '', color: WHITE, revision: -1 };
    const board = { ...fields, id, shared, text: shared.text, color: shared.color };
    boards.set(id, board);
    return board;
  }

  function addBoard(object, desks, name) {
    const face = object.children.find(child => /chalkboard enamel/i.test(child.material?.name ?? ''));
    if (!face || !desks.length) return;
    face.userData.classroomSurface = true;
    face.geometry.computeBoundingBox();
    const box = face.geometry.boundingBox;
    const center = box.getCenter(new THREE.Vector3());
    const point = face.localToWorld(center.clone());
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(face.matrixWorld);
    if (scratch.copy(desks[0].getWorldPosition(new THREE.Vector3())).sub(point).dot(normal) < 0) normal.negate();
    const front = scratch.set(0, 0, 1).transformDirection(face.matrixWorld).dot(normal) > 0 ? 1 : -1;
    const board = registerBoard(boardId(name), { face, box, center, front, title: 'Viết bảng đen · ' + name.split(' • ').at(-1) });
    point.y -= 1;
    index(targetGrid, point, { object, point, label: '[E] Viết bảng đen', key: 'KeyE', icon: '✍️',
      range: classroomConfig.boardRadius,
      priority: () => Math.hypot(point.x - walker.x, point.z - walker.z) < BOARD_PROMPT_PRIORITY_RADIUS ? 2 : 1,
      available() {
        const dx = point.x - walker.x, dz = point.z - walker.z;
        const length = Math.hypot(dx, dz);
        return Math.abs(walker.y - point.y) < 1.15 && dx * normal.x + dz * normal.z < -.06
          && (-Math.sin(walker.yaw) * dx - Math.cos(walker.yaw) * dz) > length * .43;
      },
      activate: () => editBoard(board) });
  }

  function paintBoard(board) {
    if (!board.canvas) {
      board.canvas = document.createElement('canvas');
      board.canvas.width = 768;
      board.canvas.height = 256;
      board.texture = new THREE.CanvasTexture(board.canvas);
      board.texture.colorSpace = THREE.SRGBColorSpace;
      const { box, center, front } = board;
      const layer = new THREE.Mesh(new THREE.PlaneGeometry(box.max.x - box.min.x, box.max.y - box.min.y),
        new THREE.MeshBasicMaterial({ map: board.texture, transparent: true, depthWrite: false }));
      layer.position.set(center.x, center.y, front > 0 ? box.max.z + .004 : box.min.z - .004);
      if (front < 0) layer.rotation.y = Math.PI;
      board.face.add(layer);
    }
    const ctx = board.canvas.getContext('2d');
    ctx.clearRect(0, 0, 768, 256);
    ctx.font = 'italic 38px "Segoe Print", "Comic Sans MS", cursive';
    ctx.fillStyle = board.color;
    ctx.globalAlpha = .84;
    let y = 51;
    for (const paragraph of board.text.split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(next).width > 700) {
          if (y <= 239) ctx.fillText(line, 32, y, 700);
          y += 44;
          line = word;
        } else line = next;
      }
      if (y <= 239) ctx.fillText(line, 32, y, 700);
      y += 44;
      if (y > 239) break;
    }
    // Subtle repeatable grain keeps the lettering from looking like flat signage.
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#0004';
    for (let i = 0; i < 520; i++) ctx.fillRect((i * 151) % 768, (i * 73) % 256, 1, 2);
    ctx.globalCompositeOperation = 'source-over';
    board.texture.needsUpdate = true;
  }

  function renderBoard(board, { text, color }) {
    if (board.text === text && board.color === color) return;
    Object.assign(board, { text, color });
    if (board.draw) board.draw(board);
    else if (text || board.canvas) paintBoard(board);
  }

  function syncBoard(state) {
    const board = boards.get(state?.id);
    if (!board || state.revision < board.shared.revision) return;
    board.shared = state;
    // A delayed preview acknowledgment must not replace newer local keystrokes.
    if (activeEditor?.board === board) {
      if (activeEditor.writing) return;
      activeEditor.follow(state);
    }
    renderBoard(board, state);
  }

  function restoreBoards(snapshot) {
    activeEditor?.dialog.close();
    activeEditor = undefined;
    const states = new Map(snapshot.map(state => [state.id, state]));
    for (const board of boards.values()) {
      board.shared = states.get(board.id) ?? { id: board.id, text: '', color: WHITE, revision: -1 };
      renderBoard(board, board.shared);
    }
  }

  function editBoard(board) {
    const { dialog, content } = openDialog(board.title);
    const id = getRoom().id;
    const sameRoom = () => getRoom().id === id;
    const request = (action, fields = {}) => post('/api/classroom/board', { id, boardId: board.id, action, ...fields }, AbortSignal.timeout(CHALK_REQUEST_TIMEOUT_MS));
    resetInput();
    const editor = document.createElement('textarea');
    editor.setAttribute('aria-label', 'Nội dung trên bảng');
    editor.placeholder = 'Nhập nội dung viết phấn…';
    editor.maxLength = 260;
    editor.rows = 4;
    editor.value = board.text;
    const color = document.createElement('select');
    color.setAttribute('aria-label', 'Màu phấn');
    color.append(new Option('Trắng kem', WHITE), new Option('Xanh nhạt', '#c6e8f9'), new Option('Hồng nhạt', '#ffd4db'));
    color.value = board.color;
    const session = { board, dialog, writing: !id, follow(state) { editor.value = state.text; color.value = state.color; } };
    activeEditor = session;
    const clear = document.createElement('button');
    clear.textContent = 'Xóa bảng';
    const done = document.createElement('button');
    done.textContent = 'Xong';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const sharedHint = 'Người chơi cùng phòng thấy nội dung bạn đang viết.';
    const setDisabled = disabled => { editor.disabled = color.disabled = clear.disabled = done.disabled = disabled; };
    const draft = () => ({ text: editor.value, color: color.value });
    let token;
    let timer;
    let keepalive;
    let preview;
    let save;
    let closed = false;
    let saved = false;

    function schedulePreview() {
      if (!token || timer || closed || save || !sameRoom()) return;
      timer = setTimeout(sendPreview, BOARD_PREVIEW_MS);
    }

    function sendPreview() {
      timer = undefined;
      if (!token || preview || closed || save || !sameRoom()) return;
      const sent = draft();
      preview = request('preview', { token, ...sent }).then(result => {
        if (sameRoom()) syncBoard(result.board);
        if (!closed) status.textContent = sharedHint;
      }).catch(error => {
        if (!closed) status.textContent = error.message;
      }).finally(() => {
        preview = undefined;
        if (sent.text !== editor.value || sent.color !== color.value) schedulePreview();
      });
    }

    const update = () => { renderBoard(board, draft()); schedulePreview(); };
    editor.oninput = event => { if (!event.isComposing) update(); };
    editor.oncompositionend = update;
    color.onchange = update;
    clear.onclick = () => { editor.value = ''; update(); };

    const opening = id ? (async () => {
      setDisabled(true);
      status.textContent = 'Đang kết nối bảng…';
      try {
        if (board.id === PRACTICE_BOARD) await post('/api/move', { id, position: walker }, AbortSignal.timeout(CHALK_REQUEST_TIMEOUT_MS));
        const result = await request('edit');
        token = result.token;
        if (!sameRoom()) return;
        syncBoard(result.board);
        if (closed) return;
        session.writing = true;
        setDisabled(false);
        status.textContent = sharedHint;
        editor.focus();
        keepalive = setInterval(schedulePreview, BOARD_KEEPALIVE_MS);
      } catch (error) {
        if (!closed) status.textContent = error.message;
      }
    })() : Promise.resolve();

    done.onclick = () => {
      if (save) return;
      clearTimeout(timer);
      timer = undefined;
      const fields = draft();
      setDisabled(true);
      save = (async () => {
        await preview;
        if (!sameRoom()) throw new Error('Phòng chơi đã ngắt. Hãy mở lại bảng.');
        if (id) {
          const result = await request('save', { token, ...fields });
          if (sameRoom()) syncBoard(result.board);
        } else board.shared = { ...board.shared, ...fields };
        saved = true;
        sound.effect('chalk');
        onBoardSaved();
        if (!closed) dialog.close();
      })().catch(error => { if (!closed) status.textContent = error.message; }).finally(() => {
        save = undefined;
        if (!closed) setDisabled(false);
      });
    };

    dialog.addEventListener('close', async () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(keepalive);
      if (activeEditor === session) activeEditor = undefined;
      await opening;
      await save;
      await preview;
      if (!saved && token) {
        try {
          const result = await request('cancel', { token });
          if (sameRoom()) syncBoard(result.board);
        } catch { /* A closed or disconnected room releases the edit on the server. */ }
      }
      if (sameRoom() && activeEditor?.board !== board) renderBoard(board, board.shared);
    }, { once: true });
    const controls = document.createElement('div');
    controls.className = 'classroom-board-controls';
    controls.append(color, clear, done);
    content.append(editor, controls, status);
    if (!id) {
      status.textContent = 'Chưa kết nối phòng. Chữ viết chỉ hiện trên máy của bạn.';
      editor.focus();
    }
  }

  function prepare(campus) {
    campus.updateMatrixWorld(true);
    // The former C2 connector left a second railing against the wall of 11B8.
    // The outside guard is a separate strip at local Z = 2.13. Keep it intact.
    const connector = named(campus, 'C2 connector • Edge protection and structure');
    const rail = connector && meshWithMaterial(connector, /railing/i);
    if (rail && named(campus, 'C2 • U block east • P201 • Door')) {
      cutOpening(rail, [[0, 25.65, false], [0, 29.8, true], [2, .03, false], [2, .16, true]]);
    }
    const rooms = new Map();
    const galleries = new Map();
    campus.traverseVisible(object => {
      const name = originalName(object);
      if (name.endsWith(' • Gallery terracotta')) galleries.set(name.split(' • ').slice(0, -1).join(' • '), object);
      const match = name.match(/^(.+) • P(\d{3}) • (Door|Blackboard|(?:Chair|Desk) \d+\.\d+)$/u);
      if (!match) return;
      const key = `${match[1]} • P${match[2]}`;
      if (!rooms.has(key)) rooms.set(key, { wing: match[1], objects: new Map() });
      rooms.get(key).objects.set(match[3], object);
    });
    for (const [name, { wing, objects }] of rooms) {
      if (objects.has('Door')) addDoor(objects.get('Door'), galleries.get(wing));
      const desks = [];
      for (const [kind, object] of objects) {
        if (!kind.startsWith('Desk ')) continue;
        desks.push(object);
        const chair = objects.get(`Chair ${kind.slice(5)}`);
        if (chair) addSeat(chair, object, `${name}-${kind}`);
      }
      if (objects.has('Blackboard')) addBoard(objects.get('Blackboard'), desks, name);
    }
  }

  return {
    prepare, collidesDoor, traceCameraDoors, standUp, reset, syncBoard, restoreBoards, editBoard,
    registerPracticeBoard: draw => registerBoard(PRACTICE_BOARD, { draw, title: 'Bảng xanh lớp C1' }),
    targetsNear() { nearbyTargets.length = 0; nearby(targetGrid, walker.x, walker.z, target => { nearbyTargets.push(target); }); return nearbyTargets; },
    update(dt, active) { updateDoors(dt, active); if (active) updateSeat(dt); },
    get blocked() { return Boolean(seating || pending); },
    get pose() { return pose; }
  };
}

function named(campus, name) {
  return campus.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
}

function clipAt(polygon, axis, limit, keepLow) {
  const result = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const insideA = keepLow ? a[axis] <= limit : a[axis] >= limit;
    const insideB = keepLow ? b[axis] <= limit : b[axis] >= limit;
    if (insideA) result.push(a);
    if (insideA !== insideB) {
      const fraction = (limit - a[axis]) / (b[axis] - a[axis]);
      result.push(a.map((value, k) => value + (b[k] - value) * fraction));
    }
  }
  return result;
}

function cutOpening(rail, planes) {
  const original = rail.geometry;
  const attributes = Object.entries(original.attributes);
  const ordered = [
    ['position', original.attributes.position],
    ...attributes.filter(([name]) => name !== 'position')
  ];
  const values = ordered.map(() => []);
  const count = original.index?.count ?? ordered[0][1].count;
  const read = index => ordered.flatMap(([, attribute]) =>
    Array.from({ length: attribute.itemSize }, (_, k) => attribute.getComponent(index, k))
  );
  function append(polygon) {
    for (let i = 1; i + 1 < polygon.length; i++) {
      for (const vertex of [polygon[0], polygon[i], polygon[i + 1]]) {
        let offset = 0;
        for (const [k, [, attribute]] of ordered.entries()) {
          values[k].push(...vertex.slice(offset, offset + attribute.itemSize));
          offset += attribute.itemSize;
        }
      }
    }
  }
  for (let i = 0; i + 2 < count; i += 3) {
    let remaining = [i, i + 1, i + 2].map(index => read(original.index ? original.index.getX(index) : index));
    for (const [axis, limit, low] of planes) {
      if (!remaining.length) break;
      append(clipAt(remaining, axis, limit, !low));
      remaining = clipAt(remaining, axis, limit, low);
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [i, [name, attribute]] of ordered.entries()) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values[i], attribute.itemSize));
  }
  rail.geometry = geometry;
}

function meshWithMaterial(group, pattern) {
  let mesh;
  group.traverse(object => {
    if (!mesh && object.isMesh && pattern.test(object.material?.name ?? '')) mesh = object;
  });
  return mesh;
}

function moveAcrossFacade(object, reference, offset) {
  const start = reference.localToWorld(new THREE.Vector3());
  const end = reference.localToWorld(new THREE.Vector3(offset, 0, 0));
  object.position.add(object.parent.worldToLocal(end).sub(object.parent.worldToLocal(start)));
  object.userData.classroomPlanEdited = true;
}

function shiftPlanMesh(mesh, strips) {
  const original = mesh.geometry;
  const attributes = [
    ['position', original.attributes.position],
    ...Object.entries(original.attributes).filter(([name]) => name !== 'position')
  ];
  const values = attributes.map(() => []);
  const count = original.index?.count ?? original.attributes.position.count;
  function read(index) {
    return attributes.flatMap(([, attribute]) =>
      Array.from({ length: attribute.itemSize }, (_, k) => attribute.getComponent(index, k))
    );
  }
  function write(polygon, shift) {
    for (let i = 1; i + 1 < polygon.length; i++) {
      for (const point of [polygon[0], polygon[i], polygon[i + 1]]) {
        values[0].push(point[0] + shift, point[1], point[2]);
        let offset = 3;
        for (let k = 1; k < attributes.length; k++) {
          const size = attributes[k][1].itemSize;
          values[k].push(...point.slice(offset, offset + size));
          offset += size;
        }
      }
    }
  }
  for (let i = 0; i + 2 < count; i += 3) {
    const triangle = [i, i + 1, i + 2].map(index => read(original.index ? original.index.getX(index) : index));
    for (const [min, max, shift] of strips) {
      let polygon = triangle;
      if (min !== -Infinity) polygon = clipAt(polygon, 0, min, false);
      if (max !== Infinity) polygon = clipAt(polygon, 0, max, true);
      write(polygon, shift);
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [i, [name, attribute]] of attributes.entries()) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values[i], attribute.itemSize));
  }
  mesh.geometry = geometry;
}

function shiftPlanObject(object, strips) {
  if (!object) return;
  object.traverse(mesh => {
    if (mesh.isMesh) shiftPlanMesh(mesh, strips);
  });
  object.userData.classroomPlanGeometryEdited = true;
}

const centralWings = [
  ['C1 • Assembly court classrooms', 4],
  ['East • Teaching wing', 4],
  ['East rear • Three-storey wing', 2],
  ['North • Three-storey wing', 2],
  ['West • Teaching wing', 4],
  ['West rear • Three-storey wing', 2]
];
const layoutParts = ['Exterior details', 'Gallery terracotta', 'Masonry and floors', 'Window glazing'];

function shiftClassrooms(campus, wing, reference, offsetForRoom) {
  const beforeRoom = THREE.PropertyBinding.sanitizeNodeName(wing) + '_•_P';
  function visit(object) {
    const at = object.name.indexOf(beforeRoom);
    const room = at >= 0 ? object.name.slice(at + beforeRoom.length).match(/^\d(\d\d)(?:_|$)/) : null;
    if (room) {
      const offset = offsetForRoom(Number(room[1]));
      if (offset) moveAcrossFacade(object, reference, offset);
      return;
    }
    for (const child of object.children) visit(child);
  }
  visit(campus);
}

function centerC2Stairs(campus) {
  const wing = 'C2 • U block west';
  const stairs = named(campus, 'Stairs • C2 • Open pitch access and stairs');
  const gallery = named(campus, wing + ' • Gallery terracotta');
  const concrete = stairs && meshWithMaterial(stairs, /corridor concrete/i);
  if (!gallery || !concrete) return;
  concrete.geometry.computeBoundingBox();
  gallery.geometry.computeBoundingBox();
  const bay = concrete.geometry.boundingBox;
  const { min, max } = gallery.geometry.boundingBox;
  const divider = min.x + (max.x - min.x) * 2 / 3;
  const target = stairs.worldToLocal(gallery.localToWorld(new THREE.Vector3(divider, 0, 0))).x;
  const width = bay.max.x - bay.min.x;
  const shift = target - bay.min.x;
  for (const piece of ['Edge protection and structure', 'Gallery terracotta']) {
    shiftPlanObject(named(campus, 'C2 connector • ' + piece), [
      [-Infinity, bay.max.x, shift], [bay.max.x, Infinity, 0]
    ]);
  }
  for (const part of layoutParts) {
    shiftPlanObject(named(campus, wing + ' • ' + part), [
      [-Infinity, divider, 0], [divider, Infinity, width]
    ]);
  }
  shiftClassrooms(campus, wing, stairs, room => room > 2 ? width : 0);
  moveAcrossFacade(stairs, stairs, shift);

  const facade = named(campus, wing + ' • Exterior details');
  const wall = facade && meshWithMaterial(facade, /warm limewash/i);
  if (wall) {
    for (const x of [bay.min.x - .02, bay.max.x + .02]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(.14, 6.9, 9.16), wall.material);
      side.name = 'C2 stairwell masonry';
      side.position.set(x, 3.35, -4.64);
      side.receiveShadow = true;
      stairs.add(side);
    }
  }
}

export function relocateClassroomStairs(campus) {
  campus.updateMatrixWorld(true);
  for (const [wing, rooms] of centralWings) {
    const stairs = named(campus, 'Stairs • ' + wing);
    const gallery = named(campus, wing + ' • Gallery terracotta');
    const concrete = stairs && meshWithMaterial(stairs, /corridor concrete/i);
    if (!gallery || !concrete) continue;
    concrete.geometry.computeBoundingBox();
    gallery.geometry.computeBoundingBox();
    const bay = concrete.geometry.boundingBox;
    const { min, max } = gallery.geometry.boundingBox;
    const width = bay.max.x - bay.min.x;
    const leftBay = bay.min.x < 0;
    const firstRoom = leftBay ? bay.max.x : min.x;
    const endRoom = leftBay ? max.x : bay.min.x;
    const divider = (firstRoom + endRoom) / 2;
    const shift = leftBay ? divider - bay.max.x : divider - bay.min.x;
    const strips = leftBay
      ? [[-Infinity, bay.max.x, shift], [bay.max.x, divider, -width], [divider, Infinity, 0]]
      : [[-Infinity, divider, 0], [divider, bay.min.x, width], [bay.min.x, Infinity, shift]];
    for (const part of layoutParts) shiftPlanObject(named(campus, wing + ' • ' + part), strips);
    // The former end return lands beside the new central well after shifting the bays.
    // Remove it across the gallery, outside the strip occupied by the front railing.
    const facade = named(campus, wing + ' • Exterior details');
    const galleryRail = facade && meshWithMaterial(facade, /railing/i);
    const returnX = leftBay ? divider - width + .10 : divider + width - .10;
    if (galleryRail) cutOpening(galleryRail, [
      [0, returnX - .18, false], [0, returnX + .18, true],
      [1, 3.4, false], [2, .07, false], [2, 2.116, true]
    ]);
    shiftClassrooms(campus, wing, stairs, room => {
      if (leftBay) return room <= rooms / 2 ? -width : 0;
      return room > rooms / 2 ? width : 0;
    });
    moveAcrossFacade(stairs, stairs, shift);
  }
  centerC2Stairs(campus);
  styleClassroomStairs(campus);
  campus.userData.interiorClassroomStairs = true;
}

function schoolTerrazzo() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const context = canvas.getContext('2d');
  context.fillStyle = '#94766c';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const colors = ['#d3c0ad', '#b19a8a', '#e0cab6', '#6e5752', '#a38a7b'];
  let seed = 68457;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 9200; i++) {
    context.fillStyle = colors[Math.floor(random() * colors.length)];
    context.globalAlpha = .35 + random() * .55;
    const x = Math.floor(random() * canvas.width);
    const y = Math.floor(random() * canvas.height);
    context.fillRect(x, y, .6 + random() * 2.2, .6 + random() * 1.8);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ name: 'Rose-brown school terrazzo', map, roughness: .76 });
}

function projectStairUVs(geometry) {
  const { position, normal } = geometry.attributes;
  const uv = new Float32Array(position.count * 2);
  const tilesPerMetre = 1.65;
  for (let i = 0; i < position.count; i++) {
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    const nz = Math.abs(normal.getZ(i));
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    uv[i * 2] = (nx > ny && nx > nz ? z : x) * tilesPerMetre;
    uv[i * 2 + 1] = (ny >= nx && ny >= nz ? z : y) * tilesPerMetre;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function stairHandrailCap(stairs, material, x, fromY, fromZ, toY, toZ) {
  const from = new THREE.Vector3(x, fromY, fromZ);
  const to = new THREE.Vector3(x, toY, toZ);
  const span = to.clone().sub(from);
  const geometry = new THREE.BoxGeometry(.175, span.length(), .10);
  projectStairUVs(geometry);
  const cap = new THREE.Mesh(geometry, material);
  cap.name = 'Terrazzo handrail cap';
  cap.position.copy(from).lerp(to, .5);
  cap.quaternion.setFromUnitVectors(UP, span.normalize());
  cap.receiveShadow = true;
  stairs.add(cap);
}

function addCourtyardLanding(stairs, center, material) {
  const left = center - 1.24;
  const right = center + .97;
  const near = 2.08;
  const far = 2.87;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    left,-.19,near, right,-.19,near, left,-.19,far, right,-.19,far,
    left,.055,near, right,.055,near, left,-.15,far, right,-.15,far
  ], 3));
  geometry.setIndex([
    4,6,7, 4,7,5, 0,1,3, 0,3,2, 0,4,5, 0,5,1,
    2,3,7, 2,7,6, 0,2,6, 0,6,4, 1,5,7, 1,7,3
  ]);
  geometry.computeVertexNormals();
  projectStairUVs(geometry);
  const landing = new THREE.Mesh(geometry, material);
  landing.name = "Stairs_courtyard_landing";
  landing.receiveShadow = true;
  stairs.add(landing);
}

function styleClassroomStairs(campus) {
  const wall = meshWithMaterial(campus, /weathered ivory plaster/i)?.material
    ?? new THREE.MeshStandardMaterial({ color: 0xd7ccaf, roughness: .90 });
  const terrazzo = schoolTerrazzo();
  const circle = new THREE.TorusGeometry(.108, .014, 6, 18);
  const ringSupport = new THREE.BoxGeometry(.016, .29, .016);
  const names = [...centralWings.map(([name]) => name), 'C2 • Open pitch access and stairs'];
  for (const name of names) {
    const stairs = named(campus, 'Stairs • ' + name);
    if (!stairs) continue;
    const concrete = meshWithMaterial(stairs, /corridor concrete/i);
    const railing = meshWithMaterial(stairs, /railing/i);
    if (!concrete || !railing) continue;
    stairs.userData.classroomPlanGeometryEdited = true;
    concrete.geometry = concrete.geometry.clone();
    concrete.geometry.computeBoundingBox();
    const bounds = concrete.geometry.boundingBox;
    const center = (bounds.min.x + bounds.max.x) / 2;
    const levels = Math.round(bounds.max.y / 3.55);
    projectStairUVs(concrete.geometry);
    concrete.material = terrazzo;
    concrete.userData.relocatedStairTreads = true;
    if (levels > 1) cutOpening(railing, [
      [0, bounds.min.x + .14, false], [0, center - .12, true],
      [1, 3.52, false], [1, 4.82, true], [2, -2.65, false], [2, -1.7, true]
    ]);
    for (let level = 0; level < levels; level++) {
      const base = level * 3.55;
      stairHandrailCap(stairs, terrazzo, center - .108, base + 1.23, -1.89, base + 2.85, -4.53);
      stairHandrailCap(stairs, terrazzo, center + .108, base + 4.63, -1.89, base + 3.01, -4.53);
      const landing = base + 1.775;
      // Close the joint behind the stairwell landing above the ironwork.
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(bounds.max.x - bounds.min.x + .08, .26, .12), wall);
      fascia.name = "Stairwell landing fascia";
      fascia.position.set(center, base + 3.51, bounds.min.z - .07);
      fascia.receiveShadow = true;
      stairs.add(fascia);
      const capGeometry = new THREE.BoxGeometry(bounds.max.x - bounds.min.x - .08, .10, .16);
      projectStairUVs(capGeometry);
      const landingCap = new THREE.Mesh(capGeometry, terrazzo);
      landingCap.name = 'Terrazzo landing handrail';
      landingCap.position.set(center, landing + 1.07, bounds.min.z + .075);
      landingCap.receiveShadow = true;
      stairs.add(landingCap);
      for (let x = bounds.min.x + .32; x < bounds.max.x - .24; x += .38) {
        const ring = new THREE.Mesh(circle, railing.material);
        ring.name = 'Landing iron ring';
        ring.position.set(x, landing + .56, bounds.min.z + .075);
        stairs.add(ring);
        for (const height of [.30, .82]) {
          const support = new THREE.Mesh(ringSupport, railing.material);
          support.name = 'Landing iron upright';
          support.position.set(x, landing + height, ring.position.z);
          stairs.add(support);
        }
      }
    }

    // Reverse which side of the landing starts the ascent while retaining
    // the enclosure and the connection to each gallery.
    addCourtyardLanding(stairs, center, terrazzo);
    stairs.translateX((bounds.min.x + bounds.max.x) * stairs.scale.x);
    stairs.scale.x *= -1;
  }
}

const wing = {
  c1: 'C1 • Assembly court classrooms',
  c2West: 'C2 • U block west',
  c2East: 'C2 • U block east',
  east: 'East • Teaching wing',
  eastRear: 'East rear • Three-storey wing',
  north: 'North • Three-storey wing',
  west: 'West • Teaching wing',
  westRear: 'West rear • Three-storey wing'
};

const galleryLinks = [
  { id: 'west', a: [wing.west, 'right', [[-37.20,-60.60],[-34.74,-60.60]]],
    b: [wing.westRear, 'left', [[-36.99,-61.51],[-34.53,-61.51]]] },
  { id: 'west-c1', a: [wing.westRear, 'front', [[-34.56,-73.30],[-34.56,-70.84]]],
    b: [wing.c1, 'left', [[-33.66,-73.30],[-33.66,-70.84]]] },
  { id: 'c1-c2', a: [wing.c1, 'right', [[1.17,-73.30],[1.17,-70.84]]],
    b: [wing.c2West, 'left', [[1.40,-73.30],[1.40,-70.84]]] },
  { id: 'c2-east', a: [wing.c2East, 'right', [[41.53,-73.30],[41.53,-70.84]]],
    b: [wing.eastRear, 'front', [[46.71,-73.30],[46.71,-70.84]]], canopy: true },
  { id: 'east', a: [wing.east, 'left', [[49.73,-60.55],[47.27,-60.55]]],
    b: [wing.eastRear, 'right', [[49.14,-61.43],[46.68,-61.43]]] },
  { id: 'north', a: [wing.north, 'front', [[48.14,-85.07],[46.68,-85.07]]],
    b: [wing.eastRear, 'left', [[49.14,-83.06],[46.68,-83.06]]], levels: 2 }
];

function galleryFloor(campus, label) {
  return named(campus, label + ' • Gallery terracotta');
}

function openGalleryPortal(campus, label, edge, ends, level) {
  const gallery = galleryFloor(campus, label);
  const facade = named(campus, label + ' • Exterior details');
  const rail = facade && meshWithMaterial(facade, /railing/i);
  if (!gallery || !rail) return;
  let footprint;
  if (edge === 'front') {
    const xs = ends.map(([x,z]) => gallery.worldToLocal(new THREE.Vector3(x,0,z)).x);
    footprint = [[2,2.06,false], [2,2.31,true],
      [0,Math.min(...xs)+.055,false], [0,Math.max(...xs)-.055,true]];
  } else {
    gallery.geometry.computeBoundingBox();
    const edgeX = gallery.geometry.boundingBox[edge === 'left' ? 'min' : 'max'].x;
    footprint = [[2,.045,false], [2,2.116,true], [0,edgeX-.26,false], [0,edgeX+.26,true]];
  }
  cutOpening(rail, [...footprint, [1,level-.055,false], [1,level+1.20,true]]);
  facade.userData.classroomPlanGeometryEdited = true;
}

function galleryPrism(corners, depth) {
  const shape = new THREE.Shape(corners.map(([x,z]) => new THREE.Vector2(x,-z)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  projectStairUVs(geometry);
  return geometry;
}

function galleryGuard(a, b, y, material) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  const angle = -Math.atan2(dz, dx);
  const pieces = [];
  const bar = (width, height, depth, x, py, z) => {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    geometry.rotateY(angle);
    geometry.translate(x, py, z);
    pieces.push(geometry);
  };
  const middle = [(a[0]+b[0])/2, (a[1]+b[1])/2];
  bar(length+.025, .075, .065, middle[0], y+1.07, middle[1]);
  bar(length, .035, .035, middle[0], y+.12, middle[1]);
  const count = Math.max(1, Math.ceil(length / .14));
  for (let i = 0; i <= count; i++) {
    const t=i/count;
    bar(.026, 1.06, .03, a[0]+t*dx, y+.54, a[1]+t*dz);
  }
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  const guard = new THREE.Mesh(geometry, material);
  guard.name = 'Gallery link edge railing';
  guard.receiveShadow = true;
  return guard;
}

export function connectClassroomGalleries(campus) {
  campus.updateMatrixWorld(true);
  const group = new THREE.Group();
  group.name = 'Classroom gallery links';
  group.userData.campusNewGallery = true;
  const iron = new THREE.MeshStandardMaterial({ name:'Patinated gallery iron', color:0x254142, roughness:.75 });
  const plaster = new THREE.MeshStandardMaterial({ name:'Gallery link plaster', color:0xd4c7aa, roughness:.91 });
  campus.add(group);
  for (const link of galleryLinks) {
    const [aName,aEdge,aEnds] = link.a;
    const [bName,bEdge,bEnds] = link.b;
    const aFloor = galleryFloor(campus,aName), bFloor = galleryFloor(campus,bName);
    if (!aFloor?.isMesh || !bFloor?.isMesh) continue;
    const corners = [...aEnds,...[...bEnds].reverse()];
    for (let i = 1; i <= (link.levels ?? 1); i++) {
      const level = i * 3.55;
      const ya=aFloor.localToWorld(new THREE.Vector3(0,level,0)).y;
      const yb=bFloor.localToWorld(new THREE.Vector3(0,level,0)).y;
      if (Math.abs(ya-yb) > .05) continue;
      const y=(ya+yb)/2;
      openGalleryPortal(campus,aName,aEdge,aEnds,level);
      openGalleryPortal(campus,bName,bEdge,bEnds,level);
      const deck = new THREE.Mesh(galleryPrism(corners,.18), aFloor.material);
      deck.position.y = y-.185;
      deck.name = 'Gallery terracotta link ' + link.id;
      deck.receiveShadow = true;
      deck.userData.galleryLink = { id:link.id, level:i+1, y, start:aEnds, end:bEnds };
      group.add(deck);
      group.add(galleryGuard(aEnds[0],bEnds[0],y,iron), galleryGuard(aEnds[1],bEnds[1],y,iron));
      if (link.canopy) {
        const cover = new THREE.Mesh(galleryPrism(corners,.15),plaster);
        cover.position.y = y+2.85;
        cover.name = 'Gallery link roof';
        cover.receiveShadow = true;
        group.add(cover);
      }
    }
  }
}

const classLimits = { 10: ['C',10], 11: ['B',11], 12: ['A',9] };

export function isCurrentSchoolClass(value) {
  const match = /^(10|11|12)([A-Z])([1-9]\d?)$/.exec(value);
  if (!match) return false;
  const [letter, last] = classLimits[match[1]];
  return match[2] === letter && Number(match[3]) <= last;
}

export function updateSchoolClassSigns(campus) {
  const extraSeniorRooms = new Map([[19, '12A7'], [20, '12A8'], [21, '12A9']]);
  for (const sign of campus.children) {
    const name = /^Plaque_•_(1[012])[A-Z](\d+)_•_/.exec(sign.name);
    if (!name || !sign.isMesh || !sign.material?.map) continue;
    const [letter, last] = classLimits[name[1]];
    const number=Number(name[2]);
    const senior = name[1] === '11' && sign.name.includes('C2_•_U_block_west')
      ? extraSeniorRooms.get(number) : undefined;
    const c1Subject = name[1] === '10' && sign.name.includes('C1_•_Assembly_court_classrooms')
      ? ({ 11: 'TỰ NHIÊN', 12: 'XÃ HỘI' })[number] : undefined;
    const label = c1Subject ?? senior ?? (number <= last ? name[1]+letter+number : 'PHÒNG HỌC');
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle='#132b40';
    ctx.fillRect(0,0,512,160);
    ctx.strokeStyle='#a5becf';
    ctx.lineWidth=4;
    ctx.strokeRect(9,9,494,142);
    ctx.fillStyle='#f6f1e5';
    ctx.font=!isCurrentSchoolClass(label)?'bold 65px sans-serif':'bold 105px sans-serif';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillText(label,256,83);
    const map = new THREE.CanvasTexture(canvas);
    map.flipY = sign.material.map.flipY;
    map.colorSpace = THREE.SRGBColorSpace;
    sign.material = sign.material.clone();
    sign.material.map = map;
    sign.userData.classroomPlanGeometryEdited = true;
    sign.userData.schoolClassLabel = label;
  }
}
