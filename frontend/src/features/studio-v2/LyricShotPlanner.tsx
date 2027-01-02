'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { parseLyricCues } from '@/lib/lyric-cues';
import styles from './production.module.css';

type Draft = { key: string; lyric: string; duration: number; time?: number; prompt: string };

export function LyricShotPlanner({ projectId, onStoryboard, onCreditsChanged }: {
  projectId: string; onStoryboard: () => void; onCreditsChanged: () => void;
}) {
  const [lyrics, setLyrics] = useState('');
  const [direction, setDirection] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  function preview() {
    try {
      const lines = lyrics.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      if (!lines.length || lines.length > 20 || lines.some((line) => line.length > 1200)) {
        throw new Error('Enter up to 20 lyric lines, each under 1,200 characters.');
      }
      const timed = lines.some((line) => /^\d+:/.test(line));
      const cues = timed ? parseLyricCues(lyrics, 86400) : lines.map((lyric) => ({ lyric, duration: 5, time: undefined }));
      setDrafts(cues.map((cue, index) => ({
        key: String(index), lyric: cue.lyric, duration: cue.duration, time: cue.time,
        prompt: `${direction.trim() || 'Cinematic music video'}. Visual interpretation: ${cue.lyric}. Preserve character and wardrobe continuity.`,
      })));
      setMessage('Review and edit your shot prompts before adding them to the storyboard.');
    } catch (error) {
      setDrafts([]);
      setMessage(error instanceof Error ? error.message : 'Could not plan shots.');
    }
  }

  async function generate(keys: string[]) {
    if (busy || !keys.length) return;
    setBusy(true); setMessage('');
    try {
      const selected = drafts.filter((draft) => keys.includes(draft.key));
      const result = await api.generateScenePrompts(projectId, selected, direction);
      const prompts = new Map(result.scenes.map((scene) => [scene.key, scene.prompt]));
      setDrafts((current) => current.map((draft) => ({ ...draft, prompt: prompts.get(draft.key) ?? draft.prompt })));
      onCreditsChanged();
      setMessage(`Prompts ready. ${result.credits_charged} credit used. Review them before adding shots.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not generate prompts.'); }
    finally { setBusy(false); }
  }

  async function append() {
    if (busy || !drafts.length || drafts.some((draft) => !draft.prompt.trim())) return;
    setBusy(true); setMessage('');
    let count = 0;
    try {
      for (const draft of drafts) {
        await api.appendStoryboardScene(projectId, {
          title: `Music shot ${Number(draft.key) + 1}`,
          prompt: draft.prompt.trim(), duration_seconds: draft.duration,
          notes: `${draft.time !== undefined ? `Cue at ${draft.time.toFixed(2)}s. ` : ''}Lyric: ${draft.lyric}`,
        });
        count++;
      }
      setMessage(`Added ${count} shots to the storyboard.`);
    } catch (error) {
      setMessage(`Added ${count} shots. ${error instanceof Error ? error.message : 'Could not add remaining shots.'}`);
    } finally {
      setDrafts((current) => current.slice(count));
      setBusy(false);
    }
  }

  return <section className={styles.production} aria-label="Plan shots from lyrics">
    <header><span>Creative work</span><h2>Plan shots from lyrics</h2>
      <p>Turn your lyrics into a shot list. Add timestamps for timing, or use one lyric line per shot.</p></header>
    <div className={styles.panel}>
      <label>Lyrics<textarea rows={7} value={lyrics} disabled={busy} onChange={(event) => { setLyrics(event.target.value); setDrafts([]); }}
        placeholder={'0:00 | Opening line\n0:05 | Next line'} /></label>
      <label>Visual direction<textarea value={direction} maxLength={2000} disabled={busy} onChange={(event) => setDirection(event.target.value)}
        placeholder="Describe the setting, cast, wardrobe, and visual style" /></label>
      <button type="button" disabled={busy || !lyrics.trim()} onClick={preview}>Preview shots</button>
    </div>
    {drafts.length > 0 && <div className={styles.panel}>
      <div className={styles.actions}>
        <button type="button" disabled={busy} onClick={() => void generate(drafts.map((draft) => draft.key))}>Generate all prompts · 1 credit</button>
      </div>
      {drafts.map((draft) => <div className={styles.clip} key={draft.key}>
        <strong>Shot {Number(draft.key) + 1} {draft.time !== undefined && `· ${draft.time.toFixed(2)}s`}</strong>
        <p>{draft.lyric}</p>
        <label>Shot prompt<textarea value={draft.prompt} maxLength={4000} disabled={busy} onChange={(event) => {
          const prompt = event.target.value;
          setDrafts((current) => current.map((item) => item.key === draft.key ? { ...item, prompt } : item));
        }} /></label>
        <button type="button" disabled={busy} onClick={() => void generate([draft.key])}>Generate prompt · 1 credit</button>
      </div>)}
      <button type="button" disabled={busy || drafts.some((draft) => !draft.prompt.trim())} onClick={() => void append()}>Add shots to storyboard</button>
    </div>}
    {message && <p role="status">{message}</p>}
    <button type="button" onClick={onStoryboard}>Open storyboard</button>
  </section>;
}
