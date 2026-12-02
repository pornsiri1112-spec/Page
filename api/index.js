// Single Vercel serverless function; vercel.json rewrites every /api/* request here.
import { handle } from '../server/routes.js';

export default function handler(req, res) {
  return handle(req, res);
}
