# 3speak-hivesigner-auth

Lightweight auth service that bridges HiveSigner OAuth tokens into 3speak JWTs.

HiveSigner cannot sign arbitrary messages (only Hive transactions), so services
that need proof of account ownership (like the 3speak scheduler) cannot use the
standard challenge-response flow for HiveSigner users. This service solves that
by verifying a HiveSigner access token against `hivesigner.com/api/me` and
issuing a short-lived JWT that downstream services can verify with a shared secret.

## How it works

```
User (HiveSigner) → POST /api/verify {access_token}
                  → service calls hivesigner.com/api/me to confirm identity
                  → returns signed JWT {username, provider: "hivesigner"}
                  → downstream service (checker) verifies JWT with shared secret
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Health check |
| `POST` | `/api/verify` | Exchange HiveSigner token for 3speak JWT |

### POST /api/verify

**Request**
```json
{ "access_token": "<hivesigner_oauth_token>" }
```

**Response (200)**
```json
{
  "jwt": "<signed_jwt>",
  "username": "alice",
  "expires_in": 3600
}
```

**Error responses**

| Status | Meaning |
|--------|---------|
| `400` | `access_token` missing or not a string |
| `401` | Token rejected by HiveSigner (invalid or expired) |
| `502` | Could not reach HiveSigner |

## Setup

```bash
git clone https://github.com/Mantequilla-Soft/3speak-hivesigner-auth.git
cd 3speak-hivesigner-auth
npm install
cp .env.example .env
# edit .env — see below
```

## Environment variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `JWT_SECRET` | **yes** | — | Secret used to sign JWTs. Must match the checker's secret. |
| `PORT` | no | `3010` | Port to listen on |
| `JWT_EXPIRY_SECONDS` | no | `3600` | JWT lifetime in seconds |
| `ALLOWED_ORIGINS` | no | `*` | Comma-separated CORS origins |

Generate a secure secret:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

## Running

```bash
# Production
npm start

# Development (auto-restarts on file change, Node 18+)
npm run dev

# With PM2
pm2 start src/server.js --name 3speak-hivesigner-auth
```

## Tests

```bash
npm test
```

All tests mock the HiveSigner API — no network calls, no real tokens needed.

## Deployment (VPS)

```bash
git clone https://github.com/Mantequilla-Soft/3speak-hivesigner-auth.git /opt/3speak-hivesigner-auth
cd /opt/3speak-hivesigner-auth
npm install --omit=dev
cp .env.example .env && nano .env
pm2 start src/server.js --name 3speak-hivesigner-auth
pm2 save
```

Quick smoke test after deploy:
```bash
# Health
curl https://your-domain/health

# Live token test (grab access_token from browser localStorage.hivesignerToken)
curl -X POST https://your-domain/api/verify \
  -H "Content-Type: application/json" \
  -d '{"access_token": "<token>"}'
```

## Integration

The JWT issued by this service is verified by the 3speak checker using the shared
`JWT_SECRET`. Downstream services accept either the traditional posting-key
signature or a `hivesigner_jwt` field in the request body.
