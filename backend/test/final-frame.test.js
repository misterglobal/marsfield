const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { mkdtemp, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { extractThumbnailStill } = require('../dist/services/video-packaging.service');
const run = promisify(execFile);

test('extracts a final frame as a JPEG', async (t) => {
  try { await run('ffmpeg', ['-version']); } catch { t.skip('FFmpeg required'); return; }
  const dir = await mkdtemp(path.join(os.tmpdir(), 'marsfield-frame-test-'));
  try {
    const video = path.join(dir, 'source.mp4');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=25:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
    const image = await extractThumbnailStill({ sourceUrl: video, timeSeconds: 0, lastFrame: true });
    assert.equal(image[0], 0xff);
    assert.equal(image[1], 0xd8);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
