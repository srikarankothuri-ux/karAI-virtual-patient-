/**
 * Creates a brand-new synthetic clinical patient avatar in HeyGen via API v3 (`type: "prompt"`),
 * polls until generation finishes, saves the portrait preview, and prints the usable look ID.
 *
 * Usage: npx tsx scripts/create-heygen-avatar.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadLocalEnv } from '../server/devEnv.js';

loadLocalEnv();
const API = 'https://api.heygen.com';
const key = process.env.HEYGEN_API_KEY?.trim();

if (!key) {
  console.error('HEYGEN_API_KEY is missing in .env');
  process.exit(1);
}

const NAME = 'Edward Clarke';
const PROMPT =
  'Ultra-realistic cinematic medium close-up portrait (chest-up, eye-level camera, hands below frame) of a 42-year-old British man sitting upright on an examination bed in a modern NHS emergency department cubicle at night. Wearing a muted slate-blue hospital gown over a dark grey crew-neck t-shirt. Short natural brown hair, light stubble, realistic skin texture, subtle fatigue under his eyes. Calm, attentive, slightly uncomfortable expression with lips naturally closed and steady eye contact with the lens. Dim clinical lighting with soft cool-teal rim light from deeply blurred vital-sign monitors in a dark #0a0a0c hospital background, shallow depth of field, 85mm f/1.8 lens, photorealistic.';

async function heygen<T>(method: 'GET' | 'POST', route: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${route}`, {
    method,
    headers: { 'X-Api-Key': key!, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${route} → ${res.status}: ${text.slice(0, 600)}`);
  return JSON.parse(text) as T;
}

console.log(`Creating HeyGen AI avatar "${NAME}" via POST /v3/avatars...`);
const created = await heygen<{ data: Record<string, unknown> }>('POST', '/v3/avatars', {
  type: 'prompt',
  name: NAME,
  aspect_ratio: '1:1',
  prompt: PROMPT,
});

console.log('Create response:', JSON.stringify(created.data).slice(0, 500));

const avatarGroup = created.data.avatar_group as Record<string, unknown> | undefined;
const avatarItem = created.data.avatar_item as Record<string, unknown> | undefined;
const groupId = String(avatarGroup?.id ?? created.data.group_id ?? created.data.avatar_group_id ?? created.data.id ?? '');
const initialLookId = String(avatarItem?.id ?? created.data.look_id ?? created.data.id ?? '');

if (!groupId && !initialLookId) {
  throw new Error(`Unexpected response payload: ${JSON.stringify(created)}`);
}

const started = Date.now();
let finalLookId = '';
let previewUrl = '';

for (;;) {
  if (groupId) {
    try {
      const group = await heygen<{ data: { id: string; status?: string; preview_image_url?: string } }>('GET', `/v3/avatars/${groupId}`);
      const status = String(group.data.status ?? 'pending');
      console.log(`  group ${groupId}: ${status} (${Math.round((Date.now() - started) / 1000)}s)`);

      if (status === 'failed' || status === 'error') {
        throw new Error(`Avatar generation failed: ${JSON.stringify(group.data)}`);
      }

      const looks = await heygen<{ data: Array<{ id: string; status?: string; preview_image_url?: string }> }>('GET', `/v3/avatars/looks?group_id=${groupId}`);
      const readyLook = looks.data?.find((l) => l.status === 'completed') ?? (status === 'completed' ? looks.data?.[0] : undefined);
      if (readyLook) {
        finalLookId = readyLook.id;
        previewUrl = readyLook.preview_image_url ?? group.data.preview_image_url ?? '';
        break;
      }
    } catch (err) {
      // Might be a look id directly rather than group id
      if (initialLookId) {
        const look = await heygen<{ data: { id: string; status?: string; preview_image_url?: string } }>('GET', `/v3/avatars/looks/${initialLookId}`);
        const status = String(look.data.status ?? 'pending');
        console.log(`  look ${initialLookId}: ${status} (${Math.round((Date.now() - started) / 1000)}s)`);
        if (status === 'completed') {
          finalLookId = look.data.id;
          previewUrl = look.data.preview_image_url ?? '';
          break;
        }
        if (status === 'failed' || status === 'error') throw err;
      } else {
        throw err;
      }
    }
  }

  if (Date.now() - started > 15 * 60_000) {
    throw new Error('Timed out waiting for HeyGen avatar generation after 15 minutes.');
  }
  await new Promise((r) => setTimeout(r, 10_000));
}

console.log(`\nREADY_LOOK_ID=${finalLookId}`);

if (previewUrl) {
  const img = await fetch(previewUrl);
  if (img.ok) {
    const outPath = path.join(process.cwd(), 'public', 'edward_clarke_heygen.png');
    fs.writeFileSync(outPath, Buffer.from(await img.arrayBuffer()));
    console.log(`Saved preview image to ${outPath}`);
  }
}
