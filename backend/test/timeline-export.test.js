const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { normalizeTimelineClip, renderTimelineExport } = require('../dist/services/timeline-export.service');
const run = promisify(execFile);

test('timeline rejects invalid trim ranges', () => {
  assert.throws(() => normalizeTimelineClip({ sourceUrl: 'clip', startSeconds: 4, endSeconds: 2 }));
  assert.throws(() => normalizeTimelineClip({ sourceUrl: 'clip', startSeconds: -1 }));
});

test('timeline exports video with an optional soundtrack', async (t) => {
  try { await run('ffmpeg', ['-version']); await run('ffprobe', ['-version']); }
  catch { t.skip('FFmpeg and FFprobe are required'); return; }
  const dir = await mkdtemp(path.join(os.tmpdir(), 'marsfield-test-'));
  try {
    const video = path.join(dir, 'source.mp4');
    const audio = path.join(dir, 'song.wav');
    const output = path.join(dir, 'result.mp4');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:r=25:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', audio]);
    const clip = normalizeTimelineClip({ sourceUrl: video, startSeconds: 0, endSeconds: 0.8 });
    await writeFile(output, await renderTimelineExport([clip], audio));
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'json', output]);
    const types = JSON.parse(stdout).streams.map((stream) => stream.codec_type);
    assert.ok(types.includes('video'));
    assert.ok(types.includes('audio'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
