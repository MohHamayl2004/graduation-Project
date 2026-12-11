import { ApiError } from '../errors/ApiError.js';

const maxAudioBytes = 15 * 1024 * 1024;

export function createElevenLabsSpeechService({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  return async function synthesize({ text, signal } = {}) {
    if (signal?.aborted) throw new ApiError(499, 'TTS_CANCELLED', 'Speech generation cancelled.');
    if (typeof text !== 'string' || !text.trim() || text.length > 2000) {
      throw new ApiError(400, 'TTS_INVALID_TEXT', 'Speech text must contain 1–2000 characters.');
    }

    const key = env.ELEVENLABS_API_KEY?.trim();
    const voice = env.ELEVENLABS_VOICE_ID?.trim();
    if (!key || !voice) throw new ApiError(503, 'TTS_UNAVAILABLE', 'ElevenLabs speech is not configured.');

    const model = env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2';
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`;
    const timeout = AbortSignal.timeout(60000);
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim(), model_id: model }),
      });
      if (response.status === 429) throw new ApiError(503, 'TTS_BUSY', 'Speech generation is busy. Try again shortly.');
      if (!response.ok) throw new ApiError(502, 'TTS_UPSTREAM_ERROR', 'ElevenLabs speech generation failed.');

      const contentType = response.headers.get('Content-Type')?.split(';')[0];
      if (contentType !== 'audio/mpeg' || !response.body) {
        throw new ApiError(502, 'TTS_INVALID_RESPONSE', 'ElevenLabs returned invalid audio.');
      }

      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > maxAudioBytes) throw new ApiError(502, 'TTS_AUDIO_TOO_LARGE', 'Generated audio exceeds the size limit.');
        chunks.push(Buffer.from(chunk));
      }
      if (!size) throw new ApiError(502, 'TTS_INVALID_RESPONSE', 'ElevenLabs returned empty audio.');
      return { audio: Buffer.concat(chunks), contentType, model };
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (signal?.aborted) throw new ApiError(499, 'TTS_CANCELLED', 'Speech generation cancelled.');
      if (timeout.aborted) throw new ApiError(504, 'TTS_TIMEOUT', 'Speech generation timed out.');
      throw new ApiError(502, 'TTS_UPSTREAM_ERROR', 'ElevenLabs speech is unavailable.');
    }
  };
}
