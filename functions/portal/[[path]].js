// Cloudflare Pages Function for /portal and everything under it. The portal's code is in /portal at the repo root.
import { handle } from '../../portal/server.js';

export const onRequest = (ctx) => handle(ctx);
