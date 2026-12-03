import { inspectLanternPath, SEED } from './lantern-rules.mjs';

const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const visible = ({ id, points, fuel, sealed }) => ({ id, points, fuel, sealed });

export function createLantern({ redis, postId, userId }) {
  const prefix = 'lantern:v1:' + postId + ':';
  const index = prefix + 'index';
  const key = id => prefix + id;
  const read = async id => {
    const raw = await redis.get(key(id));
    return raw ? JSON.parse(raw) : undefined;
  };

  async function state() {
    const recent = await redis.zRange(index, 0, 11, { by: 'rank', reverse: true });
    const rows = recent.length ? await redis.mGet(recent.map(item => key(item.member))) : [];
    const traces = rows.filter(Boolean).map(row => JSON.parse(row))
      .filter(trace => trace.owner !== userId).slice(0, 3).map(visible);
    return { traces, signedIn: !!userId };
  }

  async function submit(body) {
    if (!userId) return { status: 401, error: 'signin' };
    const { attempt, sourceId, points } = body ?? {};
    if (typeof attempt !== 'string' || !ID.test(attempt) ||
        (sourceId !== 'seed' && (typeof sourceId !== 'string' || !ID.test(sourceId)))) {
      return { status: 400, error: 'invalid' };
    }
    let record = await read(attempt);
    if (!record) {
      const source = sourceId === 'seed' ? SEED : await read(sourceId);
      if (!source || source.owner === userId) return { status: 409, error: 'source' };
      const route = inspectLanternPath(points, source);
      if (!route) return { status: 422, error: 'path' };
      const entry = { ...route, id: attempt, owner: userId, created: Date.now() };
      const added = await redis.set(key(attempt), JSON.stringify(entry), { nx: true });
      record = added ? entry : await read(attempt);
    }
    if (!record || record.owner !== userId) return { status: 409, error: 'attempt' };
    await redis.zAdd(index, { member: attempt, score: record.created });
    return { status: 200, trace: visible(record) };
  }

  return { state, submit };
}
