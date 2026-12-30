/**
 * GTFS-Realtime（route.pbとvehicle.pb）から、便の遅れを求める。
 * 判断は画面側（RealtimeVehicleControllerのcalculateDelayとisPlausible）にそろえる。
 */

/** 停車順、運行日の0時からの分、緯度、経度 */
export type Stop = [sequence: number, minutes: number, latitude: number, longitude: number];

interface Field {
  number: number;
  value: number;
  bytes: Uint8Array;
}

/** protobufの項目を順に読む。数値はvalue、文字列や入れ子はbytesに入る */
function readFields(bytes: Uint8Array): Field[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fields: Field[] = [];
  let position = 0;
  const varint = () => {
    let value = 0;
    for (let shift = 0; shift < 70; shift += 7) {
      const byte = view.getUint8(position++);
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) return value;
    }
    throw new Error('protobufの数値が長すぎます');
  };
  while (position < bytes.length) {
    const tag = varint();
    const field: Field = { number: Math.floor(tag / 8), value: 0, bytes: new Uint8Array() };
    const wireType = tag % 8;
    if (wireType === 0) field.value = varint();
    else if (wireType === 1) position += 8;
    else if (wireType === 5) {
      field.value = view.getFloat32(position, true);
      position += 4;
    } else if (wireType === 2) {
      const end = varint() + position;
      if (end > bytes.length) throw new Error('protobufが途中で切れています');
      field.bytes = bytes.subarray(position, end);
      position = end;
    } else throw new Error(`protobufの形式が不明です: ${wireType}`);
    fields.push(field);
  }
  return fields;
}

const children = (bytes: Uint8Array, number: number) =>
  readFields(bytes).filter((field) => field.number === number).map((field) => field.bytes);
const child = (bytes: Uint8Array, number: number) => children(bytes, number).at(-1) ?? new Uint8Array();
const numberOf = (bytes: Uint8Array, number: number) => readFields(bytes).filter((field) => field.number === number).at(-1)?.value ?? 0;

/** 指定した便の情報。kindはFeedEntityの項目番号（3: 到着の記録、4: 車両の位置） */
function findTrip(feed: Uint8Array, kind: 3 | 4, tripId: string): Uint8Array | undefined {
  return children(feed, 2)
    .flatMap((entity) => children(entity, kind))
    .find((item) => new TextDecoder().decode(child(child(item, 1), 1)) === tripId);
}

export interface Arrival {
  sequence: number;
  /** 秒 */
  time: number;
}

/** 最後に到着した停留所の記録。まだ着いていない先の記録が混ざることがあるため、到着時刻で選ぶ */
export function latestArrival(feed: Uint8Array, tripId: string, now: number): Arrival | null {
  const update = findTrip(feed, 3, tripId);
  if (!update) return null;
  return children(update, 2)
    .map((item) => ({ sequence: numberOf(item, 1), time: numberOf(child(item, 2), 2) }))
    .filter(({ time }) => time > 0 && time <= now / 1000)
    .reduce<Arrival | null>((latest, item) => (!latest || item.time >= latest.time ? item : latest), null);
}

export interface Vehicle {
  latitude: number;
  longitude: number;
  /** 秒 */
  timestamp: number;
}

export function findVehicle(feed: Uint8Array, tripId: string): Vehicle | null {
  const vehicle = findTrip(feed, 4, tripId);
  if (!vehicle) return null;
  const position = child(vehicle, 2);
  return { latitude: numberOf(position, 1), longitude: numberOf(position, 2), timestamp: numberOf(vehicle, 5) };
}

/** 記録された停留所から現在地まで、時刻表よりはるかに速く走ったことになる記録は信用しない */
function isPlausible(stops: Stop[], recorded: Stop, arrival: Arrival, vehicle: Vehicle, now: number): boolean {
  const here = [vehicle.latitude, vehicle.longitude];
  const distance = (a: number[], b: number[]) =>
    Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * Math.cos((here[0] * Math.PI) / 180)); // km
  const segments = stops.slice(1).map((next, index) => {
    const [, start, ...from] = stops[index];
    const [, end, ...to] = next;
    const before = distance(from, here);
    const after = distance(here, to);
    return { detour: before + after - distance(from, to), time: start + (end - start) * (before / (before + after || 1)) };
  });
  const elapsed = Math.max(0, ((vehicle.timestamp || now / 1000) - arrival.time) / 60);
  const nearest = Math.min(...segments.map(({ detour }) => detour));
  return segments.some(({ detour, time }) => detour <= nearest + 0.5 && Math.abs(time - recorded[1]) <= elapsed * 1.5 + 10);
}

/** 遅れ（分）。早い場合は負の数。分からない、または信用できない場合はnull */
export function delayMinutes(
  stops: Stop[], dayStart: number, arrival: Arrival | null, vehicle: Vehicle | null, now: number
): number | null {
  const recorded = arrival && stops.find(([sequence]) => sequence === arrival.sequence);
  if (!arrival || !recorded) return null;
  const delay = Math.floor((arrival.time * 1000 - dayStart) / 60000) - recorded[1];
  // 予定より大幅に早く走ることはない。前の日の記録が残っている場合も、ここで除かれる
  if (delay < -15) return null;
  if (vehicle?.latitude && vehicle.longitude && !isPlausible(stops, recorded, arrival, vehicle, now)) return null;
  return delay;
}
