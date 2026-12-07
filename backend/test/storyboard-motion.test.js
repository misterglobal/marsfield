const assert = require('node:assert/strict');
const test = require('node:test');
const { suggestShotMotion, youtubeShotNotes } = require('../dist/services/storyboard-motion.service.js');

test('preserves planner camera and continuity directions and excludes adjacent-shot metadata from the suggestion', () => {
  const notes = youtubeShotNotes({
    sceneDescription: 'A railway worker studies the tracks.',
    cameraDirection: 'Slow dolly toward the worker',
    previousShotSummary: 'Previous-shot details',
    nextShotSetup: 'End on a transition to the next shot',
    visualThread: 'Transport',
    continuityContract: { preserve: ['orange jacket', 'cold morning light'] },
  });
  assert.match(notes, /Continuity out: End on a transition to the next shot/);
  const suggestion = suggestShotMotion({ notes, prompt: 'An unused alternative image prompt' });
  assert.match(suggestion, /Slow dolly toward the worker/);
  assert.match(suggestion, /A railway worker studies the tracks/);
  assert.match(suggestion, /orange jacket; cold morning light/);
  assert.doesNotMatch(suggestion, /Previous-shot details|transition to the next shot|unused alternative/);
  assert.match(suggestion, /One continuous shot, no cuts/);
});

test('provides a bounded editable starting point from older, sparse and long shot data', () => {
  assert.match(suggestShotMotion({ notes: 'Continuity out: next shot', prompt: 'Rain on the rooftops' }), /Rain on the rooftops/);
  assert.match(suggestShotMotion({ prompt: '   ', title: 'Arrival' }), /Arrival/);
  assert.match(suggestShotMotion({}), /slow, steady camera push/);
  const long = 'same word '.repeat(500);
  const notes = youtubeShotNotes({ cameraDirection: long, continuityContract: { preserve: [null, {}, long, long, long, long, long] } });
  const suggestion = suggestShotMotion({ notes, prompt: long });
  assert.ok(suggestion.length < 1000);
  assert.doesNotMatch(suggestion, /undefined|object Object/);
});
