// Room layouts in a URL hash. Same JSON shape as Export, base64url-encoded.
// No backend: the link is the file.

const MAX_TOKEN_LENGTH = 100_000;

export function encodeLayout(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeLayout(token) {
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    throw new Error('invalid room link');
  }
  if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new Error('invalid room link');
  const pad = token.length % 4 === 0 ? '' : '='.repeat(4 - (token.length % 4));
  let binary;
  try {
    binary = atob(token.replace(/-/g, '+').replace(/_/g, '/') + pad);
  } catch {
    throw new Error('invalid room link');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('invalid room link');
  }
}
