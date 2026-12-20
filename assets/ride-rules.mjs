// The school model uses metres. Parked bicycle names refer to Blender's original nodes.
export const bikes = [
  ['Xe đạp • Eatery 1', 2.06, 21.58], ['Xe đạp • Eatery 2', 21.24, 18.77],
  ['Xe đạp • Eatery 3', 22.18, 18.86], ['Xe đạp • Eatery 4', 21.77, 20.73],
  ['Bike_02', 42, 22.55], ['Bike_03', 94.73, 15.59],
  ['WestBike_01', -17.8, 22.3], ['WestBike_02', -34, 22.25],
  ['WestBike_01.001', -84.19, -3.77], ['WestBike_02.001', -67.99, -3.97],
  [null, 5.6, 4.5]
];
export const scooters = [[1.8, -13.5], [0, -13.5], [55, -13]];
export const homes = new Map();
bikes.forEach(([, x, z], i) => homes.set('bike-' + i, { x, z }));
scooters.forEach(([x, z], i) => homes.set('moto-' + i, { x, z }));
// The two rows in campus-parking use the same 12 bays between the shed posts.
for (const row of [0, 1]) {
  const gaps = row ? [1, 6, 10] : [4, 9, 11];
  for (let i = 0; i < 12; i++) {
    if (gaps.includes(i)) continue;
    const u = (i + .5) / 12;
    homes.set('parking-' + row + '-' + i, { x: -56.7 + u * 60.22, z: -90.34 + u * .505 + (row ? 3.65 : 1.1) });
  }
}
export const inMainGate = (x, z) => x > 3.48 && x < 11.28 && z > -8.7 && z < -2.15;
export const nearSideGate = (x, z) => Math.abs(x - 64.16) < 4.25 && Math.abs(z + 3.88) < 3.8;
export const returnMs = 30000;

// The driver leads the bike on foot through the main gate.
export function rearPosition({ x, y, z, yaw }) {
  const back = inMainGate(x, z) ? 1.02 : .65;
  return { x: x + back * Math.sin(yaw), y, z: z + back * Math.cos(yaw), yaw };
}
