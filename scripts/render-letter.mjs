// Render one Friday letter from a portal payload (client_portal_letter_data) for the Friday agent.
// Usage: node scripts/render-letter.mjs payload.json [week_of YYYY-MM-DD] > letter.json
// Prints {subject, html, text}. Reads nothing else and writes nothing to the repo.
import { readFileSync } from 'node:fs';
import { renderLetter } from '../public/portal/letter.js';

const [file, weekOf] = process.argv.slice(2);
if (!file) { console.error('usage: node scripts/render-letter.mjs payload.json [week_of]'); process.exit(2); }
const payload = JSON.parse(readFileSync(file, 'utf8'));
if (!payload?.home?.address) { console.error('not a portal payload'); process.exit(1); }
process.stdout.write(JSON.stringify(renderLetter(payload, { weekOf })));
