// Prints fresh random secrets for .env / Vercel Environment Variables.
import crypto from 'node:crypto';
console.log(`SESSION_SECRET=${crypto.randomBytes(48).toString('base64url')}`);
console.log(`TOKEN_ENC_KEY=${crypto.randomBytes(32).toString('base64')}`);
console.log(`CRON_SECRET=${crypto.randomBytes(32).toString('base64url')}`);
