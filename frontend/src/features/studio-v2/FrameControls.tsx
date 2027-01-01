'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import styles from './studio-v2.module.css';

type Asset = { id: string; url: string; thumbnailUrl?: string | null; type: string; storageObjectId?: string | null };

export function FrameControls({ projectId, sceneId, imageUrl, videoUrl, prompt, disabled, onSubmitted }: {
  projectId: string; sceneId: string; imageUrl?: string; videoUrl?: string; prompt: string; disabled: boolean; onSubmitted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [images, setImages] = useState<Asset[]>([]);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [motion, setMotion] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function loadFrames() {
    setBusy(true); setMessage('');
    try {
      const assets: Asset[] = await api.getAssets();
      const owned = assets.filter((asset) => asset.type === 'image' && asset.storageObjectId);
      setImages(owned);
      const match = owned.find((asset) => asset.url === imageUrl || asset.thumbnailUrl === imageUrl);
      setFirst(match?.id || ''); setLast(''); setMotion(prompt); setOpen(true);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load frames.'); }
    finally { setBusy(false); }
  }

  async function saveFinalFrame() {
    setBusy(true); setMessage('Saving final frame...');
    try {
      const assets: Asset[] = await api.getAssets(projectId);
      const video = assets.find((asset) => asset.type === 'video' && asset.url === videoUrl);
      if (!video) throw new Error('Could not find the owned video asset. Refresh the storyboard.');
      const job = await api.createVideoThumbnailStills(video.id, { last_frame: true });
      for (let i = 0; i < 90; i++) {
        const status = await api.getPrediction(job.predictions[0].id);
        if (status.status === 'succeeded') {
          setMessage('Final frame saved to the library. Open frame controls on the next shot to select it.');
          return;
        }
        if (status.status === 'failed') throw new Error(status.error || 'Frame extraction failed.');
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      setMessage('Frame extraction is still processing. Check the library shortly.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save frame.'); }
    finally { setBusy(false); }
  }

  async function generate() {
    if (!first && !last) return;
    setBusy(true); setMessage('');
    try {
      const firstId = images.find((asset) => asset.id === first)?.storageObjectId;
      const lastId = images.find((asset) => asset.id === last)?.storageObjectId;
      await api.generate({ workflow: 'multimodal-video', model: 'bytedance/seedance-2.0', project_id: projectId,
        storyboard_scene_id: sceneId, prompt: motion.trim(), params: { duration: 5, resolution: '720p', aspect_ratio: 'adaptive',
          first_frame_image_id: firstId || undefined, last_frame_image_id: lastId || undefined } });
      setOpen(false); setMessage('Video submitted.'); onSubmitted();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Video generation failed.'); }
    finally { setBusy(false); }
  }

  return <div className={styles.shotVideoPanel}>
    {videoUrl && <button type="button" disabled={busy || disabled} onClick={() => void saveFinalFrame()}>Save final frame</button>}
    {!open ? <button type="button" disabled={busy || disabled} onClick={() => void loadFrames()}>Generate with frame controls</button> : <form className={styles.shotEdit} onSubmit={(event) => { event.preventDefault(); void generate(); }}>
      {([['First frame', first, setFirst], ['Last frame', last, setLast]] as const).map(([label, value, setter]) => <label key={label}>{label}
        <select value={value} onChange={(event) => setter(event.target.value)} disabled={busy}>
          <option value="">None</option>{images.map((asset) => <option key={asset.id} value={asset.id}>{asset.id.slice(0, 8)}</option>)}
        </select>
      </label>)}
      {first && <img src={images.find((asset) => asset.id === first)?.thumbnailUrl || images.find((asset) => asset.id === first)?.url} alt="Selected first frame" className={styles.shotImage} />}
      {last && <img src={images.find((asset) => asset.id === last)?.thumbnailUrl || images.find((asset) => asset.id === last)?.url} alt="Selected last frame" className={styles.shotImage} />}
      <label>Motion prompt<textarea value={motion} maxLength={2000} onChange={(event) => setMotion(event.target.value)} /></label>
      <small>Seedance · 5 seconds · 720p</small>
      <button type="submit" disabled={busy || disabled || !motion.trim() || (!first && !last)}>Generate video</button>
      <button type="button" disabled={busy} onClick={() => setOpen(false)}>Close</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </div>;
}
