'use strict';

const HIVESIGNER_API = 'https://hivesigner.com';

/**
 * Verifies a HiveSigner access token by calling hivesigner.com/api/me.
 * Returns { username } on success, throws on failure.
 */
async function verifyHivesignerToken(accessToken) {
  let response;
  try {
    response = await fetch(`${HIVESIGNER_API}/api/me`, {
      headers: { Authorization: accessToken },
    });
  } catch (err) {
    const e = new Error('Could not reach HiveSigner');
    e.code = 'HIVESIGNER_UNREACHABLE';
    throw e;
  }

  if (response.status === 401 || response.status === 403) {
    const e = new Error('Invalid or expired HiveSigner token');
    e.code = 'INVALID_TOKEN';
    throw e;
  }

  if (!response.ok) {
    const e = new Error(`HiveSigner returned ${response.status}`);
    e.code = 'HIVESIGNER_ERROR';
    throw e;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    const e = new Error('Invalid response from HiveSigner');
    e.code = 'HIVESIGNER_ERROR';
    throw e;
  }

  // HiveSigner /api/me returns { user: "username" } or { _id: "username", name: "username" }
  const username = data?.user || data?.name || data?._id;

  if (!username || typeof username !== 'string') {
    const e = new Error('Could not extract username from HiveSigner response');
    e.code = 'HIVESIGNER_ERROR';
    throw e;
  }

  return { username: username.toLowerCase() };
}

module.exports = { verifyHivesignerToken };
