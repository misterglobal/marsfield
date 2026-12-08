const assert = require('node:assert/strict');
const test = require('node:test');
const { quoteGeneration } = require('../dist/services/billing.service.js');
const { modelSupportsWorkflow } = require('../dist/config/model-registry.js');
const {
  MOTION_MODEL, EDIT_MODEL, transformMode, transformBillingDuration, validateTransformVideo,
  validateMotionImage, motionPredictionInput,
} = require('../dist/services/video-transform.service.js');

test('translates distinct transform modes into the existing edit engine and motion-control schema', () => {
  assert.equal(modelSupportsWorkflow(MOTION_MODEL, 'motion-transfer'), true);
  assert.equal(modelSupportsWorkflow(MOTION_MODEL, 'video-edit'), false);
  assert.equal(modelSupportsWorkflow(EDIT_MODEL, 'video-edit'), true);
  assert.deepEqual(motionPredictionInput('clip', 'frame', transformMode('standard'), 'Direction', false), {
    video: 'clip', image: 'frame', prompt: 'Direction',
    mode: 'std', character_orientation: 'video', keep_original_sound: false,
  });
  assert.equal(motionPredictionInput('clip', 'frame', transformMode('pro'), '', true).prompt, undefined);
  assert.throws(() => transformMode('draft'), /Quality|quality/);
});

test('quotes motion per inspected duration and keeps the existing edit billing policy', () => {
  const duration = transformBillingDuration(5.2, true);
  assert.equal(duration, 6);
  assert.equal(quoteGeneration({ workflow: 'motion-transfer', model: MOTION_MODEL, params: { duration, mode: 'standard' } }).totalCredits, 14);
  assert.equal(quoteGeneration({ workflow: 'motion-transfer', model: MOTION_MODEL, params: { duration, mode: 'pro' } }).totalCredits, 23);
  assert.equal(quoteGeneration({ workflow: 'video-edit', model: EDIT_MODEL, params: { duration: transformBillingDuration(5.2, false), mode: 'standard' } }).totalCredits, 75);
  assert.equal(transformBillingDuration(30, true), 30);
  for (const invalid of [2.99, 30.01, NaN]) assert.throws(() => transformBillingDuration(invalid, true), /3 to 30/);
  assert.throws(() => transformBillingDuration(9.8, false), /under 9.8/);
});

test('requires completed owned media of the right type and rejects oversized motion inputs', () => {
  assert.throws(() => validateTransformVideo(null, true), /owned MP4 or MOV/);
  assert.throws(() => validateTransformVideo({ mimeType: 'video/webm' }, true), /owned MP4 or MOV/);
  assert.throws(() => validateTransformVideo({ mimeType: 'video/mp4', byteSize: 101 * 1024 ** 2 }, true), /100 MB/);
  assert.equal(validateTransformVideo({ mimeType: 'video/quicktime', byteSize: null, url: 'clip' }, true), 'clip');
  assert.equal(validateMotionImage({ mimeType: 'image/png', byteSize: 4, url: 'frame' }), 'frame');
  assert.throws(() => validateMotionImage({ mimeType: 'image/jpeg', byteSize: 11 * 1024 ** 2 }), /10 MB/);
  assert.throws(() => validateMotionImage({ mimeType: null }), /owned JPG or PNG/);
});
