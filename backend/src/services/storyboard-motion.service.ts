const CAMERA_LABEL = 'Camera direction:';
const PRESERVE_LABEL = 'Keep consistent:';

function compact(value: unknown, limit: number): string {
  if (typeof value !== 'string') return '';
  const line = value.replace(/\s+/g, ' ').trim();
  if (line.length <= limit) return line;
  const clipped = line.slice(0, limit + 1);
  const space = clipped.lastIndexOf(' ');
  return (space >= limit / 2 ? clipped.slice(0, space) : clipped.slice(0, limit)).trimEnd() + '…';
}

function period(value: string): string {
  return /[.!?…]$/.test(value) ? value : `${value}.`;
}

export function youtubeShotNotes(scene: {
  sceneDescription?: unknown;
  previousShotSummary?: unknown;
  nextShotSetup?: unknown;
  visualThread?: unknown;
  cameraDirection?: unknown;
  continuityContract?: { preserve?: unknown } | null;
}): string {
  const camera = compact(scene.cameraDirection, 300);
  const preserve = Array.isArray(scene.continuityContract?.preserve)
    ? scene.continuityContract.preserve.slice(0, 8).map((value) => compact(value, 100)).filter(Boolean).slice(0, 4).join('; ')
    : '';
  return [
    typeof scene.sceneDescription === 'string' ? scene.sceneDescription : '',
    typeof scene.previousShotSummary === 'string' ? `Continuity in: ${scene.previousShotSummary}` : '',
    typeof scene.nextShotSetup === 'string' ? `Continuity out: ${scene.nextShotSetup}` : '',
    typeof scene.visualThread === 'string' ? `Visual thread: ${scene.visualThread}` : '',
    camera ? `${CAMERA_LABEL} ${camera}` : '',
    preserve ? `${PRESERVE_LABEL} ${preserve}` : '',
  ].filter(Boolean).join('\n');
}

export function suggestShotMotion(scene: { title?: string | null; prompt?: string | null; notes?: string | null }): string {
  const notes = (scene.notes ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  const noteField = (label: string, limit: number) => compact(notes.find((line) => line.startsWith(label))?.slice(label.length), limit);
  const camera = noteField(CAMERA_LABEL, 280);
  const preserve = noteField(PRESERVE_LABEL, 300);
  const description = notes.find((line) =>
    ![CAMERA_LABEL, PRESERVE_LABEL, 'Continuity in:', 'Continuity out:', 'Visual thread:'].some((label) => line.startsWith(label))
  );
  const context = compact(description, 220) || compact(scene.prompt, 220) || compact(scene.title, 220);
  return [
    camera ? `Camera: ${period(camera)}` : 'Use a slow, steady camera push and subtle natural movement.',
    context ? `Keep the motion focused on this scene: ${period(context)}` : '',
    preserve ? `Keep these details consistent: ${period(preserve)}` : '',
    'Preserve the subjects, setting and lighting of the starting frame. One continuous shot, no cuts.',
  ].filter(Boolean).join(' ');
}
