/**
 * Generates the two HeyGen clips KarAI uses for its zero-cost video avatar (HeyGen API v3):
 *   public/avatar/idle.mp4     – silent "listening" loop (driven by an uploaded silent audio track)
 *   public/avatar/talking.mp4  – speaking loop (muted in the app; OpenAI TTS is the real voice)
 *
 * Usage:  npx tsx scripts/heygen-clips.ts [avatarLookId]
 * Needs HEYGEN_API_KEY in .env. Uses HeyGen API credits once; playback afterwards is free.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadLocalEnv } from '../server/devEnv.js';

loadLocalEnv();
const API = 'https://api.heygen.com';
const key = process.env.HEYGEN_API_KEY?.trim();
const avatarId = process.argv[2] ?? process.env.HEYGEN_AVATAR_ID ?? 'c49f7d41f3d4a75297d4beb04ed5e6c8'; // "Edward Clarke"
const outDir = path.join(process.cwd(), 'public', 'avatar');

const TALKING_SCRIPT =
  "It started this morning, just a dull ache around the middle. Then it moved down to the side, and now it's sore most of the time. " +
  "I've not really been able to eat anything, to be honest. I just want to know what's going on, and whether it's something serious.";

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
  if (!res.ok) throw new Error(`${method} ${route} → ${res.status}: ${text.slice(0, 500)}`);
  return JSON.parse(text) as T;
}

/** 16-bit mono PCM WAV of pure silence. */
function silentWav(seconds: number, sampleRate = 24_000): Buffer {
  const dataBytes = seconds * sampleRate * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);
  return Buffer.concat([header, Buffer.alloc(dataBytes)]);
}

async function uploadSilence(seconds: number): Promise<string> {
  const form = new FormData();
  form.append('file', new Blob([silentWav(seconds)], { type: 'audio/wav' }), 'silence.wav');
  const res = await fetch(`${API}/v3/assets`, { method: 'POST', headers: { 'X-Api-Key': key! }, body: form });
  const text = await res.text();
  if (!res.ok) throw new Error(`POST /v3/assets → ${res.status}: ${text.slice(0, 500)}`);
  const json = JSON.parse(text) as { data?: { asset_id?: string; id?: string } };
  const assetId = json.data?.asset_id ?? json.data?.id;
  if (!assetId) throw new Error(`Asset upload returned no id: ${text.slice(0, 300)}`);
  console.log(`Uploaded ${seconds}s silent audio track (asset ${assetId}).`);
  return assetId;
}

const FALLBACK_MALE_VOICE_ID = '9252544abbc04ed48ecb2e7394cdf5f3'; // Braith - Evocative & Natural

async function resolveAvatar(): Promise<{ voiceId: string; name: string }> {
  const look = await heygen<{ data: { id: string; name: string; default_voice_id?: string | null; avatar_type: string } }>('GET', `/v3/avatars/looks/${avatarId}`);
  const voiceId = look.data.default_voice_id || FALLBACK_MALE_VOICE_ID;
  console.log(`Avatar: "${look.data.name}" (${look.data.avatar_type}), voice ${voiceId}.`);
  return { voiceId, name: look.data.name };
}

async function createVideo(audio: { script: string; voice_id: string } | { audio_asset_id: string }, title: string): Promise<string> {
  const res = await heygen<{ data: { video_id?: string; id?: string } }>('POST', '/v3/videos', {
    type: 'avatar',
    avatar_id: avatarId,
    title,
    resolution: '720p',
    aspect_ratio: '1:1',
    ...audio,
  });
  const videoId = res.data.video_id ?? res.data.id;
  if (!videoId) throw new Error(`No video id returned for ${title}`);
  console.log(`Submitted "${title}" → video ${videoId}`);
  return videoId;
}

async function waitFor(videoId: string, label: string): Promise<string> {
  const started = Date.now();
  for (;;) {
    const { data } = await heygen<{ data: Record<string, unknown> }>('GET', `/v3/videos/${videoId}`);
    const status = String(data.status ?? 'unknown');
    const url = (data.video_url ?? data.url ?? data.download_url) as string | undefined;
    if (status === 'completed' && url) return url;
    if (status === 'failed' || status === 'error') throw new Error(`${label} failed: ${JSON.stringify(data.error ?? data).slice(0, 400)}`);
    if (Date.now() - started > 30 * 60_000) throw new Error(`${label} timed out after 30 minutes (video ${videoId}).`);
    console.log(`  ${label}: ${status} (${Math.round((Date.now() - started) / 1000)}s)`);
    await new Promise((r) => setTimeout(r, 20_000));
  }
}

async function download(url: string, file: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, file);
  fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()));
  console.log(`Saved public/avatar/${file} (${(fs.statSync(target).size / 1e6).toFixed(1)} MB)`);
}

const { voiceId } = await resolveAvatar();
const silenceAsset = await uploadSilence(8);
const idleId = await createVideo({ audio_asset_id: silenceAsset }, 'KarAI patient – idle loop');
const talkingId = await createVideo({ script: TALKING_SCRIPT, voice_id: voiceId }, 'KarAI patient – talking loop');

const [idleUrl, talkingUrl] = await Promise.all([waitFor(idleId, 'idle clip'), waitFor(talkingId, 'talking clip')]);
await download(idleUrl, 'idle.mp4');
await download(talkingUrl, 'talking.mp4');
console.log('\nDone. Refresh KarAI – the patient now uses your HeyGen avatar video.');
