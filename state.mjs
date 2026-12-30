// What every member's phone checks while waiting. Kept 3 seconds so that 500 phones do not overload it.
import { json, session, publicState } from '../lib/core.mjs';
export default async () => json(publicState(await session()), 200, {
  'cache-control': 'public, max-age=0, must-revalidate', 'netlify-cdn-cache-control': 'public, max-age=3, stale-while-revalidate=5'
});
export const config = { path: '/state' };
