// Prints the settings phone notifications need. Run once: node server/scripts/generate-notification-keys.js
// Running it again makes new keys; phones pick those up the next time the app is opened.
const crypto = require('crypto');

const keys = crypto.createECDH('prime256v1');
keys.generateKeys();
// Pad: a private key with leading zero bytes would otherwise come out too short
const privateKey = Buffer.concat([Buffer.alloc(32), keys.getPrivateKey()]).subarray(-32);
const cronSecret = crypto.randomBytes(32).toString('hex');

console.log(`
Add these four to RENDER (Environment):

VAPID_PUBLIC_KEY=${keys.getPublicKey('base64url')}
VAPID_PRIVATE_KEY=${privateKey.toString('base64url')}
VAPID_EMAIL=https://align-track-ashy.vercel.app
CRON_SECRET=${cronSecret}

Add this one to VERCEL (Settings > Environment Variables):

CRON_SECRET=${cronSecret}

Keep these private: do not commit them or paste them in a chat.
`);
