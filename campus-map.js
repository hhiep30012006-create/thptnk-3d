import * as THREE from 'three';
import { parkingZone } from './campus-parking.js';

const zones = [
  { id: 'side-gate', name: 'Cổng phụ · Mở cổng khi đến gần', short: 'Cổng phụ', icon: '🔑',
    areas: [[59, -8, 69, 0]], anchor: [64.16, -3.88], labelAt: [91, -5], pad: [64.16, .35, -1.3, 0] },
  { id: 'road', name: 'Vỉa hè Quốc lộ 37', short: 'QL37', icon: '🚦',
    areas: [[-150, 3, 45, 9.5], [45, -9, 128, 8]], anchor: [-34, 6], pad: [7.5, .35, 5.2, Math.PI] },
  { id: 'gate', name: 'Cổng trường THPT Nguyễn Khuyến', short: 'Cổng', icon: '🚪',
    areas: [[-4, -11, 18, 3]], anchor: [-12, -6], pad: [7.5, .35, -5.7, 0] },
  { id:'practice', name:'Sân học Giáo dục quốc phòng', short:'Quốc phòng', icon:'🪖',
    areas:[[-31,-61,-18,-48]],labelAt:[-108,-35],anchor:[-26,-54.3],pad:[-23.95,.34,-54.3,Math.PI/2] },
  { id:'tug', name:'Sân kéo co', short:'Kéo co', icon:'🪢',
    areas:[[-6,-46,16,-40]],labelAt:[84,-42],anchor:[4.7,-43],pad:[4.7,.34,-40.65,0] },
  { id: 'monument', name: 'Tượng đài cụ Nguyễn Khuyến', short: 'Tượng đài', icon: '🕯',
    areas: [[-31, -43, -17, -30], [20, -61, 31, -51]], anchor: [25.2, -53.4], pad: [25.2, .34, -53.4, 0] },
  { id: 'stage', name: 'Sân khấu chính & Quảng trường 20/11', short: 'Sân khấu', icon: '🎭',
    areas: [[-3, -69, 18, -61], [-16, -46, 4, -28]], anchor: [10, -83], pad: [6.9, .34, -64, 0] },
  { id: 'pond', name: 'Hồ cá · Câu cá và nghỉ chân', short: 'Hồ cá', icon: '🐟',
    areas: [[11, -26, 44, -7]], anchor: [28.4, -13.9], labelAt: [52, -15], pad: [20, .34, -15, -Math.PI / 2] },
  { id: 'volley', name: 'Sân bóng chuyền', short: 'Bóng chuyền', icon: '🏐',
    areas: [[-55.14,-142.69,-38.04,-109.51]], anchor: [-46.59,-126.1], pad: [-46.59,.41,-115,0] },
  { id: 'field', name: 'Sân bóng đá và đường chạy', short: 'Sân bóng', icon: '⚽',
    areas: [[-34, -164.5, 46.4, -107.1]], anchor: [6, -135], pad: [-15, .43, -135, -Math.PI / 2] },
  { id: 'classrooms', name: 'Hành lang và phòng học', short: 'Dãy lớp học', icon: '📚',
    areas: [[-34, -82.5, 1.3, -70.4], [-46, -60.65, -34, -25.65],
      [-53, -83.1, -34, -60.65], [1.3, -84.25, 42.83, -70.4],
      [42.83, -84.17, 63.27, -23.75]],
    anchor: [-49, -60], pad: [-11, 1.1, -71.0, 0] },
  parkingZone
];
const classroomZone = zones.find(zone => zone.id === 'classrooms');
const defaultLabel = 'Sân trường THPT Nguyễn Khuyến';
const interval = 200;

// The two reference corners are also encoded in the SVG artwork.
const reference = { x: -155, z: -170, pixelX: 48, pixelY: 128 };
const opposite = { x: 131, z: 52, pixelX: 976, pixelY: 896 };
const scaleX = (opposite.pixelX - reference.pixelX) / (opposite.x - reference.x);
const scaleY = (opposite.pixelY - reference.pixelY) / (opposite.z - reference.z);
const left = x => (reference.pixelX + (x - reference.x) * scaleX) * 100 / 1024;
const top = z => (reference.pixelY + (z - reference.z) * scaleY) * 100 / 1024;
const percent = value => value.toFixed(3) + '%';
const within = (zone, point, padding = 0) => zone.areas.some(([x1, z1, x2, z2]) =>
  point.x >= x1 - padding && point.x <= x2 + padding && point.z >= z1 - padding && point.z <= z2 + padding
);

const landmarks = [
  ['Thầy hiệu trưởng (anh Long)', '◆', 0, -42],
  ['Cô Hường', 'H', -11, -71.4],
  ['Cô Quyên', 'Q', 6, -65.2],
  ['Cô Nhung', 'N', 38.5, -22.5],
  ['Bác Bảo Vệ', '⛨', 6.3, -7.2],
  ['Bùi Quốc Hiệp 06', '♞', 12.74, -2.91]
];

export function createCampusMap({ active, userClass, player, yaw, indoors, players, canOpen, stopInput, floor, outdoorOpen, teleport, notice }) {
  const banner = document.querySelector('#locationBanner');
  const ticker = document.querySelector('#locationNames');
  const locationStatus = document.querySelector('#locationStatus');
  const overlay = document.querySelector('#campusMap');
  const board = document.querySelector('#campusMapBoard');
  const legend = document.querySelector('#mapZoneList');
  const pin = document.querySelector('#mapPlayerPin');
  const fade = document.querySelector('#mapTeleportFade');
  const message = document.querySelector('#mapMessage');
  const close = document.querySelector('#campusMapClose');
  const rooms = new Map();
  const roomSelect = document.querySelector('#mapRoomSelect');
  const roomPin = document.querySelector('#mapRoomPin');
  const roomGo = document.querySelector('#mapRoomGo');
  const roomDetails = document.querySelector('#mapRoomDetails');
  const outlines = new Map();
  const buttons = new Map();
  const friends = new Map();
  const npcMarkers = new Map();
  let shownZone;
  let candidate;
  let samples = 0;
  let nameNode = ticker.firstElementChild;
  let fadeInProgress = false;
  let playing = false;
  let timer;
  let fadeTimer;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function position(node, x, z) {
    node.style.left = percent(left(x));
    node.style.top = percent(top(z));
  }

  // Read the actual plaques before static batching. Their local +Z faces the gallery.
  function prepareRooms(campus) {
    const directory = [];
    campus.traverseVisible(sign => {
      const label = sign.userData.schoolClassLabel;
      if (!label || !sign.isMesh || label === 'PHÒNG HỌC') return;
      const center = new THREE.Box3().setFromObject(sign, true).getCenter(new THREE.Vector3());
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(sign.matrixWorld);
      const name = sign.userData.name || sign.name;
      const level = name.match(/P(\d)\d{2}$/)?.[1];
      const wing = name.includes('West rear') ? 'Góc Tây' : name.includes('East rear') ? 'Góc Đông'
        : name.includes('West') ? 'Dãy Tây' : name.includes('East') ? 'Dãy Đông'
        : name.includes('North') ? 'Dãy Bắc' : name.includes('C1') ? 'Dãy C1' : 'Dãy C2';
      const title = ({ 'TỰ NHIÊN': 'Tự nhiên', 'XÃ HỘI': 'Xã hội' })[label] ?? label;
      const subject = !/^1[012]/.test(label);
      const detail = level ? wing + ' · Tầng ' + level : wing;
      const point = center.addScaledVector(normal, 1.5);
      // The plaques are 2.56 m above the floor. Probe the real surface on arrival.
      point.y -= 2.56;
      const angle = Math.atan2(normal.x, normal.z);
      directory.push({ label, title, detail, wing, level, group: subject ? 'Phòng bộ môn' : 'Khối ' + label.slice(0, 2),
        name: (subject ? 'Phòng ' : 'Lớp ') + title + ' · ' + detail,
        point, angle, normal });
    });
    const groups = new Map();
    for (const room of directory.sort((a, b) => a.label.localeCompare(b.label, 'vi', { numeric: true }))) {
      if (!groups.has(room.group)) {
        const group = document.createElement('optgroup');
        group.label = room.group;
        groups.set(room.group, group);
        roomSelect.append(group);
      }
      rooms.set(room.label, room);
      groups.get(room.group).append(new Option(room.title, room.label));
    }
    document.querySelector('#mapRooms').hidden = !rooms.size;
  }

  function selectRoom() {
    const room = rooms.get(roomSelect.value);
    if (!room) return;
    message.textContent = '';
    const own = room.label === userClass();
    roomDetails.textContent = room.detail;
    roomPin.title = room.name;
    roomGo.textContent = own ? 'Về lớp' : 'Đến';
    roomGo.setAttribute('aria-label', 'Đến ' + room.name);
    roomPin.hidden = false;
    position(roomPin, room.point.x, room.point.z);
  }

  roomSelect.onchange = selectRoom;
  roomGo.onclick = () => {
    if (overlay.open) goToRoom(roomSelect.value);
  };
  function goToRoom(label) {
    const room = rooms.get(label);
    if (!room || !active() || !canOpen() || fadeInProgress) return false;
    for (const offset of [0, -.35, .35]) {
      const dest = room.point.clone().addScaledVector(room.normal, offset);
      const y = floor(dest.x, dest.z, dest.y, .3);
      if (y === null || Math.abs(y - dest.y) > .3) continue;
      dest.y = y;
      if (outdoorOpen(dest)) {
        roomSelect.value = label;
        arrive(room, dest, room.angle);
        return true;
      }
    }
    message.textContent = 'Lối vào phòng đang bị chắn. Bạn hãy chọn phòng khác.';
    return false;
  }

  function button(zone, mapMarker) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = mapMarker ? 'map-zone-point' : 'map-zone-choice';
    element.title = 'Dịch chuyển đến ' + zone.name;
    if (mapMarker) {
      const icon = document.createElement('span');
      icon.textContent = zone.icon;
      icon.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.textContent = zone.short;
      text.className = 'map-point-label';
      element.append(icon, text);
      element.setAttribute('aria-label', zone.name);
      position(element, ...(zone.labelAt || zone.anchor));
      if(zone.labelAt){
        // Keep both labels away from the player and the nearby classroom markers.
        const ns='http://www.w3.org/2000/svg';
        const leader=document.createElementNS(ns,'svg');
        leader.setAttribute('viewBox','0 0 100 100');
        leader.setAttribute('aria-hidden','true');
        leader.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
        const line=document.createElementNS(ns,'path');
        const xy=([x,z])=>left(x)+' '+top(z);
        line.setAttribute('d','M'+xy(zone.labelAt)+' L'+xy(zone.anchor));
        line.setAttribute('stroke','#ffe4a1');line.setAttribute('stroke-width','.28');
        const dot=document.createElementNS(ns,'circle');
        dot.setAttribute('cx',left(zone.anchor[0]));dot.setAttribute('cy',top(zone.anchor[1]));
        dot.setAttribute('r','.68');dot.setAttribute('fill','#ffe4a1');
        dot.setAttribute('stroke','#523424');dot.setAttribute('stroke-width','.25');
        leader.append(line,dot);board.append(leader);
      }
    } else {
      element.textContent = zone.icon + ' ' + zone.short;
      element.setAttribute('aria-label', zone.name);
    }
    element.onclick = () => travel(zone);
    return element;
  }

  for (const zone of zones) {
    const boxes = zone.areas.map(([x1, z1, x2, z2]) => {
      const box = document.createElement('span');
      box.className = 'map-zone-outline';
      position(box, x1, z1);
      box.style.width = percent(left(x2) - left(x1));
      box.style.height = percent(top(z2) - top(z1));
      box.hidden = true;
      board.append(box);
      return box;
    });
    outlines.set(zone, boxes);
    const mapMarker = button(zone, true);
    const listItem = button(zone, false);
    board.append(mapMarker);
    legend.append(listItem);
    buttons.set(zone, [mapMarker, listItem]);
  }

  const npcLegend = document.querySelector('#mapNpcList');
  for (const [name, icon, x, z] of landmarks) {
    const node = document.createElement('span');
    node.className = 'map-npc';
    node.textContent = icon;
    node.title = name;
    node.setAttribute('aria-label', name);
    position(node, x, z);
    npcMarkers.set(name, node);
    board.append(node);
    const label = document.createElement('span');
    label.textContent = icon + ' ' + name;
    npcLegend.append(label);
  }

  function showLocation(zone, animate = true) {
    const label = zone?.name ?? defaultLabel;
    locationStatus.textContent = label;
    if (!animate || reduced.matches) {
      ticker.replaceChildren(nameNode);
      nameNode.className = 'location-current';
      nameNode.textContent = label;
      return;
    }
    const previous = nameNode;
    const next = document.createElement('span');
    previous.className = 'location-leaving';
    next.className = 'location-entering';
    next.textContent = label;
    ticker.replaceChildren(previous, next);
    nameNode = next;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (next !== nameNode) return;
      next.className = 'location-current';
      previous.className = 'location-left';
    }));
    setTimeout(() => previous.remove(), 2070);
  }

  function locate(point) {
    if (indoors()) return classroomZone;
    for (const room of rooms.values()) {
      if (Math.abs(point.y - room.point.y) < 1 && point.distanceToSquared(room.point) < 3 ** 2) return room;
    }
    if (shownZone?.areas && within(shownZone, point, 1.05)) return shownZone;
    return zones.find(zone => within(zone, point));
  }

  function refreshMap(point) {
    position(pin, point.x, point.z);
    pin.style.setProperty('--pin-angle', -yaw() + 'rad');
    const current = shownZone?.point ? classroomZone : shownZone;
    const selected = rooms.get(roomSelect.value);
    roomPin.hidden = !selected || (Math.abs(point.y - selected.point.y) < 1 && point.distanceToSquared(selected.point) < 2 ** 2);
    for (const [zone, boxes] of outlines) {
      for (const box of boxes) box.hidden = zone !== current;
      for (const control of buttons.get(zone)) {
        if (zone === current) control.setAttribute('aria-current', 'location');
        else control.removeAttribute('aria-current');
      }
    }
    const livePlayers = players();
    for (const [id, friend] of friends) {
      if (!livePlayers.has(id)) {
        friend.node.remove();
        friends.delete(id);
      }
    }
    for (const [id, remote] of livePlayers) {
      const target = remote.root?.position ?? remote.target;
      if (!target) continue;
      let entry = friends.get(id);
      if (!entry) {
        const node = document.createElement('span');
        node.className = 'map-friend';
        const label = document.createElement('span');
        label.textContent = (remote.profile.name || 'Bạn chơi').trim().split(/\s+/).slice(-2).join(' ');
        node.append(label);
        node.title = remote.profile.name || 'Bạn chơi';
        entry = { node, x: target.x, z: target.z };
        position(node, entry.x, entry.z);
        friends.set(id, entry);
        board.append(node);
      } else {
        entry.x = THREE.MathUtils.lerp(entry.x, target.x, .84);
        entry.z = THREE.MathUtils.lerp(entry.z, target.z, .84);
        position(entry.node, entry.x, entry.z);
      }
    }
  }

  function tick() {
    if (!active()) return;
    const point = player();
    const zone = locate(point);
    if (zone === shownZone) {
      samples = 0;
    } else {
      if (zone !== candidate) {
        candidate = zone;
        samples = 1;
      } else if (++samples >= 2) {
        shownZone = zone;
        samples = 0;
        showLocation(zone);
      }
    }
    if (overlay.open) refreshMap(point);
  }

  function start() {
    if (playing) return;
    playing = true;
    if (rooms.has(userClass())) roomSelect.value = userClass();
    else roomSelect.selectedIndex = 0;
    shownZone = undefined;
    candidate = undefined;
    samples = 0;
    banner.hidden = false;
    shownZone = locate(player());
    showLocation(shownZone, false);
    timer = setInterval(tick, interval);
  }

  function stop() {
    playing = false;
    banner.hidden = true;
    clearInterval(timer);
    clearTimeout(fadeTimer);
    fadeInProgress = false;
    delete fade.dataset.active;
    dismiss();
  }

  function open() {
    if (!active() || !canOpen() || fadeInProgress || overlay.open) return;
    stopInput();
    message.textContent = '';
    for (const entry of friends.values()) entry.node.remove();
    friends.clear();
    selectRoom();
    refreshMap(player());
    overlay.showModal();
    overlay.scrollTop = 0;
  }

  function dismiss() {
    if (overlay.open) overlay.close();
    stopInput();
  }

  function travel(zone) {
    if (!overlay.open || !canOpen() || fadeInProgress) return;
    const [x, y, z, angle] = zone.pad;
    let landing;
    for (const radius of [0, .45, 1.1, 1.7]) {
      for (let i = 0; i < (radius ? 8 : 1); i++) {
        const theta = i * Math.PI / 4;
        const px = x + Math.cos(theta) * radius;
        const pz = z + Math.sin(theta) * radius;
        const py = floor(px, pz, y);
        if (py === null) continue;
        const point = new THREE.Vector3(px, py, pz);
        if (within(zone, point) && outdoorOpen(point)) { landing = point; break; }
      }
      if (landing) break;
    }
    if (!landing) {
      message.textContent = 'Chưa tìm được chỗ trống tại khu vực này.';
      return;
    }
    arrive(zone, landing, angle);
  }

  function arrive(zone, landing, angle) {
    message.textContent = '';
    fadeInProgress = true;
    dismiss();
    fade.dataset.active = '';
    const duration = reduced.matches ? 0 : 205;
    fadeTimer = setTimeout(() => {
      if (active()) {
        teleport(landing, angle);
        shownZone = zone;
        candidate = zone;
        samples = 0;
        showLocation(zone);
        notice('Đã đến ' + zone.name + '.');
      }
      delete fade.dataset.active;
      fadeTimer = setTimeout(() => { fadeInProgress = false; }, duration);
    }, duration);
  }

  close.onclick = dismiss;
  overlay.addEventListener('close', stopInput);
  return { prepareRooms, start, stop, open, goToRoom, toggle() { if (overlay.open) dismiss(); else open(); },
    get directory() { return [...rooms.values()]; },
    placeNpc(name, point) {
      const marker = npcMarkers.get(name);
      if (marker) position(marker, point.x, point.z);
    },
    get blocking() { return overlay.open || fadeInProgress; } };
}
