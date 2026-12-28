// Records the announcer with ElevenLabs. Run once on a machine that can reach their API:
//   ELEVENLABS_API_KEY=... VOICE_ID=... npx tsx tools/build_voice.ts
// Existing clips are kept, so it only pays for new lines. The game picks the clips up automatically.
import fs from 'node:fs'; import path from 'node:path'; import { LINES } from '../src/audio/announcer';
const key = process.env.ELEVENLABS_API_KEY, voice = process.env.VOICE_ID, dir = path.join(process.cwd(), 'public/audio/vo'); if (!key || !voice) { console.error('Set ELEVENLABS_API_KEY and VOICE_ID'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true }); const done: string[] = [];
for (const [k, lines] of Object.entries(LINES)) for (let i = 0; i < lines.length; i++) { const id = `${k}-${i}`, f = path.join(dir, id + '.mp3'); if (!fs.existsSync(f)) { const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_96`, { method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: lines[i], model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.3, similarity_boost: 0.8, style: 0.75 } }) }); if (!r.ok) { console.error(id, r.status, await r.text()); continue; } fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); console.log('recorded', id); } done.push(id); }
fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(done)); console.log(done.length, 'clips ready');
