const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzePcm } = require('../dist/services/audio-analysis.service');

test('estimates a steady 120 BPM pulse and returns a waveform', () => {
  const rate = 8000;
  const pcm = Buffer.alloc(rate * 8 * 2);
  for (let i = 0; i < rate * 8; i++) {
    const withinBeat = i % (rate / 2);
    const value = withinBeat < 400 ? Math.sin(i * 2 * Math.PI * 220 / rate) * 20000 : 0;
    pcm.writeInt16LE(Math.round(value), i * 2);
  }
  const result = analyzePcm(pcm);
  assert.equal(result.bpm, 120);
  assert.equal(result.waveform.length, 240);
  assert.ok(result.beats.length >= 15);
});

test('silent tracks have no estimated beats', () => {
  const result = analyzePcm(Buffer.alloc(8000 * 2));
  assert.equal(result.bpm, null);
  assert.deepEqual(result.beats, []);
});
