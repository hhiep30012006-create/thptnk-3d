'use strict';

// Dependency-free local room server for the school tour.
// It serves the project files, relays live player movement with SSE, and relays chat.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const guestbook = require('./guestbook-store');
const { randomUUID } = require('node:crypto');
const { createGameOps } = require('./gameops.cjs');
const gameOps = createGameOps();

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const SERVER_STARTED_AT = Date.now();
const clients = new Map();
const board = require('./ops/board.cjs').startBoard(Number(process.env.GAMEOPS_LOCAL_PORT),()=>({
  ...gameOps.summary(), online:[...clients.values()].filter(c=>c.joined).length,
  since:SERVER_STARTED_AT, community:gameOps.snapshot('nguyen-khuyen')
}));
const classroomBoards = new Map();
const PRACTICE_BOARD = 'practice-c1';
const CHALK_COLORS = new Set(['#fff5dc', '#c6e8f9', '#ffd4db']);
const BOARD_TEXT_LIMIT = 260;
const BOARD_LIMIT_PER_ROOM = 128;
const BOARD_DRAFT_IDLE_MS = 120_000;
const BOARD_PREVIEW_INTERVAL_MS = 100;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const textField = (value, limit) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
const clientsByRoom = new Map();
let rides;
const ridesReady = import('./ride-room.mjs').then(({ createRideRooms }) => {
  rides = createRideRooms({ broadcast, roomClients: room => clientsByRoom.get(room) ?? new Set(),
    sendJson, cleanPosition, broadcastPlayerMove });
});
const recentMessagesByRoom = new Map();
const pendingChatByRoom = new Map();
const MAX_MESSAGE_LENGTH = 240;
const MAX_CHAT_HISTORY_PER_ROOM = 120;
const CHAT_BATCH_INTERVAL_MS = 30;
const POLL_WAIT_MS = 850;
const MAX_PENDING_ROOM_EVENTS = 256;
const MAX_SSE_BUFFER_BYTES = 256 * 1024;
const CLIENT_TIMEOUT_MS = 45_000;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.ico': 'image/x-icon'
};

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function roomClients(room) {
  let roomSet = clientsByRoom.get(room);
  if (!roomSet) {
    roomSet = new Set();
    clientsByRoom.set(room, roomSet);
  }
  return roomSet;
}

function sendSerializedEvent(client, eventName, serializedValue) {
  if (client.response.writableEnded || client.response.destroyed) return false;
  if (client.response.writableLength > MAX_SSE_BUFFER_BYTES) {
    removeClient(client);
    if (!client.response.writableEnded) client.response.end();
    return false;
  }
  return client.response.write(`event: ${eventName}\ndata: ${serializedValue}\n\n`);
}

function sendEvent(client, eventName, value) {
  return sendSerializedEvent(client, eventName, JSON.stringify(value));
}

function flushPollEvents(client) {
  if (!client.pollResponse) return;
  const response = client.pollResponse;
  client.pollResponse = null;
  if (client.pollTimer) clearTimeout(client.pollTimer);
  if (client.pollFlushTimer) clearTimeout(client.pollFlushTimer);
  client.pollTimer = null;
  client.pollFlushTimer = null;
  sendJson(response, 200, { events: client.pendingEvents.splice(0) });
}

function queuePollEvent(client, eventName, value) {
  if (eventName === 'player-move' || eventName === 'player-presence' || eventName === 'classroom-board-state') {
    const existingIndex = client.pendingEvents.findIndex(event =>
      event.event === eventName && event.data.id === value.id
    );
    if (existingIndex < 0) client.pendingEvents.push({ event: eventName, data: value });
    else if (eventName !== 'classroom-board-state' || client.pendingEvents[existingIndex].data.revision <= value.revision) {
      client.pendingEvents[existingIndex] = { event: eventName, data: value };
    }
  } else {
    client.pendingEvents.push({ event: eventName, data: value });
  }
  if (client.pendingEvents.length > MAX_PENDING_ROOM_EVENTS) {
    const moveIndex = client.pendingEvents.findIndex(event => event.event === 'player-move');
    client.pendingEvents.splice(moveIndex >= 0 ? moveIndex : 0, 1);
  }
  if (client.pollResponse && !client.pollFlushTimer) {
    client.pollFlushTimer = setTimeout(() => flushPollEvents(client), 15);
  }
}

function deliverRoomEvent(client, eventName, value) {
  if (client.response) return sendEvent(client, eventName, value);
  queuePollEvent(client, eventName, value);
  return true;
}

function playerSnapshot(client) {
  return { id: client.id, profile: client.profile, position: playerPosition(client), presence: client.presence ?? 'active' };
}

function playerPosition(client) {
  if (client.ride) return { ...client.position, ride: client.ride };
  if (!client.parkingSeat) return client.position;
  const { vehicle, slot } = client.parkingSeat;
  return { ...client.position, parkingSeat: { vehicle, slot } };
}

function broadcastPlayerMove(client) {
  broadcast(client.room, 'player-move', { id: client.id, position: playerPosition(client) }, client.id);
}

function handleParkingSeat(client, body, response) {
  const { vehicle, token, action } = body;
  if (typeof vehicle !== 'string' || !/^parking-[01]-\d{1,2}$/.test(vehicle) || typeof token !== 'string'
      || !/^[a-f0-9]{32}$/.test(token) || !['claim', 'release'].includes(action)) {
    return sendJson(response, 400, { error: 'Xe hoặc chỗ ngồi không hợp lệ.' });
  }
  const seat = client.parkingSeat;
  if (action === 'release') {
    client.cancelledParkingToken = token;
    if (seat?.vehicle === vehicle && seat.token === token) {
      client.parkingSeat = null;
      broadcastPlayerMove(client);
    }
    return sendJson(response, 200, { ok: true });
  }
  if (client.ride || rides.away(client.room, vehicle) || client.cancelledParkingToken === token || client.classroomSeat || (seat && seat.vehicle !== vehicle)) {
    return sendJson(response, 409, { error: 'Không thể chọn chỗ này. Hãy đứng dậy rồi thử lại.' });
  }
  if (seat) {
    seat.token = token;
    return sendJson(response, 200, { slot: seat.slot });
  }
  // Check both positions and reserve one in the same turn, even on simultaneous clicks.
  let occupied = 0;
  for (const other of roomClients(client.room)) {
    if (other.parkingSeat?.vehicle === vehicle) occupied |= 1 << other.parkingSeat.slot;
  }
  if (occupied === 3) return sendJson(response, 409, { error: 'Xe này đã đủ hai người.' });
  const slot = occupied & 1 ? 1 : 0;
  client.parkingSeat = { vehicle, slot, token };
  broadcastPlayerMove(client);
  return sendJson(response, 200, { slot });
}

const validPresence = new Set(['active', 'idle', 'away']);

function broadcast(room, eventName, value, excludeId = '') {
  const roomSet = clientsByRoom.get(room);
  if (!roomSet?.size) return;
  for (const client of roomSet) {
    // A new connection receives its snapshot before /api/join completes. Keep
    // delivering room events during that short window so simultaneous joins
    // cannot miss each other or messages sent after their snapshot.
    if (client.id !== excludeId) deliverRoomEvent(client, eventName, value);
  }
}

const tugRooms = new Map();
function leaveTug(client) {
  const match = client.tug;
  if (!match) return;
  match.players.delete(client.id);
  if (!match.players.size && tugRooms.get(client.room) === match) tugRooms.delete(client.room);
  client.tug = null;
}

async function handleTug(client,body,response) {
  const {newMatch,advance,act,snapshot} = await import('./assets/tug-rules.mjs');
  const now = Date.now();
  if (!clients.has(client.id)) return sendJson(response,403,{error:'Hãy kết nối lại.'});
  client.lastSeen = now;
  if (body.action === 'leave') {
    if (client.tugTicket === body.ticket) leaveTug(client);
    return sendJson(response,200,{ok:true});
  }
  let match = tugRooms.get(client.room);
  if (match) advance(match,now);
  // A finished room can host a rematch without losing the last result for slower clients.
  if (body.action === 'join') {
    if (!match || match.winner !== null) {
      match = newMatch(now);
      tugRooms.set(client.room, match);
    }
    if (client.tug && client.tug !== match) leaveTug(client);
  } else if (client.tug && client.tugTicket === body.ticket) {
    match = client.tug;
  } else if (body.action !== 'watch') {
    return sendJson(response,409,{error:'Chọn lại đội để tham gia.'});
  }
  if (!match || (body.action==='watch' && match.winner!==null)) match=newMatch(now);
  const error=act(match,client.id,client.profile.name,body.action,body.side,now);
  if (error) return sendJson(response,409,{error});
  if (body.action==='join') {
    client.tug=match;
    client.tugTicket=body.ticket;
  }
  sendJson(response,200,snapshot(match,client.id,now));
}

function removeClient(client) {
  if (!client || !clients.has(client.id)) return;
  leaveTug(client);
  clients.delete(client.id);
  rides.release(client);
  const roomSet = clientsByRoom.get(client.room);
  roomSet?.delete(client);
  if (roomSet?.size === 0) {
    clientsByRoom.delete(client.room);
    rides.empty(client.room);
  }
  if (client.pollTimer) clearTimeout(client.pollTimer);
  if (client.pollFlushTimer) clearTimeout(client.pollFlushTimer);
  if (client.pollResponse) {
    const response = client.pollResponse;
    client.pollResponse = null;
    sendJson(response, 410, { error: 'Phòng đã ngắt.' });
  }
  releaseBoardEdit(client);
  if (client.joined) broadcast(client.room, 'player-left', { id: client.id });
}

function boardState(id, board) {
  return { id, revision: board.revision, ...(board.draft ?? board.saved) };
}

function boardSnapshot(room) {
  const boards = classroomBoards.get(room);
  if (!boards) return { classroomBoard: '', classroomBoards: [] };
  return {
    classroomBoard: boards.get(PRACTICE_BOARD)?.saved.text ?? '',
    classroomBoards: [...boards].filter(([, board]) => board.revision > 0).map(([id, board]) => boardState(id, board))
  };
}

function updateBoard(room, id, board) {
  board.revision++;
  const state = boardState(id, board);
  broadcast(room, 'classroom-board-state', state);
  return state;
}

function releaseBoardEdit(client) {
  const edit = client.classroomEdit;
  if (!edit) return;
  client.classroomEdit = null;
  const boards = classroomBoards.get(client.room);
  const board = boards.get(edit.id);
  board.writer = null;
  if (board.draft) {
    board.draft = null;
    return updateBoard(client.room, edit.id, board);
  }
  if (!board.revision) boards.delete(edit.id);
  if (!boards.size) classroomBoards.delete(client.room);
  return boardState(edit.id, board);
}

function handleBoardWrite(client, body, response) {
  const legacy = body.boardId === undefined && body.action === undefined;
  const id = legacy ? PRACTICE_BOARD : body.boardId;
  const action = legacy ? 'save' : body.action;
  if (typeof id !== 'string' || id.length > 100 || (id !== PRACTICE_BOARD && !/^[a-z0-9]+(?:-[a-z0-9]+)*-p\d{3}$/.test(id))
      || !['edit', 'preview', 'save', 'cancel'].includes(action)) {
    return sendJson(response, 400, { error: 'Bảng hoặc thao tác chưa hợp lệ.' });
  }
  const now = Date.now();
  let boards = classroomBoards.get(client.room);
  let board = boards?.get(id);
  const edit = client.classroomEdit;
  if (action === 'cancel' && (edit?.id !== id || edit.token !== body.token)) {
    return sendJson(response, 200, { board: board ? boardState(id, board) : null });
  }
  if (action === 'cancel') return sendJson(response, 200, { board: releaseBoardEdit(client) });
  if (id === PRACTICE_BOARD && (Math.abs(client.position.y - 30) > 4 || Math.abs(client.position.x + 11.54) > 6 || Math.abs(client.position.z + 77) > 7)) {
    return sendJson(response, 403, { error: 'Hãy vào lớp để viết bảng.' });
  }
  if ((board?.writer && (legacy || board.writer !== client.id)) || (action === 'edit' && edit && edit.id !== id)) {
    return sendJson(response, 409, { error: 'Đang có người viết bảng. Hãy thử lại khi lượt viết kết thúc.' });
  }
  if (!legacy && action !== 'edit' && (edit?.id !== id || edit.token !== body.token)) {
    return sendJson(response, 409, { error: 'Lượt viết đã hết. Hãy mở lại bảng để tiếp tục.' });
  }
  if (action !== 'edit' && typeof body.text !== 'string') {
    return sendJson(response, 400, { error: 'Nội dung bảng không hợp lệ.' });
  }
  if (action === 'preview' && now - (client.lastBoardPreview || 0) < BOARD_PREVIEW_INTERVAL_MS) {
    return sendJson(response, 429, { error: 'Hãy đợi một chút rồi thử lại.' });
  }
  if (legacy && now - (client.lastLegacyBoardWrite || 0) < 1200) {
    return sendJson(response, 429, { error: 'Hãy đợi một chút rồi thử lại.' });
  }
  if (!board) {
    if (boards?.size >= BOARD_LIMIT_PER_ROOM) return sendJson(response, 429, { error: 'Phòng đã dùng hết số bảng được hỗ trợ.' });
    if (!boards) classroomBoards.set(client.room, boards = new Map());
    board = { saved: { text: '', color: '#fff5dc' }, draft: null, revision: 0, writer: null };
    boards.set(id, board);
  }
  if (action === 'edit') {
    client.classroomEdit ??= { id, token: randomUUID(), touched: now };
    client.classroomEdit.touched = now;
    board.writer = client.id;
    return sendJson(response, 200, { token: client.classroomEdit.token, board: boardState(id, board) });
  }
  const text = legacy ? textField(body.text, 120) : body.text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, BOARD_TEXT_LIMIT);
  const color = CHALK_COLORS.has(body.color) ? body.color : '#fff5dc';
  const current = board.draft ?? board.saved;
  const changed = current.text !== text || current.color !== color;
  if (action === 'preview') {
    client.lastBoardPreview = now;
    edit.touched = now;
    if (changed) board.draft = { text, color };
  } else {
    board.saved = { text, color };
    board.draft = board.writer = null;
    if (!legacy) client.classroomEdit = null;
    else client.lastLegacyBoardWrite = now;
    if (id === PRACTICE_BOARD) broadcast(client.room, 'classroom-board', { text });
  }
  return sendJson(response, 200, { text, board: changed ? updateBoard(client.room, id, board) : boardState(id, board) });
}

function rememberChatMessage(message) {
  let history = recentMessagesByRoom.get(message.room);
  if (!history) {
    history = [];
    recentMessagesByRoom.set(message.room, history);
  }
  history.push(message);
  if (history.length > MAX_CHAT_HISTORY_PER_ROOM) {
    history.splice(0, history.length - MAX_CHAT_HISTORY_PER_ROOM);
  }
}

function queueChatMessage(message) {
  let batch = pendingChatByRoom.get(message.room);
  if (!batch) {
    batch = [];
    pendingChatByRoom.set(message.room, batch);
  }
  batch.push(message);
}

function flushChatBatches() {
  for (const [room, batch] of pendingChatByRoom) {
    if (!batch.length) continue;
    pendingChatByRoom.delete(room);
    const roomSet = clientsByRoom.get(room);
    if (!roomSet?.size) continue;
    const serializedBatch = JSON.stringify(batch);
    for (const client of roomSet) {
      if (client.response) sendSerializedEvent(client, 'chat-batch', serializedBatch);
      else queuePollEvent(client, 'chat-batch', batch);
    }
  }
}

function asNumber(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

function cleanProfile(value) {
  const profile = value && typeof value === 'object' ? value : {};
  const outfit = profile.outfit && typeof profile.outfit === 'object' ? profile.outfit : {};
  return {
    name: String(profile.name || 'Học sinh').replace(/[<>\r\n]/g, '').trim().slice(0, 25) || 'Học sinh',
    className: String(profile.className || '').replace(/[<>\r\n]/g, '').trim().slice(0, 8),
    gender: profile.gender === 'girl' ? 'girl' : 'boy',
    role: profile.role === 'alumni' ? 'alumni' : 'student',
    year: Number.isInteger(Number(profile.year)) && Number(profile.year) >= 1961 && Number(profile.year) <= 2100 ? Number(profile.year) : null,
    outfit: {
      shirt: outfit.shirt === 'blue' ? 'blue' : 'white',
      tucked: outfit.tucked === 'no' ? 'no' : 'yes',
      pants: profile.gender === 'girl' && ['skirt', 'aodai'].includes(outfit.pants) ? outfit.pants : 'black',
      bag: outfit.bag === 'backpack' ? 'backpack' : 'crossbody',
      footwear: outfit.footwear === 'slides' ? 'slides' : 'strap'
    }
  };
}

function cleanPosition(value) {
  const position = value && typeof value === 'object' ? value : {};
  return {
    x: asNumber(position.x, 0, -250, 250),
    y: asNumber(position.y, 0, -10, 80),
    z: asNumber(position.z, 0, -250, 250),
    yaw: asNumber(position.yaw, 0, -Math.PI * 20, Math.PI * 20),
    deskPose: asNumber(position.deskPose, 0, 0, 1),
    prop: ['tea', 'soda', 'snack', 'bouquet'].includes(position.prop) ? position.prop : ''
  };
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 32_000) throw new Error('Dữ liệu gửi lên quá lớn.');
  }
  return body ? JSON.parse(body) : {};
}

function getClient(body) {
  const id = typeof body?.id === 'string' ? body.id : '';
  const client = clients.get(id);
  return client && client.sessionKey === body.sessionKey ? client : null;
}

async function handleApi(request, response, url) {
  await ridesReady;
  if (request.method === 'OPTIONS') {
    response.writeHead(204);
    response.end();
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/guestbook') {
    const voter = url.searchParams.get('voter') || '';
    try {
      sendJson(response, 200, { notes: await guestbook.list(UUID.test(voter) ? voter : '') });
    } catch {
      sendJson(response, 503, { error: 'Kho lưu bút chưa sẵn sàng. Hãy thử lại sau.' });
    }
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/connect') {
    const room = String(url.searchParams.get('room') || 'nguyen-khuyen').slice(0, 40);
    const id = randomUUID();
    const client = {
      id, sessionKey: randomUUID(), room, response: null, joined: false, profile: null,
      position: { x: 0, y: 0, z: 0, yaw: 0 },
      lastSeen: Date.now(), lastChat: 0, lastAction: 0,
      pendingEvents: [], pollResponse: null, pollTimer: null, pollFlushTimer: null
    };
    clients.set(id, client);
    const roomSet = roomClients(room);
    roomSet.add(client);
    const players = [...roomSet]
      .filter(other => other.joined)
      .map(playerSnapshot);
    sendJson(response, 200, {
      id,
      sessionKey: client.sessionKey,
      community: gameOps.snapshot(room),
      players,
      rides: rides.snapshot(room),
      messages: (recentMessagesByRoom.get(room) || []).slice(-30),
      serverTime: Date.now(),
      ...boardSnapshot(room),
      musicStartedAt: SERVER_STARTED_AT
    });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/events') {
    const room = String(url.searchParams.get('room') || 'nguyen-khuyen').slice(0, 40);
    const id = randomUUID();
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    response.write('retry: 2500\n\n');
    const client = {
      id, sessionKey: randomUUID(), room, response, joined: false, profile: null,
      position: { x: 0, y: 0, z: 0, yaw: 0 },
      lastSeen: Date.now(), lastChat: 0, lastAction: 0,
      pendingEvents: [], pollResponse: null, pollTimer: null, pollFlushTimer: null
    };
    clients.set(id, client);
    const roomSet = roomClients(room);
    roomSet.add(client);
    const players = [...roomSet]
      .filter(other => other.joined)
      .map(playerSnapshot);
    sendEvent(client, 'hello', {
      id,
      sessionKey: client.sessionKey,
      community: gameOps.snapshot(room),
      players,
      rides: rides.snapshot(room),
      messages: (recentMessagesByRoom.get(room) || []).slice(-30),
      serverTime: Date.now(),
      ...boardSnapshot(room),
      musicStartedAt: SERVER_STARTED_AT
    });
    response.on('close', () => removeClient(client));
    return;
  }

  if (request.method !== 'POST') {
    sendJson(response, 405, { error: 'Phương thức không được hỗ trợ.' });
    return;
  }

  let body;
  try { body = await readJson(request); }
  catch (error) { sendJson(response, 400, { error: error.message || 'Dữ liệu không hợp lệ.' }); return; }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendJson(response, 400, { error: 'Dữ liệu không hợp lệ.' });
    return;
  }

  if (url.pathname === '/api/activity') {
    const client = getClient(body);
    if (!client?.joined) return sendJson(response,403,{error:'Hãy vào trường trước.'});
    if (!gameOps.activity(client,body)) return sendJson(response,409,{error:'Lượt chơi không hợp lệ.'});
    if (body.kind === 'finish' && body.stars > 0)
      broadcast(client.room,'community',gameOps.snapshot(client.room));
    return sendJson(response,200,{ok:true});
  }

  if (url.pathname === '/api/tug') {
    const client = getClient(body);
    if (!client?.joined) return sendJson(response,403,{error:'Hãy vào trường trước.'});
    if (typeof body.ticket !== 'string' || body.ticket.length > 80) return sendJson(response,400,{error:'Thiếu mã trận.'});
    return handleTug(client,body,response);
  }

  if (url.pathname === '/api/ride') {
    const client = getClient(body);
    if (!client?.joined) return sendJson(response, 403, { error: 'Hãy vào trường trước.' });
    rides.handle(client, body, response);
    if (response.statusCode===200 && (body.action==='take' || body.action==='passenger'))
      gameOps.ride(client.ride,body.action==='passenger');
    return;
  }

  if (url.pathname === '/api/parking/seat') {
    const client = getClient(body);
    if (!client?.joined) return sendJson(response, 403, { error: 'Hãy vào trường trước.' });
    return handleParkingSeat(client, body, response);
  }

  if (url.pathname === '/api/classroom/seat') {
    const client = getClient(body);
    if (!client?.joined) { sendJson(response, 403, { error: 'Hãy vào trường trước.' }); return; }
    if (typeof body.seat !== 'string' || !/^[a-z0-9-]{1,120}$/.test(body.seat) || !['claim', 'release'].includes(body.action)) {
      sendJson(response, 400, { error: 'Ghế không hợp lệ.' }); return;
    }
    if (body.action === 'release') {
      if (client.classroomSeat === body.seat) client.classroomSeat = undefined;
      sendJson(response, 200, { ok: true }); return;
    }
    if (client.parkingSeat || client.ride) return sendJson(response, 409, { error: 'Hãy xuống xe trước khi ngồi vào bàn.' });
    for (const other of roomClients(client.room)) {
      if (other !== client && other.classroomSeat === body.seat) {
        sendJson(response, 409, { error: 'Ghế này đang có người ngồi.' }); return;
      }
    }
    client.classroomSeat = body.seat;
    sendJson(response, 200, { ok: true }); return;
  }

  if (url.pathname === '/api/classroom/board') {
    const client = getClient(body);
    if (!client?.joined) return sendJson(response, 403, { error: 'Hãy vào trường trước.' });
    return handleBoardWrite(client, body, response);
  }

  if (url.pathname === '/api/guestbook' || url.pathname === '/api/guestbook/heart') {
    const client = body && getClient(body);
    if (!client?.joined) { sendJson(response, 403, { error: 'Hãy vào trường trước.' }); return; }
    const now = Date.now();
    if (now - (client.lastCampusWrite || 0) < 1200) {
      sendJson(response, 429, { error: 'Hãy đợi một chút rồi thử lại.' });
      return;
    }
    const note = { name: textField(body.name, 48), classYear: textField(body.classYear, 48), message: textField(body.message, 280) };
    const adding = url.pathname === '/api/guestbook';
    if (adding ? !note.name || !note.classYear || !note.message : !UUID.test(body.noteId || '') || !UUID.test(body.voter || '')) {
      sendJson(response, 400, { error: 'Thông tin lưu bút chưa hợp lệ.' });
      return;
    }
    client.lastCampusWrite = now;
    try {
      const result = adding ? await guestbook.add(note) : await guestbook.heart(body.noteId, body.voter);
      sendJson(response, result ? (adding ? 201 : 200) : 404, result ? { note: result } : { error: 'Không tìm thấy lời nhắn.' });
    } catch {
      sendJson(response, 503, { error: 'Không lưu được. Hãy thử lại sau.' });
    }
    return;
  }

  if (url.pathname === '/api/join') {
    const client = getClient(body);
    if (!client) { sendJson(response, 404, { error: 'Phòng đã ngắt, hãy thử kết nối lại.' }); return; }
    if (!client.joined) {
      client.profile = cleanProfile(body.profile);
      client.position = cleanPosition(body.position);
      client.presence = validPresence.has(body.status) ? body.status : 'active';
      client.joined = true;
      gameOps.visit();
      client.lastSeen = Date.now();
      broadcast(client.room, 'player-joined', playerSnapshot(client), client.id);
    }
    sendJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === '/api/poll') {
    const client = getClient(body);
    if (!client?.joined) { sendJson(response, 404, { error: 'Bạn chưa vào phòng.' }); return; }
    if (client.response) { sendJson(response, 409, { error: 'Kết nối sự kiện đang hoạt động.' }); return; }
    if (client.pollResponse) { sendJson(response, 409, { error: 'Đã có yêu cầu nhận sự kiện đang chờ.' }); return; }
    client.lastSeen = Date.now();
    if (client.pendingEvents.length) {
      sendJson(response, 200, { events: client.pendingEvents.splice(0) });
      return;
    }
    client.pollResponse = response;
    client.pollTimer = setTimeout(() => flushPollEvents(client), POLL_WAIT_MS);
    response.on('close', () => {
      if (client.pollResponse !== response) return;
      client.pollResponse = null;
      if (client.pollTimer) clearTimeout(client.pollTimer);
      if (client.pollFlushTimer) clearTimeout(client.pollFlushTimer);
      client.pollTimer = null;
      client.pollFlushTimer = null;
    });
    return;
  }

  if (url.pathname === '/api/move') {
    const client = getClient(body);
    if (!client?.joined) { sendJson(response, 404, { error: 'Bạn chưa vào phòng.' }); return; }
    client.lastSeen = Date.now();
    if (rides.move(client, cleanPosition(body.position))) broadcastPlayerMove(client);
    sendJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === '/api/action') {
    const client = getClient(body);
    if (!client?.joined) { sendJson(response, 404, { error: 'Bạn chưa vào phòng.' }); return; }
    if (body.action !== 'jump') { sendJson(response, 400, { error: 'Hành động không hợp lệ.' }); return; }
    if (client.parkingSeat || client.ride) return sendJson(response, 409, { error: 'Hãy xuống xe trước khi nhảy.' });
    const now = Date.now();
    if (now - client.lastAction < 250) { sendJson(response, 429, { error: 'Đợi một chút rồi thử lại nhé.' }); return; }
    client.position = cleanPosition(body.position);
    client.lastAction = now;
    client.lastSeen = now;
    broadcast(client.room, 'player-action', {
      id: client.id,
      action: 'jump',
      position: client.position,
      serverTime: now
    }, client.id);
    sendJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === '/api/heartbeat') {
    const client = getClient(body);
    if (client?.joined) {
      client.lastSeen = Date.now();
      if (validPresence.has(body.status) && body.status !== client.presence) {
        client.presence = body.status;
        broadcast(client.room, 'player-presence', { id: client.id, status: client.presence }, client.id);
      }
    }
    sendJson(response, client?.joined ? 200 : 404, { ok: Boolean(client?.joined) });
    return;
  }

  if (url.pathname === '/api/chat') {
    const client = getClient(body);
    if (!client?.joined) { sendJson(response, 404, { error: 'Bạn chưa vào phòng.' }); return; }
    const now = Date.now();
    if (now - client.lastChat < 650) { sendJson(response, 429, { error: 'Đợi một chút rồi gửi tin tiếp theo nhé.' }); return; }
    const text = String(body.text || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!text) { sendJson(response, 400, { error: 'Tin nhắn đang trống.' }); return; }
    client.lastChat = now;
    client.lastSeen = now;
    const message = {
      id: client.id,
      name: client.profile.name,
      className: client.profile.className,
      text,
      time: new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }).format(new Date(now)),
      room: client.room
    };
    rememberChatMessage(message);
    queueChatMessage(message);
    sendJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === '/api/leave') {
    const client = getClient(body);
    removeClient(client);
    if (client?.response && !client.response.writableEnded) client.response.end();
    sendJson(response, 200, { ok: true });
    return;
  }

  sendJson(response, 404, { error: 'Không tìm thấy API.' });
}

function acceptsBrotli(request) {
  return (request.headers['accept-encoding'] || '').split(',').some(item => {
    const [coding, weight] = item.trim().toLowerCase().split(/\s*;\s*q\s*=\s*/);
    return coding === 'br' && (weight === undefined || Number(weight) > 0);
  });
}

function serveStatic(request, response, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); }
  catch { response.writeHead(400); response.end('Bad request'); return; }
  if (decoded === '/') decoded = '/index.html';
  if (decoded === '/nipplejs.js') {
    const client = path.join(ROOT, 'node_modules', 'nipplejs', 'dist', 'nipplejs.js');
    const stream = fs.createReadStream(client);
    stream.on('error', () => { response.writeHead(404); response.end('Not found'); });
    stream.once('open', () => {
      response.writeHead(200, { 'Content-Type': MIME_TYPES['.js'] });
      if (request.method === 'HEAD') { stream.destroy(); response.end(); } else stream.pipe(response);
    });
    return;
  }
  if (!/^\/(?:index\.html|app\.js|campus-activities\.js|campus-camera\.js|campus-classrooms\.js|campus-lighting\.js|campus-presence\.js|campus-audio\.js|campus-flowers\.js|campus-secret\.js|campus-banner\.js|campus-traffic\.js|campus-map\.js|campus-parking\.js|campus-horse-dialog\.js|campus-morning-light\.js|style\.css|assets\/[^/\\]+)$/.test(decoded)) {
    response.writeHead(404); response.end('Not found'); return;
  }
  const fullPath = path.resolve(ROOT, `.${decoded}`);
  const relative = path.relative(ROOT, fullPath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    response.writeHead(403); response.end('Forbidden'); return;
  }
  fs.stat(fullPath, (error, stats) => {
    if (error || !stats.isFile()) {
      if (request.method === 'HEAD' && decoded.startsWith('/assets/')
        && request.headers['x-campus-optional-asset'] === '1' && (!error || ['ENOENT', 'ENOTDIR'].includes(error.code))) {
        response.writeHead(204, { 'Cache-Control': 'no-store' });
        response.end();
      } else {
        response.writeHead(404);
        response.end('Not found');
      }
      return;
    }
    const type = MIME_TYPES[path.extname(fullPath).toLowerCase()] || 'application/octet-stream';
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': stats.size };
    if (type === 'model/gltf-binary') {
      // Keep the full model usable on a local checkout without build artifacts.
      const tag = `W/"${stats.size}-${stats.mtimeMs}"`;
      headers.ETag = tag;
      headers.Vary = 'Accept-Encoding';
      if (request.headers['if-none-match']?.split(/\s*,\s*/).includes(tag)) {
        response.writeHead(304, { ETag: tag, Vary: headers.Vary, 'Cache-Control': headers['Cache-Control'] });
        response.end();
        return;
      }
      if (acceptsBrotli(request)) {
        const packed = path.join(ROOT, 'release-assets', path.basename(fullPath) + '.br');
        const compressed = fs.statSync(packed, { throwIfNoEntry: false });
        if (compressed?.isFile() && compressed.mtimeMs >= stats.mtimeMs) {
          headers['Content-Encoding'] = 'br';
          headers['Content-Length'] = compressed.size;
          response.writeHead(200, headers);
          if (request.method === 'HEAD') response.end();
          else fs.createReadStream(packed).on('error', error => response.destroy(error)).pipe(response);
          return;
        }
      }
    }
    let range;
    if (type === 'audio/mpeg') {
      headers['Accept-Ranges'] = 'bytes';
      const raw = request.headers.range;
      if (raw) {
        const parts = /^bytes=(\d*)-(\d*)$/.exec(raw);
        const start = parts?.[1] ? Number(parts[1]) : Math.max(0, stats.size - Number(parts?.[2]));
        const end = parts?.[1] && parts[2] ? Math.min(stats.size - 1, Number(parts[2])) : stats.size - 1;
        if (!parts || (!parts[1] && !parts[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)
            || start >= stats.size || start > end) {
          response.writeHead(416, { 'Content-Range': 'bytes */' + stats.size });
          response.end();
          return;
        }
        range = { start, end };
        headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stats.size;
        headers['Content-Length'] = end - start + 1;
      }
    }
    response.writeHead(range ? 206 : 200, headers);
    if (request.method === 'HEAD') { response.end(); return; }
    fs.createReadStream(fullPath, range).pipe(response);
  });
}

const server = http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options','nosniff');
  response.setHeader('Referrer-Policy','same-origin');
  let url;
  try { url = new URL(request.url, 'http://localhost'); }
  catch { return sendJson(response,400,{error:'Đường dẫn không hợp lệ.'}); }
  if (url.pathname === '/events' || url.pathname.startsWith('/api/')) {
    if (request.headers['sec-fetch-site'] === 'cross-site')
      return sendJson(response,403,{error:'Hãy mở game trên trang chính thức.'});
    if (request.method==='POST' && !/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || ''))
      return sendJson(response,415,{error:'Yêu cầu dữ liệu JSON.'});
    await handleApi(request, response, url);
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405); response.end('Method not allowed'); return;
  }
  serveStatic(request, response, url.pathname);
});

let communityDay = gameOps.snapshot('').day;
const heartbeat = setInterval(() => {
  const today = gameOps.snapshot('').day;
  if (communityDay !== today) {
    communityDay=today;
    for (const room of clientsByRoom.keys()) broadcast(room,'community',gameOps.snapshot(room));
  }
  const now = Date.now();
  for (const client of clients.values()) {
    if (client.classroomEdit && now - client.classroomEdit.touched > BOARD_DRAFT_IDLE_MS) releaseBoardEdit(client);
    if (now - client.lastSeen > CLIENT_TIMEOUT_MS) {
      removeClient(client);
      if (client.response && !client.response.writableEnded) client.response.end();
    } else if (client.response && !client.response.writableEnded) {
      client.response.write(': keep-alive\n\n');
    }
  }
}, 15_000);

const chatBatchFlush = setInterval(flushChatBatches, CHAT_BATCH_INTERVAL_MS);

server.on('close', () => {
  board?.close();
  void gameOps.close();
  clearInterval(heartbeat);
  clearInterval(chatBatchFlush);
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(gameOps.summary().mode === 'strix' ? '[GameOps] Đã cấu hình Strix.' : '[GameOps] Thống kê nội bộ.');
  const port = server.address().port;
  console.log(`Tham quan trường + chat đang chạy tại http://127.0.0.1:${port}/`);
  console.log('Các thiết bị cùng Wi-Fi có thể mở một trong các địa chỉ LAN sau:');
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === 'IPv4' && !address.internal) console.log(`  http://${address.address}:${port}`);
    }
  }
  console.log('Dừng máy chủ bằng Ctrl+C.');
  if (process.send) process.send({ port });
});
