'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import styles from './studio-v2.module.css';

type Scene = { id: string; title: string | null; prompt: string | null };

export function StoryboardPromptAssistant({ projectId, scenes, onSave, onCreditsChanged, disabled }: {
  projectId: string; scenes: Scene[]; disabled: boolean; onSave: (id: string, prompt: string) => void; onCreditsChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState('all');
  const [direction, setDirection] = useState('');
  const [drafts, setDrafts] = useState<Array<{ key: string; prompt: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function generate() {
    const targets = selected === 'all' ? scenes : scenes.filter((scene) => scene.id === selected);
    if (busy || disabled || !targets.length || targets.length > 20) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await api.generateScenePrompts(projectId, targets.map((scene, index) => ({
        key: scene.id, lyric: (scene.title || `Shot ${index + 1}`).slice(0, 1200),
        prompt: (scene.prompt || '').slice(0, 4000),
      })), direction);
      setDrafts(result.scenes);
      onCreditsChanged();
      setMessage(`Prompts ready. ${result.credits_charged} credit used. Review before saving.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not generate prompts.');
    } finally { setBusy(false); }
  }

  async function save() {
    if (busy || disabled || !drafts.length || drafts.some((draft) => !draft.prompt.trim())) return;
    setBusy(true);
    let count = 0;
    try {
      for (const draft of drafts) {
        const updated = await api.updateShotPrompt(projectId, draft.key, draft.prompt.trim());
        onSave(draft.key, updated.prompt);
        count++;
      }
      setMessage(`Saved ${count} prompts.`);
    } catch (error) {
      setMessage(`Saved ${count} prompts. ${error instanceof Error ? error.message : 'Could not save the rest.'}`);
    } finally {
      setDrafts((current) => current.slice(count));
      setBusy(false);
    }
  }

  return <div className={styles.shotEdit}>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>AI prompt assistant</button>
    {open && <div className={styles.shotEdit}>
      <p>Generate image prompts for one shot or the entire storyboard. Each request uses 1 credit.</p>
      <label>Shots <select value={selected} disabled={busy} onChange={(event) => setSelected(event.target.value)}>
        <option value="all" disabled={scenes.length > 20}>All shots</option>
        {scenes.map((scene, index) => <option key={scene.id} value={scene.id}>{scene.title || `Shot ${index + 1}`}</option>)}
      </select></label>
      <label>Visual direction <textarea value={direction} maxLength={2000} disabled={busy} onChange={(event) => setDirection(event.target.value)} /></label>
      {scenes.length > 20 && selected === 'all' && <p>Choose an individual shot for storyboards over 20 shots.</p>}
      <button type="button" disabled={busy || disabled || (selected === 'all' && scenes.length > 20)} onClick={() => void generate()}>Generate prompts (1 credit)</button>
      {drafts.map((draft) => <label key={draft.key}>{scenes.find((scene) => scene.id === draft.key)?.title || 'Shot'}
        <textarea value={draft.prompt} maxLength={4000} disabled={busy} onChange={(event) => {
          const prompt = event.target.value;
          setDrafts((current) => current.map((item) => item.key === draft.key ? { ...item, prompt } : item));
        }} /></label>)}
      {drafts.length > 0 && <button type="button" disabled={busy || disabled || drafts.some((draft) => !draft.prompt.trim())} onClick={() => void save()}>Save reviewed prompts</button>}
      {message && <p role="status">{message}</p>}
    </div>}
  </div>;
}
