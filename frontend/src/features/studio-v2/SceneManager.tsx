'use client';

import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import styles from './production.module.css';

type Scene = { id: string; index: number; title: string | null; prompt: string | null; durationSeconds: number | null };

export function SceneManager({ projectId, scenes, onRefresh, disabled }: { projectId: string; scenes: Scene[]; onRefresh: () => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [duration, setDuration] = useState('5');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const locked = busy || disabled;
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState('');

  function edit(scene?: Scene) {
    setEditing(scene?.id ?? 'new'); setTitle(scene?.title || (scene ? `Shot ${scene.index + 1}` : ''));
    setPrompt(scene?.prompt || ''); setDuration(String(scene?.durationSeconds ?? 5)); setMessage('');
  }
  async function run(action: () => Promise<unknown>) {
    if (running.current || disabled) return;
    running.current = true;
    setBusy(true); setMessage('');
    try { await action(); setEditing(null); setDeleting(''); onRefresh(); setMessage('Storyboard updated.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not update storyboard.'); }
    finally { running.current = false; setBusy(false); }
  }
  function save() {
    const seconds = duration === '' ? null : Number(duration);
    if (!title.trim() || (seconds !== null && (!Number.isInteger(seconds) || seconds < 1 || seconds > 1800))) { setMessage('Enter a title and a valid duration.'); return; }
    const payload = { title: title.trim(), prompt: prompt.trim(), duration_seconds: seconds };
    void run(() => editing === 'new'
      ? api.appendStoryboardScene(projectId, payload)
      : api.updateScene(projectId, editing!, payload));
  }
  function reorder(index: number, delta: number) {
    const ids = scenes.map((scene) => scene.id); const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void run(() => api.reorderScenes(projectId, ids));
  }
  return <div className={styles.panel}>
    <div className={styles.actions}><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Manage scenes</button>
      <button type="button" disabled={locked} onClick={() => { setOpen(true); edit(); }}>+ Add scene</button></div>
    {open && <>
      {scenes.map((scene, index) => <div className={styles.clip} key={scene.id}>
        <strong>{index + 1}. {scene.title || 'Untitled shot'}</strong>
        <button type="button" disabled={locked} onClick={() => edit(scene)}>Edit scene</button>
        <button type="button" disabled={locked} onClick={() => void run(() => api.appendStoryboardScene(projectId, {
          title: `${(scene.title || 'Shot').slice(0, 153)} (copy)`, prompt: scene.prompt || '', duration_seconds: scene.durationSeconds,
        }))}>Duplicate scene</button>
        <button type="button" disabled={locked || index === 0} onClick={() => reorder(index, -1)}>Move up</button>
        <button type="button" disabled={locked || index === scenes.length - 1} onClick={() => reorder(index, 1)}>Move down</button>
        <button type="button" disabled={locked} onClick={() => setDeleting(scene.id)}>Delete scene</button>
        {deleting === scene.id && <><span>Remove scene? Generated media stays in the project.</span>
          <button type="button" disabled={locked} onClick={() => void run(() => api.deleteScene(projectId, scene.id))}>Confirm delete</button>
          <button type="button" onClick={() => setDeleting('')}>Cancel</button></>}
      </div>)}
      {editing && <form className={styles.panel} onSubmit={(event) => { event.preventDefault(); save(); }}>
        <h3>{editing === 'new' ? 'Add scene' : 'Edit scene details'}</h3>
        <label>Scene title<input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>Scene prompt<textarea maxLength={8000} rows={4} value={prompt} onChange={(event) => setPrompt(event.target.value)} /></label>
        <label>Duration in seconds<input type="number" min={1} max={1800} step={1} value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
        <div className={styles.actions}><button type="submit" disabled={locked}>Save scene</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div>
      </form>}
    </>}
    {message && <p role="status">{message}</p>}
  </div>;
}
