import { execFile } from 'child_process';
import { promisify } from 'util';
import { getRemoteMediaDuration } from './media-probe.service';

const run = promisify(execFile);
const SAMPLE_RATE = 8000;
const WINDOW = 160;

// Energy-based beat estimates are useful for editing, but can be off on syncopated tracks.
export function analyzePcm(pcm: Buffer) {
  const samples = Math.floor(pcm.length / 2);
  if (samples < WINDOW * 4) throw new Error('Audio is too short to analyze');
  const waveform = Array<number>(240).fill(0);
  const energy: number[] = [];
  for (let start = 0; start < samples; start += WINDOW) {
    let sum = 0;
    for (let i = start; i < Math.min(samples, start + WINDOW); i++) {
      const sample = pcm.readInt16LE(i * 2) / 32768;
      sum += sample * sample;
      const bucket = Math.min(239, Math.floor(i / samples * 240));
      waveform[bucket] = Math.max(waveform[bucket], Math.abs(sample));
    }
    energy.push(Math.sqrt(sum / WINDOW));
  }
  const onset = energy.map((value, i) => i ? Math.max(0, value - energy[i - 1]) : 0);
  let bestLag = 0;
  let bestScore = 0;
  for (let lag = 15; lag <= 50 && lag < onset.length / 2; lag++) {
    let score = 0;
    for (let i = lag; i < onset.length; i++) score += onset[i] * onset[i - lag];
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  const duration = samples / SAMPLE_RATE;
  const peak = Math.max(...waveform);
  if (!bestLag || peak < 0.001) return { duration, waveform, bpm: null, beats: [] as number[] };
  let phase = 0;
  let phaseScore = -1;
  for (let offset = 0; offset < bestLag; offset++) {
    let score = 0;
    for (let i = offset; i < onset.length; i += bestLag) score += onset[i];
    if (score > phaseScore) { phaseScore = score; phase = offset; }
  }
  const beats: number[] = [];
  for (let i = phase; i * WINDOW / SAMPLE_RATE < duration; i += bestLag) {
    beats.push(Number((i * WINDOW / SAMPLE_RATE).toFixed(3)));
  }
  return { duration, waveform: waveform.map((value) => Number((value / peak).toFixed(3))), bpm: Math.round(60 * SAMPLE_RATE / (bestLag * WINDOW)), beats };
}

export async function analyzeAudio(sourceUrl: string) {
  const duration = await getRemoteMediaDuration(sourceUrl);
  if (duration > 600) throw new Error('Audio analysis supports tracks up to 10 minutes');
  const { stdout } = await run('ffmpeg', [
    '-v', 'error', '-i', sourceUrl, '-t', '600', '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', 'pipe:1',
  ], { encoding: 'buffer', timeout: 90_000, maxBuffer: 12 * 1024 * 1024 });
  return analyzePcm(stdout);
}
