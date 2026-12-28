// FNV-1a hash of "SPEAKER|text": a stable, file-name-safe key for a voice clip.
export function voiceKey(speaker, text) {
  const s = `${speaker}|${text}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${speaker.toLowerCase()}-${h.toString(16).padStart(8, '0')}`;
}

// The clip file for a voice's line, or null: no voice (no clips made yet, so subtitles only) or no
// clip for this line.
export function clipFile(clips, voice, text) {
  if (!voice || !clips) return null;
  return clips[voiceKey(voice, text)] ?? null;
}

// The clips' index (scene1/generated/voices/index.json), read by load(), which throws when it does not come (an error
// with the answer's `status`, when there was one). null when it is not there (404: no clips made yet, so subtitles
// only). Any other failure (a dropped connection, a busy server) is tried once more, then thrown: a flight is never
// silent without a word.
export async function loadVoiceIndex(load, { pause = () => new Promise((r) => { setTimeout(r, 500); }) } = {}) {
  for (let again = true; ; again = false) {
    try { return await load(); } catch (err) {
      if (err?.status === 404) return null;
      if (!again) throw err;
    }
    await pause();
  }
}

// The clips make-voices makes: every text in every voice, { [voiceKey]: "<voice>/<voiceKey>.mp3" }
// (the index's clips, scene1/generated/voices/index.json).
export function voiceClips(voiceIds, texts) {
  const clips = {};
  for (const voice of voiceIds) for (const text of texts) { const key = voiceKey(voice, text); clips[key] = `${voice}/${key}.mp3`; }
  return clips;
}
