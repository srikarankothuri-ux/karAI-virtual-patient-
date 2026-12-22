import fs from 'node:fs';
import path from 'node:path';

/**
 * Local-development environment loader (never used in production).
 * Precedence: real process env > .env.local > .env > legacy api_keys.js.
 */
export function loadLocalEnv(root: string = process.cwd()): void {
  for (const file of ['.env.local', '.env']) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) continue;
    for (const rawLine of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  }

  const legacy = path.join(root, 'api_keys.js');
  if ((!process.env.OPENAI_API_KEY || !process.env.LIVEAVATAR_API_KEY) && fs.existsSync(legacy)) {
    const text = fs.readFileSync(legacy, 'utf8');
    const openai = text.match(/OPENAI_API_KEY\s*=\s*["']([^"']+)["']/);
    const avatar = text.match(/LIVEAVATAR_API_KEY\s*=\s*["']([^"']+)["']/);
    if (!process.env.OPENAI_API_KEY && openai?.[1]) process.env.OPENAI_API_KEY = openai[1];
    if (!process.env.LIVEAVATAR_API_KEY && avatar?.[1]) process.env.LIVEAVATAR_API_KEY = avatar[1];
  }
}
