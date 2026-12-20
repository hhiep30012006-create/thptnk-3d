import { homes, nearSideGate, returnMs } from './assets/ride-rules.mjs';

export function createRideRooms({ broadcast, roomClients, sendJson, cleanPosition, broadcastPlayerMove }) {
  const rooms = new Map();
  function state(room) {
    if (!rooms.has(room)) rooms.set(room, { vehicles: new Map(), gate: false, revision: 0 });
    return rooms.get(room);
  }
  function snapshot(room) {
    const { vehicles, gate, revision } = state(room);
    return { gate, revision, vehicles: Array.from(vehicles.values(), v => ({
      key: v.key, owner: v.owner, position: v.position, returnsAt: v.returnsAt
    })) };
  }
  function publish(room) {
    state(room).revision++;
    broadcast(room, 'rides', snapshot(room));
  }
  function release(client, position = client.position) {
    if (!client.ride) return;
    const room = client.room;
    const data = state(room);
    const v = data.vehicles.get(client.ride);
    client.ride = null;
    if (v?.owner !== client.id) return;
    v.owner = null;
    v.position = position;
    v.returnsAt = Date.now() + returnMs;
    v.timer = setTimeout(() => {
      if (data.vehicles.get(v.key) !== v || v.owner) return;
      data.vehicles.delete(v.key);
      publish(room);
      if (!data.vehicles.size && !data.gate && !roomClients(room).size) rooms.delete(room);
    }, returnMs);
    v.timer.unref();
    publish(room);
  }
  function gateTimer(room, data) {
    data.timer = setTimeout(() => {
      if ([...roomClients(room)].some(c => c.joined && nearSideGate(c.position.x, c.position.z))) {
        gateTimer(room, data);
        return;
      }
      data.gate = false;
      publish(room);
    }, 3500);
    data.timer.unref();
  }
  function handle(client, body, res) {
    const room = client.room;
    const data = state(room);
    const fail = error => sendJson(res, 409, { error });
    const pos = cleanPosition(body.position);
    if (Math.hypot(pos.x - client.position.x, pos.z - client.position.z) > 4 || Math.abs(pos.y - client.position.y) > 2)
      return fail('Vị trí chưa đồng bộ, hãy dừng lại và thử lại.');
    if (body.action === 'gate') {
      if (!nearSideGate(pos.x, pos.z) || Math.abs(pos.y) > 2) return fail('Đến gần cổng phụ để mở.');
      if (!data.gate) {
        data.gate = true;
        gateTimer(room, data);
        publish(room);
      }
    } else if (body.action === 'park') {
      if (!client.ride || client.ride !== body.key) return fail('Bạn đã xuống xe.');
      client.position = pos;
      release(client);
      broadcastPlayerMove(client);
    } else if (body.action === 'take') {
      const home = homes.get(body.key);
      const v = data.vehicles.get(body.key);
      if (!home || client.ride || client.classroomSeat || client.parkingSeat) return fail('Không thể lấy xe lúc này.');
      if (v?.owner || [...roomClients(room)].some(c => c.parkingSeat?.vehicle === body.key))
        return fail('Xe đã có người dùng.');
      const spot = v?.position ?? home;
      if (Math.hypot(pos.x - spot.x, pos.z - spot.z) > 2.9 || Math.abs(pos.y - (spot.y ?? .34)) > 1.5)
        return fail('Đứng gần xe hơn để lên xe.');
      clearTimeout(v?.timer);
      client.ride = body.key;
      client.position = pos;
      data.vehicles.set(body.key, { key: body.key, owner: client.id, position: pos });
      publish(room);
      broadcastPlayerMove(client);
    } else return fail('Thao tác không hợp lệ.');
    sendJson(res, 200, snapshot(room));
  }
  return {
    snapshot, handle, release,
    away: (room, key) => rooms.get(room)?.vehicles.has(key),
    empty(room) {
      const data = rooms.get(room);
      if (!data) return;
      clearTimeout(data.timer);
      data.gate = false;
      if (!data.vehicles.size) rooms.delete(room);
    }
  };
}
