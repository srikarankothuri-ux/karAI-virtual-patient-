import { LIMITS, models, RATE_LIMITS } from '../server/config.js';
import { HttpError } from '../server/errors.js';
import { createHandler, json } from '../server/http.js';
import { openaiRequest } from '../server/openai.js';
import { enforceDistributedRateLimit } from '../server/rateLimit.js';

const WHISPER_PROMPT = 'A clinical consultation between a doctor and a patient in an NHS emergency department.';

/** POST /api/transcribe – Whisper fallback STT with size/type validation. */
export const POST = createHandler('transcribe', async (req, ctx) => {
  await enforceDistributedRateLimit(`transcribe:${ctx.ip}`, RATE_LIMITS.transcribe);

  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > LIMITS.maxAudioBytes + 64 * 1024) throw new HttpError(413, 'payload_too_large', 'Audio clip is too large.');

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, 'invalid_request', 'Expected multipart/form-data with an audio "file" field.');
  }

  const file = form.get('file');
  if (!file || typeof file === 'string') throw new HttpError(400, 'invalid_request', 'Missing audio "file" field.');
  if (file.size === 0) throw new HttpError(400, 'invalid_request', 'Audio clip is empty.');
  if (file.size > LIMITS.maxAudioBytes) throw new HttpError(413, 'payload_too_large', 'Audio clip is too large.');
  if (file.type && !file.type.startsWith('audio/') && file.type !== 'video/webm') {
    throw new HttpError(415, 'unsupported_media_type', 'Only audio uploads are accepted.');
  }

  const upstreamForm = new FormData();
  upstreamForm.append('file', file, file.name || 'recording.webm');
  upstreamForm.append('model', models.stt);
  upstreamForm.append('language', 'en');
  upstreamForm.append('prompt', WHISPER_PROMPT);

  const upstream = await openaiRequest('/audio/transcriptions', { body: upstreamForm, signal: req.signal, timeoutMs: 25_000 });
  const data = (await upstream.json()) as { text?: string };
  return json({ text: (data.text ?? '').trim() });
});
