import { inspectPath, STATIONS } from './geometry.mjs';
import { isHandoffSignal } from './handoff.mjs';

export function createRelay({ redis, postId, date, userId }) {
  const keys = Array.from({ length: STATIONS }, (_, lane) => 'relay:v2:' + postId + ':' + lane);

  async function read() {
    const slots = await redis.mGet(keys);
    return slots.filter(Boolean).map(slot => JSON.parse(slot));
  }

  function visible(slots) {
    return {
      date,
      routes: slots.map(({ points, score, order, riftHits, signal }) => ({
        points, score, order, riftHits, ...(isHandoffSignal(signal) ? { signal } : {})
      })),
      joined: !!userId && slots.some(slot => slot.userId === userId),
      signedIn: !!userId
    };
  }

  async function submit(body) {
    if (!userId) return { status: 401, error: 'signin' };
    const { lane, attempt, points, signal } = body ?? {};
    if (!Number.isInteger(lane) || lane < 0 || lane >= STATIONS ||
        typeof attempt !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(attempt)) {
      return { status: 400, error: 'invalid' };
    }
    let slots = await read();
    const alreadySaved = () => slots[lane]?.userId === userId && slots[lane]?.attempt === attempt;
    if (alreadySaved()) return { status: 200, state: visible(slots) };
    if (slots.length !== lane || slots.some(slot => slot.userId === userId)) {
      return { status: 409, error: 'turn-changed', state: visible(slots) };
    }
    if (signal != null && (lane === STATIONS - 1 || !isHandoffSignal(signal))) {
      return { status: 422, error: 'signal', state: visible(slots) };
    }
    const route = inspectPath(points, lane, date, slots[lane - 1]);
    if (!route) return { status: 422, error: 'path', state: visible(slots) };
    const trace = { ...route, ...(signal ? { signal } : {}), userId, attempt };
    const added = await redis.set(keys[lane], JSON.stringify(trace), { nx: true });
    if (added) return { status: 201, state: visible([...slots, trace]) };
    slots = await read();
    return alreadySaved()
      ? { status: 200, state: visible(slots) }
      : { status: 409, error: 'turn-changed', state: visible(slots) };
  }

  return { state: async () => visible(await read()), submit };
}
