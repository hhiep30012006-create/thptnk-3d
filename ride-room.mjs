import { homes, nearSideGate, rearPosition, returnMs } from './assets/ride-rules.mjs';

export function createRideRooms({ broadcast, roomClients, sendJson, cleanPosition, broadcastPlayerMove }) {
  const rooms = new Map();
  function state(room) {
    if (!rooms.has(room)) rooms.set(room, { vehicles: new Map(), gate: false, revision: 0 });
    return rooms.get(room);
  }
  function snapshot(room) {
    const { vehicles, gate, revision } = state(room);
    return { gate, revision, vehicles: Array.from(vehicles.values(), v => ({
      key: v.key, owner: v.owner, passenger: v.passenger?.id, position: v.position, returnsAt: v.returnsAt
    })) };
  }
  function publish(room) {
    state(room).revision++;
    broadcast(room, 'rides', snapshot(room));
  }
  function move(client, position) {
    const vehicle = client.ride && rooms.get(client.room)?.vehicles.get(client.ride);
    if (vehicle && vehicle.owner !== client.id) return false;
    client.position = position;
    if (vehicle) {
      vehicle.position = position;
      if (vehicle.passenger) vehicle.passenger.position = rearPosition(position);
    }
    return true;
  }
  function release(client) {
    if (!client.ride) return;
    const room = client.room;
    const data = state(room);
    const v = data.vehicles.get(client.ride);
    client.ride = null;
    if (v?.passenger === client) {
      v.passenger = null;
      publish(room);
      return;
    }
    if (v?.owner !== client.id) return;
    const passenger = v.passenger;
    if (passenger) {
      passenger.ride = null;
      v.passenger = null;
    }
    v.owner = null;
    v.position = client.position;
    v.returnsAt = Date.now() + returnMs;
    v.timer = setTimeout(() => {
      if (data.vehicles.get(v.key) !== v || v.owner) return;
      data.vehicles.delete(v.key);
      publish(room);
      if (!data.vehicles.size && !data.gate && !roomClients(room).size) rooms.delete(room);
    }, returnMs);
    v.timer.unref();
    publish(room);
    if (passenger) broadcastPlayerMove(passenger);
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
    const ridingBehind = client.ride && data.vehicles.get(client.ride)?.passenger === client;
    if (ridingBehind && body.action !== 'park') return fail('Bạn đang ngồi sau xe.');
    if (!ridingBehind && (Math.hypot(pos.x - client.position.x, pos.z - client.position.z) > 4 || Math.abs(pos.y - client.position.y) > 2))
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
      if (!ridingBehind) move(client, pos);
      release(client);
      broadcastPlayerMove(client);
    } else if (body.action === 'passenger') {
      const v = data.vehicles.get(body.key);
      if (client.ride || client.classroomSeat || client.parkingSeat) return fail('Hãy đứng cạnh xe để ngồi sau.');
      if (!v?.owner || v.owner !== body.driver) return fail('Người lái đã rời xe.');
      if (v.passenger) return fail('Xe đã đủ hai người.');
      if ([pos, client.position].some(p => Math.hypot(p.x - v.position.x, p.z - v.position.z) > 2.9 || Math.abs(p.y - v.position.y) > 1.5))
        return fail('Đến gần bạn đang lái xe hơn nhé.');
      client.ride = body.key;
      client.position = rearPosition(v.position);
      v.passenger = client;
      publish(room);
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
    snapshot, handle, release, move,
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
