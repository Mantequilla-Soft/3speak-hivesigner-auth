'use strict';

// Must set JWT_SECRET before requiring the app
process.env.JWT_SECRET = 'test-secret-do-not-use-in-production';
process.env.PORT = '3099';

const request = require('supertest');
const jwt = require('jsonwebtoken');

// Mock the hivesigner module so tests never hit the real API
jest.mock('../src/hivesigner', () => ({
  verifyHivesignerToken: jest.fn(),
}));

const { verifyHivesignerToken } = require('../src/hivesigner');
const app = require('../src/server');

const JWT_SECRET = process.env.JWT_SECRET;

// ─── Health check ─────────────────────────────────────────────────────────────

describe('GET /health', () => {
  it('returns 200 with ok:true', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe('3speak-hivesigner-auth');
  });
});

// ─── POST /api/verify — input validation ──────────────────────────────────────

describe('POST /api/verify — bad input', () => {
  it('returns 400 when access_token is missing', async () => {
    const res = await request(app).post('/api/verify').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/access_token/i);
  });

  it('returns 400 when access_token is an empty string', async () => {
    const res = await request(app).post('/api/verify').send({ access_token: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/access_token/i);
  });

  it('returns 400 when access_token is not a string', async () => {
    const res = await request(app).post('/api/verify').send({ access_token: 12345 });
    expect(res.status).toBe(400);
  });
});

// ─── POST /api/verify — HiveSigner error cases ────────────────────────────────

describe('POST /api/verify — HiveSigner errors', () => {
  it('returns 401 when HiveSigner token is invalid/expired', async () => {
    const err = new Error('Invalid or expired HiveSigner token');
    err.code = 'INVALID_TOKEN';
    verifyHivesignerToken.mockRejectedValueOnce(err);

    const res = await request(app)
      .post('/api/verify')
      .send({ access_token: 'bad-token' });

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/invalid/i);
  });

  it('returns 502 when HiveSigner is unreachable', async () => {
    const err = new Error('Could not reach HiveSigner');
    err.code = 'HIVESIGNER_UNREACHABLE';
    verifyHivesignerToken.mockRejectedValueOnce(err);

    const res = await request(app)
      .post('/api/verify')
      .send({ access_token: 'some-token' });

    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/reach/i);
  });
});

// ─── POST /api/verify — success ───────────────────────────────────────────────

describe('POST /api/verify — success', () => {
  it('returns a valid JWT and username on good token', async () => {
    verifyHivesignerToken.mockResolvedValueOnce({ username: 'alice' });

    const res = await request(app)
      .post('/api/verify')
      .send({ access_token: 'valid-hivesigner-token' });

    expect(res.status).toBe(200);
    expect(res.body.username).toBe('alice');
    expect(res.body.expires_in).toBe(3600);
    expect(typeof res.body.jwt).toBe('string');
  });

  it('issued JWT contains correct username and provider claims', async () => {
    verifyHivesignerToken.mockResolvedValueOnce({ username: 'bob' });

    const res = await request(app)
      .post('/api/verify')
      .send({ access_token: 'valid-token' });

    const decoded = jwt.verify(res.body.jwt, JWT_SECRET);
    expect(decoded.username).toBe('bob');
    expect(decoded.provider).toBe('hivesigner');
  });

  it('issued JWT expires within the configured window', async () => {
    verifyHivesignerToken.mockResolvedValueOnce({ username: 'charlie' });

    const before = Math.floor(Date.now() / 1000);
    const res = await request(app)
      .post('/api/verify')
      .send({ access_token: 'valid-token' });
    const after = Math.floor(Date.now() / 1000);

    const decoded = jwt.verify(res.body.jwt, JWT_SECRET);
    expect(decoded.exp).toBeGreaterThanOrEqual(before + 3600);
    expect(decoded.exp).toBeLessThanOrEqual(after + 3600 + 1);
  });

  it('JWT cannot be verified with a wrong secret', async () => {
    verifyHivesignerToken.mockResolvedValueOnce({ username: 'dave' });

    const res = await request(app)
      .post('/api/verify')
      .send({ access_token: 'valid-token' });

    expect(() => jwt.verify(res.body.jwt, 'wrong-secret')).toThrow();
  });

  it('trims whitespace from the access_token before sending to HiveSigner', async () => {
    verifyHivesignerToken.mockResolvedValueOnce({ username: 'eve' });

    const res = await request(app)
      .post('/api/verify')
      .send({ access_token: '  valid-token-with-spaces  ' });

    expect(res.status).toBe(200);
    expect(verifyHivesignerToken).toHaveBeenCalledWith('valid-token-with-spaces');
  });
});

// ─── 404 catch-all ────────────────────────────────────────────────────────────

describe('Unknown routes', () => {
  it('returns 404 for unknown paths', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
  });
});
