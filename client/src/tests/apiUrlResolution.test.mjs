import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeApiBaseUrl, isPrivateLanHostname } from '../services/api.ts';
import { normalizeWebSocketUrl } from '../services/socket.ts';

test('1. isPrivateLanHostname detects RFC1918 private addresses', () => {
  assert.equal(isPrivateLanHostname('192.168.1.100'), true);
  assert.equal(isPrivateLanHostname('10.0.0.5'), true);
  assert.equal(isPrivateLanHostname('172.16.0.1'), true);
  assert.equal(isPrivateLanHostname('172.31.255.255'), true);
  assert.equal(isPrivateLanHostname('macbook.local'), true);

  // Must NOT classify public domains as LAN
  assert.equal(isPrivateLanHostname('laststep.vercel.app'), false);
  assert.equal(isPrivateLanHostname('mygame.netlify.app'), false);
  assert.equal(isPrivateLanHostname('api.onrender.com'), false);
  assert.equal(isPrivateLanHostname('localhost'), false);
  assert.equal(isPrivateLanHostname('127.0.0.1'), false);
});

test('2. Deployed public domain: avoids appending port 8001 or localhost to public domains', () => {
  const vercelLoc = {
    protocol: 'https:',
    hostname: 'laststep.vercel.app',
    origin: 'https://laststep.vercel.app',
  };

  // If no VITE_API_URL provided, must default to same-origin /api, NOT laststep.vercel.app:8001/api
  const resEmpty = normalizeApiBaseUrl('', vercelLoc);
  assert.equal(resEmpty, 'https://laststep.vercel.app/api');

  // If hardcoded localhost default exists in build, must NOT produce laststep.vercel.app:8001/api
  const resLocalhost = normalizeApiBaseUrl('http://localhost:8001/api', vercelLoc);
  assert.equal(resLocalhost, 'https://laststep.vercel.app/api');
});

test('3. Deployed public domain: respects configured remote backend HTTPS URL', () => {
  const vercelLoc = {
    protocol: 'https:',
    hostname: 'laststep.vercel.app',
    origin: 'https://laststep.vercel.app',
  };

  // Clean remote URL
  const res1 = normalizeApiBaseUrl('https://laststep-backend.railway.app/api', vercelLoc);
  assert.equal(res1, 'https://laststep-backend.railway.app/api');

  // Trailing slash cleanup
  const res2 = normalizeApiBaseUrl('https://laststep-backend.railway.app/api/', vercelLoc);
  assert.equal(res2, 'https://laststep-backend.railway.app/api');

  // Missing /api suffix automatically appended
  const res3 = normalizeApiBaseUrl('https://laststep-backend.railway.app', vercelLoc);
  assert.equal(res3, 'https://laststep-backend.railway.app/api');

  // Relative path /api
  const res4 = normalizeApiBaseUrl('/api', vercelLoc);
  assert.equal(res4, 'https://laststep.vercel.app/api');
});

test('4. Mixed Content Prevention: upgrades http: to https: when client is on https:', () => {
  const vercelLoc = {
    protocol: 'https:',
    hostname: 'laststep.vercel.app',
    origin: 'https://laststep.vercel.app',
  };

  // Remote backend configured with http: must be upgraded to https: to avoid browser block
  const res = normalizeApiBaseUrl('http://laststep-api.onrender.com/api', vercelLoc);
  assert.equal(res, 'https://laststep-api.onrender.com/api');
});

test('5. Private LAN testing: correctly rewrites localhost to client LAN IP', () => {
  const lanLoc = {
    protocol: 'http:',
    hostname: '192.168.1.150',
    origin: 'http://192.168.1.150:5173',
  };

  const res = normalizeApiBaseUrl('http://localhost:8001/api', lanLoc);
  assert.equal(res, 'http://192.168.1.150:8001/api');
});

test('6. Local development: preserves local port and protocol', () => {
  const localLoc = {
    protocol: 'http:',
    hostname: 'localhost',
    origin: 'http://localhost:5173',
  };

  const res1 = normalizeApiBaseUrl('http://localhost:8001/api', localLoc);
  assert.equal(res1, 'http://localhost:8001/api');

  const res2 = normalizeApiBaseUrl('http://localhost:8000/api', localLoc);
  assert.equal(res2, 'http://localhost:8000/api');
});

test('7. WebSocket URL resolution: converts protocols and handles deployed hosts', () => {
  const vercelLoc = {
    protocol: 'https:',
    hostname: 'laststep.vercel.app',
    host: 'laststep.vercel.app',
    origin: 'https://laststep.vercel.app',
  };

  // Remote backend
  const res1 = normalizeWebSocketUrl('wss://laststep-backend.railway.app/api/ws', vercelLoc);
  assert.equal(res1, 'wss://laststep-backend.railway.app/api/ws');

  // Remote backend specified as https:// URL converted to wss://
  const res2 = normalizeWebSocketUrl('https://laststep-backend.railway.app/api/ws', vercelLoc);
  assert.equal(res2, 'wss://laststep-backend.railway.app/api/ws');

  // Relative path /api/ws
  const res3 = normalizeWebSocketUrl('/api/ws', vercelLoc);
  assert.equal(res3, 'wss://laststep.vercel.app/api/ws');

  // Fallback on deployed domain
  const res4 = normalizeWebSocketUrl('', vercelLoc);
  assert.equal(res4, 'wss://laststep.vercel.app/api/ws');
});
