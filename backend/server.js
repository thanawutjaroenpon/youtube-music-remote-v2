import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import open from 'open';
import { WebSocketServer, WebSocket } from 'ws';
import yts from 'yt-search';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || 'localhost';
const AUTH_PASSWORD = 'Ktnchv0901715934';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const validTokens = new Map(); // token -> { createdAt }
let shuttingDown = false;

app.use(cors({
  origin: true,
  credentials: false,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json());

// ── Auth middleware (เมื่อตั้ง AUTH_PASSWORD แล้ว) ──
function authMiddleware(req, res, next) {
  if (!AUTH_PASSWORD) return next();
  if (req.path === '/auth/login' || req.path === '/health') return next();
  const auth = req.headers.authorization;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : '';
  const data = validTokens.get(token);
  if (!data) return res.status(401).json({ message: 'Unauthorized' });
  if (Date.now() - data.createdAt > TOKEN_TTL_MS) {
    validTokens.delete(token);
    return res.status(401).json({ message: 'Token expired' });
  }
  next();
}
app.use('/api', authMiddleware);

// ── Shared state ──

let playerWs = null;

const state = {
  queue: [],
  currentIndex: -1,
  currentSong: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 80,
};

// ── Serve player page ──

app.get('/player', (_req, res) => {
  res.sendFile(join(__dirname, 'player.html'));
});

// ── REST API ──

app.post('/api/auth/login', (req, res) => {
  const password = String(req.body?.password ?? '').trim();
  if (!AUTH_PASSWORD) {
    return res.json({ token: 'dev-no-auth', ok: true });
  }
  if (password !== AUTH_PASSWORD) {
    return res.status(401).json({ message: 'Invalid password' });
  }
  const token = randomBytes(32).toString('hex');
  validTokens.set(token, { createdAt: Date.now() });
  res.json({ token, ok: true });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    port: PORT,
    playerConnected: playerWs?.readyState === WebSocket.OPEN,
  });
});

app.get('/api/status', (_req, res) => {
  res.json({
    ...state,
    playerConnected: playerWs?.readyState === WebSocket.OPEN,
  });
});

const SEARCH_LIMIT = 50; // คืนมากสุด 50 เพลง ต่อครั้ง (เล่นเป็นเพลลิสไหลต่อกันได้)

app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ message: 'Missing query q' });
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || SEARCH_LIMIT));
  try {
    const r = await yts.search(q);
    const items = (r.videos || []).slice(0, limit).map((v) => ({
      id: v.videoId,
      title: v.title,
      artist: v.author?.name || 'Unknown',
      duration: v.timestamp || '',
      thumbnail: v.thumbnail,
    }));
    res.json({ results: items });
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ message: 'Search failed' });
  }
});

app.post('/api/play', (req, res) => {
  const { song, queue: q } = req.body || {};
  if (!song?.id) return res.status(400).json({ message: 'Missing song' });

  state.queue = q || [song];
  state.currentIndex = state.queue.findIndex((s) => s.id === song.id);
  if (state.currentIndex === -1) state.currentIndex = 0;
  state.currentSong = song;
  state.isPlaying = true;
  state.currentTime = 0;
  state.duration = 0;

  toPlayer({ type: 'play', videoId: song.id, song });
  res.json({ ok: true, state });
});

app.post('/api/control', (req, res) => {
  const action = String(req.body?.action || '');
  switch (action) {
    case 'pause':
      toPlayer({ type: 'pause' });
      state.isPlaying = false;
      break;
    case 'resume':
      toPlayer({ type: 'resume' });
      state.isPlaying = true;
      break;
    case 'next':
      playNext();
      break;
    case 'prev':
      playPrev();
      break;
    default:
      return res.status(400).json({ message: 'Unknown action' });
  }
  res.json({ ok: true, state });
});

app.post('/api/seek', (req, res) => {
  const time = Number(req.body?.time || 0);
  toPlayer({ type: 'seek', time });
  state.currentTime = time;
  res.json({ ok: true });
});

app.post('/api/volume', (req, res) => {
  const vol = Math.min(100, Math.max(0, Number(req.body?.volume ?? 80)));
  toPlayer({ type: 'volume', value: vol });
  state.volume = vol;
  res.json({ ok: true });
});

// ── Serve frontend build (สำหรับ deploy ขึ้น subdomain) ──
const publicDir = process.env.PUBLIC_DIR || join(__dirname, '..', 'frontend', 'dist', 'youtube-music-remote', 'browser');
if (existsSync(publicDir)) {
  app.use(express.static(publicDir));
  app.get(/^(?!\/api|\/player).*/, (_req, res) => {
    res.sendFile(join(publicDir, 'index.html'));
  });
}

// ── Helpers ──

function playNext() {
  const { queue, currentIndex } = state;
  if (currentIndex < queue.length - 1) {
    state.currentIndex++;
    state.currentSong = queue[state.currentIndex];
    state.currentTime = 0;
    state.duration = 0;
    state.isPlaying = true;
    toPlayer({ type: 'play', videoId: state.currentSong.id, song: state.currentSong });
  } else {
    state.isPlaying = false;
  }
}

function playPrev() {
  if (state.currentTime > 3) {
    toPlayer({ type: 'seek', time: 0 });
    state.currentTime = 0;
    return;
  }
  if (state.currentIndex > 0) {
    state.currentIndex--;
    state.currentSong = state.queue[state.currentIndex];
    state.currentTime = 0;
    state.duration = 0;
    state.isPlaying = true;
    toPlayer({ type: 'play', videoId: state.currentSong.id, song: state.currentSong });
  }
}

function toPlayer(msg) {
  if (playerWs?.readyState === WebSocket.OPEN) {
    playerWs.send(JSON.stringify(msg));
  }
}

// ── WebSocket (player page) ──

wss.on('connection', (ws) => {
  console.log('Player page connected');
  playerWs = ws;

  ws.send(JSON.stringify({ type: 'volume', value: state.volume }));

  if (state.currentSong) {
    ws.send(JSON.stringify({
      type: 'play',
      videoId: state.currentSong.id,
      song: state.currentSong,
    }));
  }

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'state') {
        state.isPlaying = msg.isPlaying;
        state.currentTime = msg.currentTime || 0;
        state.duration = msg.duration || 0;
      } else if (msg.type === 'ended') {
        playNext();
      }
    } catch {}
  });

  ws.on('close', () => {
    console.log('Player page disconnected');
    if (playerWs === ws) playerWs = null;
  });
});

// ── Start ──

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('');
    console.error(`  Port ${PORT} is already in use.`);
    console.error(`  Stop the old server first: lsof -nP -iTCP:${PORT} -sTCP:LISTEN`);
    console.error(`  Then kill the shown PID: kill <PID>`);
    console.error(`  Or run this server on another port: PORT=3001 npm run dev`);
    console.error('');
    process.exit(1);
  }

  console.error('Server failed to start:', err);
  process.exit(1);
});

process.on('SIGINT', () => {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log('\n  Shutting down backend...');
  for (const client of wss.clients) {
    client.terminate();
  }
  wss.close(() => {
    server.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 1000).unref();
});

server.listen(PORT, HOST, async () => {
  const playerUrl = `http://${HOST}:${PORT}/player`;
  const apiUrl = `http://${HOST}:${PORT}/api`;

  console.log('');
  console.log('  YT Music Remote — Backend');
  console.log(`  Player  : ${playerUrl}`);
  console.log(`  API     : ${apiUrl}`);
  if (HOST === 'localhost' || HOST === '127.0.0.1') {
    console.log(`  LAN     : set HOST=0.0.0.0 to allow phones on the same Wi-Fi`);
  }
  console.log('');

  try {
    await open(playerUrl);
    console.log('  Player page opened in default browser');
  } catch {}
});
