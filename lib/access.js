// Optional access code. Set ACCESS_CODE in the environment (e.g. on Render) so only
// people you give the code to can start lessons and spend your credits.
// If ACCESS_CODE is empty, there is no check (fine on your own computer).
import { timingSafeEqual } from 'node:crypto';

export function accessAllowed(given) {
  const code = process.env.ACCESS_CODE;
  if (!code) return true;
  const a = Buffer.from(String(given || '')), b = Buffer.from(code);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** For the /api routes: returns true, or sends 401 and returns false. */
export function checkAccess(req, res) {
  if (accessAllowed(req.headers['x-access-code'])) return true;
  res.statusCode = 401;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ error: 'access_code', message: 'Wrong or missing access code.' }));
  return false;
}
