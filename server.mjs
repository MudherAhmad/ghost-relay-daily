import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import { createLantern } from './lantern-service.mjs';
import { createRelay } from './relay.mjs';

const TEST_SUBREDDIT = 'ghost_relay_daily_dev';
const MAX_BODY = 145_000;
const postUrl = (subreddit, id) =>
  'https://www.reddit.com/r/' + encodeURIComponent(subreddit) + '/comments/' + id.replace(/^t3_/, '') + '/';

async function readBody(req) {
  const pieces = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > MAX_BODY) return null;
    pieces.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(pieces).toString('utf8')); }
  catch { return null; }
}

async function dailyPost(subredditName, date, lantern) {
  const key = (lantern ? 'ghost-lantern-post:' : 'ghost-daily-post:') + date;
  const existing = await redis.get(key);
  if (existing) return postUrl(subredditName, existing);
  const lock = key + ':creating';
  const acquired = await redis.set(lock, '1', { nx: true, expiration: new Date(Date.now() + 120_000) });
  if (!acquired) return null;
  const saved = await redis.get(key);
  if (saved) return postUrl(subredditName, saved);
  const post = await reddit.submitCustomPost({
    subredditName,
    title: (lantern ? 'Ghost Relay | The Lantern | ' : 'Ghost Relay | ') + date + ' UTC',
    entry: lantern ? 'lantern' : 'default',
    postData: { date, ...(lantern ? { lantern: true } : {}) }
  });
  await redis.set(key, post.id);
  return postUrl(subredditName, post.id);
}

createServer(async (req, res) => {
  function json(status, value) {
    const body = JSON.stringify(value);
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(body)
    });
    res.end(body);
  }

  try {
    const { postId, postData, userId, subredditName } = context;
    if (req.url === '/api/relay' && (req.method === 'GET' || req.method === 'POST')) {
      const date = postData?.date;
      if (!postId || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T00:00:00Z"))) {
        return json(404, { error: 'edition' });
      }
      const relay = createRelay({ redis, postId, date, userId });
      if (req.method === 'GET') return json(200, await relay.state());
      const { status, ...result } = await relay.submit(await readBody(req));
      return json(status, result);
    }

    if (req.url === '/api/lantern' && (req.method === 'GET' || req.method === 'POST')) {
      if (!postId || postData?.lantern !== true) return json(404, { error: 'edition' });
      const lantern = createLantern({ redis, postId, userId });
      if (req.method === 'GET') return json(200, await lantern.state());
      const { status, ...result } = await lantern.submit(await readBody(req));
      return json(status, result);
    }

    const lanternMenu = req.url === '/internal/menu/create-lantern';
    const menu = lanternMenu || req.url === '/internal/menu/create-daily';
    const automatic = ['/internal/bootstrap', '/internal/scheduler/daily'].includes(req.url);
    if (req.method === 'POST' && subredditName && (menu || automatic)) {
      if (automatic && subredditName.toLowerCase() !== TEST_SUBREDDIT) return json(200, {});
      const url = await dailyPost(subredditName, new Date().toISOString().slice(0, 10), lanternMenu);
      if (url) console.log('Ghost Relay post: ' + url);
      return json(200, menu ? (url ? { navigateTo: url } : { showToast: 'Today’s post is being created. Try again shortly.' }) : {});
    }
    return json(404, { error: 'endpoint' });
  } catch (error) {
    console.error('Ghost Relay request failed', error);
    return json(500, { error: 'temporary', showToast: 'Ghost Relay is temporarily unavailable.' });
  }
}).listen(getServerPort());
