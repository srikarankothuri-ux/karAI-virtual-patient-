/**
 * Generates the two HeyGen clips KarAI uses for its zero-cost video avatar:
 *   public/avatar/idle.mp4     – silent, listening loop
 *   public/avatar/talking.mp4  – speaking loop (audio is muted in the app; OpenAI TTS is the real voice)
 *
 * Usage:  npx tsx scripts/heygen-clips.ts [avatarId]
 * Needs HEYGEN_API_KEY in .env. Uses HeyGen API credits once; playback afterwards is free.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadLocalEnv } from '../server/devEnv.js';

loadLocalEnv();
const API = 'https://api.heygen.com';
const key = process.env.HEYGEN_API_KEY?.trim();
const avatarId = process.argv[2] ?? process.env.HEYGEN_AVATAR_ID ?? '158c719b53714ea0be271085ecaa618e';
const outDir = path.join(process.cwd(), 'public', 'avatar');

if (!key) {
  console.error('HEYGEN_API_KEY is missing. Add it to .env and re-run.');
  process.exit(1);
}

async function heygen<T>(method: 'GET' | 'POST', route: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${route}`, {
    method,
    headers: { 'X-Api-Key': key!, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${route} → ${res.status}: ${text.slice(0, 400)}`);
  return JSON.parse(text) as T;
}

type Character = { type: 'avatar'; avatar_id: string; avatar_style: 'normal' } | { type: 'talking_photo'; talking_photo_id: string };

async function resolveCharacter(): Promise<Character> {
  const list = await heygen<{ data: { avatars?: Array<{ avatar_id: string; avatar_name?: string }>; talking_photos?: Array<{ talking_photo_id: string; talking_photo_name?: string }> } }>('GET', '/v2/avatars');
  const avatar = list.data.avatars?.find((a) => a.avatar_id === avatarId);
  if (avatar) {
    console.log(`Found avatar "${avatar.avatar_name ?? avatarId}" (studio avatar).`);
    return { type: 'avatar', avatar_id: avatarId, avatar_style: 'normal' };
  }
  const photo = list.data.talking_photos?.find((p) => p.talking_photo_id === avatarId);
  if (photo) {
    console.log(`Found photo avatar "${photo.talking_photo_name ?? avatarId}".`);
    return { type: 'talking_photo', talking_photo_id: avatarId };
  }
  console.warn(`Avatar ${avatarId} not in /v2/avatars list – trying it as a studio avatar anyway.`);
  return { type: 'avatar', avatar_id: avatarId, avatar_style: 'normal' };
}

async function pickVoice(): Promise<string> {
  const { data } = await heygen<{ data: { voices: Array<{ voice_id: string; language?: string; gender?: string; name?: string }> } }>('GET', '/v2/voices');
  const english = data.voices.filter((v) => /english/i.test(v.language ?? ''));
  const pick =
    english.find((v) => /male/i.test(v.gender ?? '') && !/female/i.test(v.gender ?? '') && /brit|uk|london/i.test(v.name ?? '')) ??
    english.find((v) => /^male$/i.test(v.gender ?? '')) ??
    english[0] ??
    data.voices[0];
  if (!pick) throw new Error('No HeyGen voices available on this account.');
  console.log(`Using voice "${pick.name}" (${pick.voice_id}) – muted in the app, only drives mouth movement.`);
  return pick.voice_id;
}

async function generate(character: Character, voice: Record<string, unknown>, label: string): Promise<string> {
  const res = await heygen<{ data: { video_id: string } }>('POST', '/v2/video/generate', {
    caption: false,
    dimension: { width: 1280, height: 720 },
    video_inputs: [{ character, voice, background: { type: 'color', value: '#0a0a0c' } }],
  });
  console.log(`Submitted ${label}: video_id ${res.data.video_id}`);
  return res.data.video_id;
}

async function waitFor(videoId: string, label: string): Promise<string> {
  const started = Date.now();
  for (;;) {
    const { data } = await heygen<{ data: { status: string; video_url?: string; error?: unknown } }>('GET', `/v1/video_status.get?video_id=${videoId}`);
    if (data.status === 'completed' && data.video_url) return data.video_url;
    if (data.status === 'failed') throw new Error(`${label} failed: ${JSON.stringify(data.error)}`);
    if (Date.now() - started > 25 * 60_000) throw new Error(`${label} timed out after 25 minutes (id ${videoId}).`);
    console.log(`  ${label}: ${data.status} (${Math.round((Date.now() - started) / 1000)}s)`);
    await new Promise((r) => setTimeout(r, 15_000));
  }
}

async function download(url: string, file: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, file), Buffer.from(await res.arrayBuffer()));
  console.log(`Saved public/avatar/${file} (${(fs.statSync(path.join(outDir, file)).size / 1e6).toFixed(1)} MB)`);
}

const character = await resolveCharacter();
const voiceId = await pickVoice();

const idleId = await generate(character, { type: 'silence', duration: 8 }, 'idle clip');
const talkingId = await generate(
  character,
  {
    type: 'text',
    voice_id: voiceId,
    input_text:
      "It started this morning, just a dull ache around the middle. Then it moved, and now it's sore most of the time. I've not really been able to eat anything, to be honest, and I just want to know what's going on.",
  },
  'talking clip',
);

const [idleUrl, talkingUrl] = await Promise.all([waitFor(idleId, 'idle clip'), waitFor(talkingId, 'talking clip')]);
await download(idleUrl, 'idle.mp4');
await download(talkingUrl, 'talking.mp4');
console.log('\nDone. Refresh KarAI – the patient now uses your HeyGen avatar video.');
