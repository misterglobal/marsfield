'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { AudioTimeline, type AudioAnalysis } from '@/components/AudioTimeline';
import { parseLyricCues, type LyricCue } from '@/lib/lyric-cues';
import styles from './production.module.css';

type Media = { id: string; url: string; type: string; storageObjectId?: string | null; thumbnailUrl?: string | null; prediction?: { prompt?: string | null } | null };
type Clip = { key: string; assetId: string; start: number; end: number; duration: number };
type Project = { scenes: Array<{ index: number }> };

function videoDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const cleanup = () => { clearTimeout(timer); video.removeAttribute('src'); video.load(); };
    const timer = setTimeout(() => { cleanup(); reject(new Error('Video metadata timed out.')); }, 15000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const duration = video.duration;
      cleanup();
      if (Number.isFinite(duration) && duration > 0) resolve(duration);
      else reject(new Error('Video duration is unavailable.'));
    };
    video.onerror = () => { cleanup(); reject(new Error('Could not read video metadata.')); };
    video.src = url;
  });
}

export function ProductionWorkspace({ projectId, userId, view, active: isActive, onStoryboard, onEditor }: {
  projectId: string; userId: string; view: 'music' | 'editor'; active: boolean; onStoryboard: () => void; onEditor: () => void;
}) {
  const [audio, setAudio] = useState<Media[]>([]);
  const [videos, setVideos] = useState<Media[]>([]);
  const [songId, setSongId] = useState('');
  const [analysis, setAnalysis] = useState<AudioAnalysis | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [lyrics, setLyrics] = useState('');
  const [direction, setDirection] = useState('');
  const [cues, setCues] = useState<LyricCue[]>([]);
  const [title, setTitle] = useState('Music video');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [result, setResult] = useState('');
  const [splitKey, setSplitKey] = useState('');
  const [splitAt, setSplitAt] = useState('');
  const alive = useRef(true);
  const draftKey = `marsfield-production-${userId}-${projectId}`;

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    if (!isActive) return;
    let active = true;
    void Promise.all([api.getAssets(), api.getAssets(projectId)]).then(([all, project]) => {
      if (!active) return;
      setAudio((all as Media[]).filter((a) => a.type === 'audio' && a.storageObjectId));
      setVideos((project as Media[]).filter((a) => a.type === 'video' && a.storageObjectId));
    }).catch((error: Error) => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [projectId, isActive, view]);

  useEffect(() => {
    let active = true;
    if (!songId) return;
    void api.analyzeTimelineAudio(projectId, songId).then((value: AudioAnalysis) => {
      if (active) setAnalysis(value);
    }).catch((error: Error) => { if (active) setMessage(error.message); })
      .finally(() => { if (active) setBusy(''); });
    return () => { active = false; };
  }, [projectId, songId]);

  function changeSong(id: string) {
    if (id === songId) return;
    setSongId(id);
    setAnalysis(null);
    setCues([]);
    setBusy((current) => id ? 'analysis' : current === 'analysis' ? '' : current);
  }

  async function uploadSong(file?: File) {
    if (!file) return;
    if (!file.type.startsWith('audio/') || file.size > 50 * 1024 * 1024) { setMessage('Choose an audio file under 50 MB.'); return; }
    setBusy('upload'); setMessage('');
    try {
      const uploaded = await api.uploadFile(file, 'music-video-soundtrack', (percent) => { if (alive.current) setMessage(`Uploading ${percent}%`); });
      const all: Media[] = await api.getAssets();
      if (!alive.current) return;
      setAudio(all.filter((a) => a.type === 'audio' && a.storageObjectId));
      changeSong(uploaded.asset_id); setMessage('Soundtrack uploaded.');
    } catch (error) { if (alive.current) setMessage(error instanceof Error ? error.message : 'Upload failed.'); }
    finally { if (alive.current) setBusy((current) => current === 'upload' ? '' : current); }
  }

  async function addClip(asset: Media) {
    if (clips.length >= 20) { setMessage('A timeline supports up to 20 clips.'); return; }
    try {
      const duration = await videoDuration(asset.url);
      if (!alive.current) return;
      setClips((current) => current.length >= 20 ? current : [...current, { key: crypto.randomUUID(), assetId: asset.id, start: 0, end: duration, duration }]);
      setMessage('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not add clip.'); }
  }

  function updateClip(key: string, patch: Partial<Clip>) {
    setClips((current) => current.map((clip) => clip.key === key ? { ...clip, ...patch } : clip));
  }
  function move(index: number, delta: number) {
    setClips((current) => {
      const next = [...current]; const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]]; return next;
    });
  }
  function split() {
    const index = clips.findIndex((clip) => clip.key === splitKey);
    const clip = clips[index]; const time = Number(splitAt);
    if (!clip || !splitAt || time <= clip.start || time >= clip.end || !Number.isFinite(time) || clips.length >= 20) {
      setMessage('Enter a source time inside the clip. The timeline allows 20 clips.'); return;
    }
    setClips((current) => [...current.slice(0, index), { ...clip, end: time }, { ...clip, key: crypto.randomUUID(), start: time }, ...current.slice(index + 1)]);
    setSplitKey(''); setMessage('');
  }
  function snap() {
    if (!analysis?.beats.length) return;
    let elapsed = 0;
    setClips((current) => current.map((clip, index) => {
      const length = clip.end - clip.start;
      const candidates = analysis.beats.filter((beat) => beat > elapsed + 0.1 && beat <= elapsed + length);
      const beat = candidates[candidates.length - 1];
      if (index === current.length - 1 || beat === undefined) { elapsed += length; return clip; }
      const end = clip.start + beat - elapsed; elapsed = beat;
      return { ...clip, end: Number(end.toFixed(3)) };
    }));
    setMessage('Cuts aligned to preceding estimated beats where possible.');
  }
  function saveDraft() {
    try { localStorage.setItem(draftKey, JSON.stringify({ clips, songId, title })); setMessage('Draft saved in this browser.'); }
    catch { setMessage('Could not save draft.'); }
  }
  function restoreDraft() {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) { setMessage('No saved draft in this browser.'); return; }
      const draft = JSON.parse(raw) as { clips: Clip[]; songId: string; title: string };
      if (!Array.isArray(draft.clips) || draft.clips.length > 20 || draft.clips.some((c) => !c.key || !c.assetId || !Number.isFinite(c.start) || !Number.isFinite(c.end) || c.end <= c.start || !Number.isFinite(c.duration))) throw new Error();
      setClips(draft.clips); changeSong(draft.songId || ''); setTitle(draft.title || 'Music video'); setMessage('Draft restored.');
    } catch { setMessage('Could not restore draft.'); }
  }
  async function exportVideo() {
    if (!clips.length || busy) return;
    if (clips.some((clip) => clip.start < 0 || clip.end <= clip.start || clip.end > clip.duration)) { setMessage('Check clip trim times before exporting.'); return; }
    setBusy('export'); setResult(''); setMessage('Rendering video...');
    try {
      const job = await api.exportTimeline(projectId, { title, soundtrack_asset_id: songId || undefined,
        clips: clips.map((clip) => ({ asset_id: clip.assetId, start_seconds: clip.start, end_seconds: clip.end })) });
      for (let i = 0; i < 180 && alive.current; i++) {
        const status = await api.getPrediction(job.id);
        if (status.status === 'succeeded' && status.output_url) { setResult(status.output_url); setMessage('Export ready.'); return; }
        if (status.status === 'failed') throw new Error(status.error || 'Export failed.');
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      if (alive.current) setMessage('Export is still running. Check the asset library.');
    } catch (error) { if (alive.current) setMessage(error instanceof Error ? error.message : 'Export failed.'); }
    finally { if (alive.current) setBusy(''); }
  }
  async function appendScenes() {
    if (!cues.length || busy) return;
    setBusy('scenes'); let count = 0;
    try {
      const project: Project = await api.getProject(projectId);
      const start = Math.max(-1, ...project.scenes.map((scene) => scene.index)) + 1;
      for (const cue of cues) {
        await api.saveStoryboardScene(projectId, { index: start + count, title: `Music shot ${start + count + 1}`,
          prompt: `${direction.trim() || 'Cinematic music video performance shot'}. Visual interpretation of lyric: ${cue.lyric}. Preserve character identity and wardrobe.`,
          notes: `Soundtrack cue at ${cue.time.toFixed(2)}s. Lyric: ${cue.lyric}`, duration_seconds: cue.duration });
        count++;
      }
      setMessage(`Created ${count} scenes. Open Storyboard to generate them.`);
    } catch (error) { setMessage(`${count} scenes created. ${error instanceof Error ? error.message : 'Could not create remaining scenes.'}`); }
    finally { setCues([]); setBusy(''); }
  }

  const song = audio.find((item) => item.id === songId);
  const total = clips.reduce((sum, clip) => sum + Math.max(0, clip.end - clip.start), 0);
  return <section className={styles.production} aria-label={view === 'music' ? 'Music Video' : 'Video editor'}>
    <header><span>Production tools</span><h2>{view === 'music' ? 'Music Video Studio' : 'Video Editor'}</h2></header>
    <div className={styles.panel}>
      <h3>Soundtrack</h3>
      <label>Library track<select value={songId} onChange={(event) => changeSong(event.target.value)}><option value="">No soundtrack</option>
        {audio.map((item) => <option key={item.id} value={item.id}>{item.prediction?.prompt || `Audio ${item.id.slice(0, 8)}`}</option>)}</select></label>
      <label>Upload audio<input type="file" accept="audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/aac,audio/x-m4a" disabled={Boolean(busy)} onChange={(event) => { void uploadSong(event.target.files?.[0]); event.target.value = ''; }} /></label>
      {busy === 'analysis' && <p role="status">Analyzing audio...</p>}
      {song && analysis && <AudioTimeline key={song.id} url={song.url} analysis={analysis} />}
      {song && !analysis && busy !== 'analysis' && <audio controls src={song.url} />}
    </div>
    {view === 'music' ? <div className={styles.panel}>
      <h3>Plan shots from lyrics</h3>
      <label>Visual direction<textarea value={direction} onChange={(event) => setDirection(event.target.value)} placeholder="Location, wardrobe, camera and lighting" /></label>
      <label>Timestamped lyrics<textarea rows={6} value={lyrics} onChange={(event) => { setLyrics(event.target.value); setCues([]); }} placeholder={'0:00 | Opening line\n0:05 | Next line'} /></label>
      <button type="button" disabled={!analysis || Boolean(busy)} onClick={() => { try { setCues(parseLyricCues(lyrics, analysis!.duration)); setMessage(''); } catch (error) { setCues([]); setMessage(error instanceof Error ? error.message : 'Invalid cues.'); } }}>Preview scenes</button>
      {cues.map((cue) => <p key={cue.time}>{cue.time.toFixed(2)}s · {cue.duration}s shot · {cue.lyric}</p>)}
      {cues.length > 0 && <button type="button" disabled={Boolean(busy)} onClick={() => void appendScenes()}>Append storyboard scenes</button>}
      <button type="button" onClick={onStoryboard}>Open storyboard</button>
      <button type="button" onClick={onEditor}>Open editor</button>
    </div> : <div className={styles.panel}>
      <h3>Project clips</h3>
      {videos.length ? <div className={styles.mediaGrid}>{videos.map((asset) => <button type="button" key={asset.id} onClick={() => void addClip(asset)}>
        {asset.thumbnailUrl && <img src={asset.thumbnailUrl} alt="" />}<span>Add {asset.prediction?.prompt?.slice(0, 36) || asset.id.slice(0, 8)}</span>
      </button>)}</div> : <p>No project videos yet. Generate shots in Storyboard, then reopen Editor.</p>}
      <h3>Timeline · {total.toFixed(2)}s</h3>
      <div className={styles.strip}>{clips.map((clip, i) => <button key={clip.key} type="button" style={{ flexGrow: Math.max(0.1, clip.end - clip.start) }} onClick={() => { setSplitKey(clip.key); setSplitAt(String(Number(((clip.start + clip.end) / 2).toFixed(2)))); }}> {i + 1} · {(clip.end - clip.start).toFixed(1)}s</button>)}</div>
      {clips.map((clip, index) => <div className={styles.clip} key={clip.key}>
        <strong>Clip {index + 1}</strong>
        <label>Start<input type="number" min={0} max={clip.duration} step="0.01" value={clip.start} onChange={(event) => updateClip(clip.key, { start: Number(event.target.value) })} /></label>
        <label>End<input type="number" min={0} max={clip.duration} step="0.01" value={clip.end} onChange={(event) => updateClip(clip.key, { end: Number(event.target.value) })} /></label>
        <button type="button" disabled={!index} onClick={() => move(index, -1)}>Up</button>
        <button type="button" disabled={index === clips.length - 1} onClick={() => move(index, 1)}>Down</button>
        <button type="button" onClick={() => { setSplitKey(clip.key); setSplitAt(String(Number(((clip.start + clip.end) / 2).toFixed(2)))); }}>Split</button>
        <button type="button" onClick={() => setClips((current) => current.filter((c) => c.key !== clip.key))}>Remove</button>
      </div>)}
      {splitKey && clips.some((c) => c.key === splitKey) && <form className={styles.clip} onSubmit={(event) => { event.preventDefault(); split(); }}>
        <label>Source split time<input type="number" step="0.01" value={splitAt} onChange={(event) => setSplitAt(event.target.value)} required /></label>
        <button type="submit">Confirm split</button><button type="button" onClick={() => setSplitKey('')}>Cancel</button>
      </form>}
      <label>Export title<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <div className={styles.actions}>
        <button type="button" disabled={!analysis?.beats.length || !clips.length} onClick={snap}>Snap cuts to beats</button>
        <button type="button" onClick={saveDraft}>Save browser draft</button><button type="button" onClick={restoreDraft}>Restore draft</button>
        <button type="button" disabled={!clips.length || Boolean(busy)} onClick={() => void exportVideo()}>Export MP4</button>
      </div>
      {result && <video controls src={result} />}
    </div>}
    {message && <p role="status">{message}</p>}
  </section>;
}
