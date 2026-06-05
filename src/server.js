'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { verifyHivesignerToken } = require('./hivesigner');

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRY_SECONDS = parseInt(process.env.JWT_EXPIRY_SECONDS || '3600', 10);
const PORT = parseInt(process.env.PORT || '3010', 10);

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

if (!JWT_SECRET) {
  console.error('[FATAL] JWT_SECRET env var is required');
  process.exit(1);
}

const app = express();

app.use(express.json());

app.use(
  cors({
    origin: ALLOWED_ORIGINS.length ? ALLOWED_ORIGINS : '*',
    methods: ['GET', 'POST', 'OPTIONS'],
  })
);

// Rate limit: 30 verify requests per IP per 15 minutes
app.use(
  '/api/',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later' },
  })
);

// ─── Health check ─────────────────────────────────────────────────────────────

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: '3speak-hivesigner-auth' });
});

// ─── Verify HiveSigner token → issue 3speak JWT ───────────────────────────────

app.post('/api/verify', async (req, res) => {
  const { access_token } = req.body || {};

  if (!access_token || typeof access_token !== 'string' || access_token.trim() === '') {
    return res.status(400).json({ error: 'access_token is required' });
  }

  let username;
  try {
    ({ username } = await verifyHivesignerToken(access_token.trim()));
  } catch (err) {
    if (err.code === 'INVALID_TOKEN') {
      return res.status(401).json({ error: err.message });
    }
    if (err.code === 'HIVESIGNER_UNREACHABLE') {
      return res.status(502).json({ error: err.message });
    }
    console.error('[verify] Unexpected error:', err);
    return res.status(502).json({ error: 'HiveSigner verification failed' });
  }

  const token = jwt.sign(
    { username, provider: 'hivesigner' },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRY_SECONDS }
  );

  return res.json({
    jwt: token,
    username,
    expires_in: JWT_EXPIRY_SECONDS,
  });
});

// ─── 404 catch-all ────────────────────────────────────────────────────────────

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ─── Start ────────────────────────────────────────────────────────────────────

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`[3speak-hivesigner-auth] Listening on port ${PORT}`);
  });
}

module.exports = app;
