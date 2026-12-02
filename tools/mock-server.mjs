// Fake CouchNite extension: same API (docs/API.md), made-up library.
// Also serves ../tv so the TV app can be opened at http://localhost:7380/.
// Usage: node tools/mock-server.mjs   (pairing code is printed here)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 7380);
const TV_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tv');

const words1 = ['Ecos', 'Lâmina', 'Coroa', 'Maré', 'Vento', 'Forja', 'Neon', 'Raízes', 'Órbita', 'Faróis', 'Areia', 'Cinza'];
const words2 = ['do Norte', 'Partida', 'de Ferro', 'Silenciosa', 'Infinita', 'do Abismo', 'Perdida', 'Selvagem', 'Celeste', 'Quebrada'];
const platforms = ['PC (Windows)', 'PC (Windows)', 'PC (Windows)', 'Nintendo Switch', 'PlayStation 2'];
const sources = ['Steam', 'Steam', 'Epic', 'GOG', 'Ubisoft Connect', null];
const genres = ['Ação', 'Aventura', 'RPG', 'Estratégia', 'Corrida', 'Plataforma', 'Puzzle', 'Simulação', 'Roguelike', 'Tiro'];
const statuses = ['Não jogado', 'Jogando', 'Zerado', 'Abandonado', 'Planejado'];

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(rnd() * list.length)];
const now = Date.now();

const games = Array.from({ length: 64 }, (_, i) => {
  const id = crypto.createHash('md5').update('game' + i).digest('hex').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
  const played = rnd() > 0.35;
  const hue = Math.floor(rnd() * 360);
  return {
    id,
    name: `${pick(words1)} ${pick(words2)}${rnd() > 0.8 ? ' ' + (2 + Math.floor(rnd() * 3)) : ''}`,
    hue,
    cover: i % 9 === 4 ? null : 'c' + hue,
    background: i % 5 === 2 ? null : 'b' + hue,
    icon: null,
    platforms: [pick(platforms)],
    genres: [pick(genres), pick(genres)].filter((g, k, a) => a.indexOf(g) === k),
    source: pick(sources),
    installed: rnd() > 0.4,
    favorite: rnd() > 0.8,
    hidden: false,
    lastActivity: played ? new Date(now - Math.floor(rnd() * 400) * 86400000).toISOString() : null,
    added: new Date(now - Math.floor(rnd() * 900) * 86400000).toISOString(),
    playtime: played ? Math.floor(rnd() * 200 * 3600) : 0,
    playCount: played ? Math.floor(rnd() * 80) : 0,
    completionStatus: pick(statuses),
    releaseYear: 1998 + Math.floor(rnd() * 28),
    series: i % 4 === 0 ? ['Saga ' + words1[i % 3]] : [],
    developers: ['Estúdio ' + (i % 5)],
    tags: []
  };
});
games.forEach((g) => (g.sortName = g.name));

const detail = (g) => ({
  ...g,
  description:
    `${g.name} é um jogo de ${g.genres.join(' e ').toLowerCase()} inventado para testar esta tela.\n\n` +
    'Explore regiões geradas, enfrente chefes e descubra segredos escondidos. ' +
    'Este texto é longo de propósito para testar a rolagem da descrição com o controle remoto. '.repeat(6),
  developers: ['Estúdio Fictício'],
  publishers: ['Distribuidora Exemplo'],
  features: ['Um jogador', 'Suporte a controle'],
  tags: [],
  categories: [],
  series: [],
  releaseDate: `${g.releaseYear}-03-14`,
  criticScore: 60 + Math.floor((g.hue % 40)),
  communityScore: null,
  userScore: null,
  isRunning: false,
  isLaunching: false
});

const devices = new Map(); // token -> name
const pending = new Map(); // requestId -> { code, name }
const subscribers = new Set();

function publish(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of subscribers) res.write(payload);
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function svg(kind, game) {
  const [w, h] = kind === 'cover' ? [600, 900] : [1920, 1080];
  const h2 = (game.hue + 60) % 360;
  const title = game.name.replace(/[<&>]/g, '');
  const text =
    kind === 'cover'
      ? `<text x="50%" y="78%" font-family="Segoe UI, Arial" font-size="56" font-weight="800" fill="#fff" text-anchor="middle">${title}</text>`
      : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${game.hue},70%,45%)"/><stop offset="1" stop-color="hsl(${h2},60%,18%)"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/>
<circle cx="${w * 0.7}" cy="${h * 0.3}" r="${w * 0.35}" fill="hsla(${h2},80%,70%,.18)"/>
<polygon points="${w * 0.1},${h} ${w * 0.45},${h * 0.45} ${w * 0.8},${h}" fill="rgba(0,0,0,.25)"/>${text}</svg>`;
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function serveStatic(req, res, pathname) {
  const file = path.normalize(path.join(TV_DIR, pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(TV_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    return res.end('not found');
  }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
  res.writeHead(200, { 'Content-Type': (types[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, 'http://x');
  const p = url.pathname.replace(/\/+$/, '');
  if (!p.startsWith('/api/')) return serveStatic(req, res, url.pathname);

  const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const token = bearer || url.searchParams.get('token');
  const authed = devices.has(token);

  if (p === '/api/info') {
    return json(res, 200, {
      app: 'playnite-webos', apiVersion: 1, version: '0.1.0-mock', name: 'PC-SIMULADO',
      playniteVersion: '10.x (mock)', playniteMode: 'Desktop', authenticated: authed,
      now: new Date().toISOString(),
      wake: authed ? [{ mac: '00:11:22:33:44:55', ip: '127.0.0.1', broadcast: '127.255.255.255', wifi: true }] : null,
      features: { launch: true, install: true, events: true, imageResize: true }
    });
  }
  if (p === '/api/pair/request' && req.method === 'POST') {
    const body = await readBody(req);
    const requestId = crypto.randomUUID().replace(/-/g, '');
    const code = String(Math.floor(1000 + Math.random() * 9000));
    pending.set(requestId, { code, name: body.deviceName || 'TV' });
    console.log(`\n>>> Pareamento pedido por "${body.deviceName}". CÓDIGO: ${code}\n`);
    return json(res, 200, { requestId, expiresInSeconds: 300 });
  }
  if (p === '/api/pair/confirm' && req.method === 'POST') {
    const body = await readBody(req);
    const entry = pending.get(body.requestId);
    if (!entry) return json(res, 404, { error: 'pairing_expired', message: 'O pedido de pareamento expirou. Comece de novo.' });
    if (entry.code !== String(body.code || '').trim()) return json(res, 403, { error: 'invalid_code', message: 'Código incorreto.' });
    pending.delete(body.requestId);
    const newToken = crypto.randomBytes(32).toString('hex');
    devices.set(newToken, entry.name);
    console.log(`>>> "${entry.name}" pareado.`);
    return json(res, 200, { token: newToken, deviceId: crypto.randomUUID(), name: 'PC-SIMULADO' });
  }
  if (!authed) return json(res, 401, { error: 'unauthorized', message: 'Dispositivo não pareado ou token inválido.' });

  if (p === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.write('retry: 3000\n: connected\n\n');
    subscribers.add(res);
    req.on('close', () => subscribers.delete(res));
    return;
  }
  if (p === '/api/status') return json(res, 200, { running: [] });
  if (p === '/api/games') {
    const items = games.map(({ hue, ...g }) => g);
    return json(res, 200, { total: items.length, items });
  }
  const m = p.match(/^\/api\/games\/([0-9a-f-]{36})(?:\/(cover|background|icon|launch|favorite|extras|achievements|screenshots|screenshot))?$/);
  const game = m && games.find((g) => g.id === m[1]);
  if (!game) return json(res, 404, { error: 'game_not_found', message: 'Jogo não encontrado.' });
  if (!m[2]) {
    const { hue, ...rest } = detail(game);
    return json(res, 200, rest);
  }
  if (m[2] === 'favorite' && req.method === 'POST') {
    const body = await readBody(req);
    game.favorite = typeof body.favorite === 'boolean' ? body.favorite : !game.favorite;
    publish('libraryUpdated', {});
    return json(res, 200, { ok: true, favorite: game.favorite });
  }
  if (m[2] === 'extras') {
    const played = game.playtime > 0;
    return json(res, 200, {
      howLongToBeat: { main: 8 * 3600, extra: 14 * 3600, completionist: 30 * 3600 },
      activity: played
        ? { sessions: 12, lastTwoWeeksSeconds: 7200, recent: Array.from({ length: 8 }, (_, k) => ({ date: new Date(now - k * 3 * 86400000).toISOString(), seconds: 1800 + k * 600 })) }
        : null,
      achievements: { unlocked: 7, total: 20, recent: [] },
      music: false,
      screenshots: true
    });
  }
  if (m[2] === 'achievements') {
    const items = Array.from({ length: 20 }, (_, k) => ({
      name: 'Conquista ' + (k + 1), description: 'Faça a coisa número ' + (k + 1), hidden: k === 19,
      icon: null, percent: 50 - k * 2, unlocked: k < 7, unlockedAt: null
    }));
    return json(res, 200, { items });
  }
  if (m[2] === 'screenshots') {
    const shot = (k) => 'http://' + req.headers.host + '/api/games/' + game.id + '/background?token=' + token + '&k=' + k;
    return json(res, 200, { items: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ index: k, url: shot(k) })) });
  }
  if (m[2] === 'screenshot') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    return res.end(svg('background', { ...game, hue: (game.hue + 40 * Number(url.searchParams.get('i') || 0)) % 360 }));
  }
  if (m[2] === 'launch' && req.method === 'POST') {
    const action = game.installed ? 'start' : 'install';
    console.log(`>>> ${action === 'start' ? 'ABRIR' : 'INSTALAR'}: ${game.name}`);
    publish(action === 'start' ? 'gameStarting' : 'gameInstalling', { id: game.id, name: game.name });
    if (action === 'start') {
      setTimeout(() => publish('gameStarted', { id: game.id, name: game.name }), 1500);
      setTimeout(() => {
        game.lastActivity = new Date().toISOString();
        game.playtime += 600;
        publish('gameStopped', { id: game.id, name: game.name, elapsedSeconds: 600 });
      }, 12000);
    }
    return json(res, 200, { ok: true, action });
  }
  if (!game[m[2]]) return json(res, 404, { error: 'no_image', message: 'Este jogo não tem essa imagem.' });
  res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' });
  return res.end(svg(m[2], game));
});

server.listen(PORT, () => {
  console.log(`Mock CouchNite em http://localhost:${PORT}  (app da TV: http://localhost:${PORT}/)`);
});
