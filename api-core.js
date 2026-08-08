/* ════════════════════════════════════════════════════════════════
   Yaoundé Explorer — shared API core
   ▸ Used by server.js (local dev) and by api/*.js (Vercel functions)
   ▸ POST /api/register   — creates an account
   ▸ POST /api/login      — verifies credentials, issues a session token
   ▸ GET  /api/me         — returns the signed-in user (favorites + trip)
   ▸ POST /api/logout     — destroys the session token
   ▸ PUT  /api/favorites  — { placeId, saved } or { favorites: [...] }
   ▸ PUT  /api/trip       — { trip: [placeId, …] }
   ▸ GET  /api/reviews    — all reviews, or ?placeId=…
   ▸ POST /api/reviews    — { placeId, rating, text } upserts a review
   ▸ DELETE /api/reviews  — ?placeId=… removes the caller's own review

   Auth: send  Authorization: Bearer <token>  from /api/login|register.

   Storage: JSON files. Locally in data/; on Vercel in /tmp (ephemeral).
   ════════════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname);
const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp' : path.join(ROOT, 'data'));
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const REVIEWS_FILE = path.join(DATA_DIR, 'reviews.json');

/* ── tiny JSON file store ─────────────────────────────────────── */
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

const readUsers = () => readJson(USERS_FILE, []);
const readSessions = () => readJson(SESSIONS_FILE, {});
const readReviews = () => readJson(REVIEWS_FILE, []);

function hashPassword(password, salt) {
  return crypto.createHash('sha256').update(salt + '::' + password).digest('hex');
}

/* ── auth helpers ─────────────────────────────────────────────── */
const safe = (u) => ({
  id: u.id, name: u.name, email: u.email, createdAt: u.createdAt,
  favorites: u.favorites || [], trip: u.trip || [],
});
const publicReview = (r, users, viewerId) => ({
  id: r.id, placeId: r.placeId, rating: r.rating, text: r.text,
  userId: r.userId,
  userName: (users.find(u => u.id === r.userId) || {}).name || 'Traveller',
  createdAt: r.createdAt, mine: viewerId ? r.userId === viewerId : false,
});

function issueToken(userId) {
  const sessions = readSessions();
  const token = crypto.randomBytes(24).toString('hex');
  sessions[token] = userId;
  writeJson(SESSIONS_FILE, sessions);
  return token;
}
function userFromToken(token) {
  if (!token) return null;
  const uid = readSessions()[token];
  if (!uid) return null;
  return readUsers().find(u => u.id === uid) || null;
}
function bearerToken(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}
const writeUsers = (users) => writeJson(USERS_FILE, users);

/* ── API handlers ────────────────────────────────────────────── */
function handleRegister(body, res) {
  const name = (body.name || '').trim();
  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';

  if (name.length < 2) return json(res, 400, { error: 'name' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res, 400, { error: 'email' });
  if (password.length < 6) return json(res, 400, { error: 'password' });

  const users = readUsers();
  if (users.some(u => u.email === email)) return json(res, 409, { error: 'exists' });

  const user = {
    id: crypto.randomUUID(),
    name, email,
    salt: crypto.randomBytes(16).toString('hex'),
    hash: '',
    createdAt: new Date().toISOString(),
    favorites: [], trip: [],
  };
  user.hash = hashPassword(password, user.salt);
  users.push(user);
  writeUsers(users);
  json(res, 201, { token: issueToken(user.id), user: safe(user) });
}

function handleLogin(body, res) {
  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';
  const user = readUsers().find(u => u.email === email);
  if (!user || user.hash !== hashPassword(password, user.salt)) {
    return json(res, 401, { error: 'invalid' });
  }
  json(res, 200, { token: issueToken(user.id), user: safe(user) });
}

function handleMe(req, res) {
  const user = userFromToken(bearerToken(req));
  if (!user) return json(res, 401, { error: 'unauthorized' });
  json(res, 200, { user: safe(user) });
}

function handleFavorites(body, req, res) {
  const user = userFromToken(bearerToken(req));
  if (!user) return json(res, 401, { error: 'unauthorized' });

  const users = readUsers();
  const target = users.find(u => u.id === user.id);
  target.favorites = target.favorites || [];

  // full-list replace mode: { favorites: [placeId, …] }
  if (Array.isArray(body.favorites)) {
    target.favorites = body.favorites
      .filter(id => typeof id === 'string')
      .slice(0, 200);
    writeUsers(users);
    return json(res, 200, { favorites: target.favorites });
  }

  const placeId = String(body.placeId || '');
  if (!placeId) return json(res, 400, { error: 'placeId' });
  const idx = target.favorites.indexOf(placeId);
  if (body.saved && idx === -1) target.favorites.push(placeId);
  if (!body.saved && idx !== -1) target.favorites.splice(idx, 1);
  writeUsers(users);
  json(res, 200, { favorites: target.favorites });
}

function handleLogout(req, res) {
  const token = bearerToken(req);
  if (!token) return json(res, 401, { error: 'unauthorized' });
  const sessions = readSessions();
  if (sessions[token]) {
    delete sessions[token];
    writeJson(SESSIONS_FILE, sessions);
  }
  json(res, 200, { ok: true });
}

function handleTrip(body, req, res) {
  const user = userFromToken(bearerToken(req));
  if (!user) return json(res, 401, { error: 'unauthorized' });
  const trip = Array.isArray(body.trip)
    ? body.trip.filter(id => typeof id === 'string').slice(0, 40)
    : [];
  const users = readUsers();
  const target = users.find(u => u.id === user.id);
  target.trip = trip;
  writeUsers(users);
  json(res, 200, { trip: target.trip });
}

function handleGetReviews(req, res, url) {
  const users = readUsers();
  const viewer = userFromToken(bearerToken(req));
  const placeId = url.searchParams.get('placeId');
  let list = readReviews();
  if (placeId) list = list.filter(r => r.placeId === placeId);
  list = [...list]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(r => publicReview(r, users, viewer && viewer.id));
  json(res, 200, { reviews: list });
}

function handlePostReview(body, req, res) {
  const user = userFromToken(bearerToken(req));
  if (!user) return json(res, 401, { error: 'unauthorized' });
  const placeId = String(body.placeId || '');
  const rating = Math.round(Number(body.rating));
  const text = String(body.text || '').trim();

  if (!placeId) return json(res, 400, { error: 'placeId' });
  if (!(rating >= 1 && rating <= 5)) return json(res, 400, { error: 'rating' });
  if (text.length < 2 || text.length > 1000) return json(res, 400, { error: 'text' });

  const reviews = readReviews();
  let review = reviews.find(r => r.placeId === placeId && r.userId === user.id);
  let created = false;
  if (review) {
    review.rating = rating;
    review.text = text;
    review.updatedAt = new Date().toISOString();
  } else {
    review = {
      id: crypto.randomUUID(), placeId, userId: user.id,
      rating, text, createdAt: new Date().toISOString(),
    };
    reviews.push(review);
    created = true;
  }
  writeJson(REVIEWS_FILE, reviews);

  const users = readUsers();
  const list = reviews
    .filter(r => r.placeId === placeId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(r => publicReview(r, users, user.id));
  json(res, created ? 201 : 200, { review: publicReview(review, users, user.id), reviews: list });
}

function handleDeleteReview(req, res, url) {
  const user = userFromToken(bearerToken(req));
  if (!user) return json(res, 401, { error: 'unauthorized' });
  const placeId = url.searchParams.get('placeId');
  if (!placeId) return json(res, 400, { error: 'placeId' });

  const reviews = readReviews();
  const next = reviews.filter(r => !(r.placeId === placeId && r.userId === user.id));
  writeJson(REVIEWS_FILE, next);

  const users = readUsers();
  const list = next
    .filter(r => r.placeId === placeId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(r => publicReview(r, users, user.id));
  json(res, 200, { reviews: list });
}

/* ── helpers ─────────────────────────────────────────────────── */
function json(res, code, data) {
  const payload = JSON.stringify(data);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(payload);
}

async function readBody(req) {
  // Vercel's Node runtime pre-parses JSON bodies into req.body
  if (req.body !== undefined && req.body !== null) return req.body;
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); }
      catch (e) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

async function route(method, url, req, res) {
  const parsed = new URL(url, `http://${req.headers.host || 'localhost'}`);
  const { pathname } = parsed;

  if (pathname === '/api/register' && method === 'POST') return handleRegister(await readBody(req), res);
  if (pathname === '/api/login' && method === 'POST') return handleLogin(await readBody(req), res);
  if (pathname === '/api/me' && method === 'GET') return handleMe(req, res);
  if (pathname === '/api/logout' && method === 'POST') return handleLogout(req, res);
  if (pathname === '/api/favorites' && method === 'PUT') return handleFavorites(await readBody(req), req, res);
  if (pathname === '/api/trip' && method === 'PUT') return handleTrip(await readBody(req), req, res);
  if (pathname === '/api/reviews' && method === 'GET') return handleGetReviews(req, res, parsed);
  if (pathname === '/api/reviews' && method === 'POST') return handlePostReview(await readBody(req), req, res);
  if (pathname === '/api/reviews' && method === 'DELETE') return handleDeleteReview(req, res, parsed);
  if (pathname.startsWith('/api/')) return json(res, 404, { error: 'unknown_endpoint' });

  return json(res, 404, { error: 'not_found' });
}

module.exports = { route };
