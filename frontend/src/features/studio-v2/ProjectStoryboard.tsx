"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { isGenerating, ShotAnimation, type VideoAttempt } from "./ShotAnimation";
import type { GenerationJob } from "./types";
import styles from "./studio-v2.module.css";
import { SceneManager } from './SceneManager';
import { StoryboardPromptAssistant } from './StoryboardPromptAssistant';

type ShotImage = { url: string; createdAt: string; predictionId?: string; cast?: { name: string; look: string; version: number } };
type Shot = {
  id: string;
  index: number;
  title: string | null;
  prompt: string | null;
  durationSeconds: number | null;
  latestAttempt?: { status: string; createdAt: string } | null;
  image?: ShotImage | null;
  suggestedMotion?: string;
  latestVideoAttempt?: VideoAttempt | null;
  video?: { url: string } | null;
};
type Status = "Not started" | "Generating" | "Ready" | "Failed" | "Cancelled";
type Storyboard = { scenes: Shot[] } | { unavailable: true };

function summarizeShot(shot: Shot, jobs: GenerationJob[], projectId: string): { image?: ShotImage; status: Status } {
  const local = jobs.filter((job) => job.projectId === projectId && job.storyboardSceneId === shot.id && job.action === "generate-image");
  const first = local[0];
  const latest = first && (!shot.latestAttempt || Date.parse(first.createdAt) >= Date.parse(shot.latestAttempt.createdAt))
    ? first.status : shot.latestAttempt?.status;
  const localImage = local.find((job) => job.status === "completed" && job.results[0]?.url)?.results[0];
  const image = localImage && (!shot.image || (shot.image.predictionId !== localImage.id
    && Date.parse(localImage.createdAt) > Date.parse(shot.image.createdAt)))
    ? { ...localImage, predictionId: localImage.id } : shot.image ?? undefined;
  const status: Status = isGenerating(latest) ? "Generating"
    : latest === "failed" ? "Failed"
    : latest === "canceled" || latest === "cancelled" ? "Cancelled"
    : image ? "Ready" : "Not started";
  return { image, status };
}

function ShotCard({
  shot, image, status, projectId, selected, onUseShot, onSave, onRefresh, onGenerationSubmitted, onCastShot,
}: {
  shot: Shot; image?: ShotImage; status: Status; projectId: string; selected: boolean;
  onCastShot: (id: string, prompt: string) => void;
  onUseShot: (id: string, prompt: string) => void; onSave: (id: string, prompt: string) => void; onRefresh: () => void; onGenerationSubmitted: () => void;
}) {
  const title = shot.title || `Shot ${shot.index + 1}`;
  const [draft, setDraft] = useState<string | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const saveRequest = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => () => saveRequest.current?.abort(), []);

  async function save() {
    if (draft === null || saveRequest.current) return;
    const controller = new AbortController();
    saveRequest.current = controller;
    setSaving(true);
    setMessage(null);
    try {
      const updated = await api.updateShotPrompt(projectId, shot.id, draft, controller.signal);
      if (!controller.signal.aborted) {
        onSave(shot.id, updated.prompt);
        setDraft(null);
        setMessage({ error: false, text: "Prompt saved. No image was generated." });
      }
    } catch (error) {
      if (!controller.signal.aborted) setMessage({ error: true, text: error instanceof Error ? error.message : "Could not save the prompt." });
    } finally {
      saveRequest.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return (
    <li className={styles.shot} data-shot-status={status}>
      <div className={styles.shotHeader}>
        <span className={styles.eyebrow}>Shot {shot.index + 1}{shot.durationSeconds ? ` · ${shot.durationSeconds}s` : ""}</span>
        <span className={styles.shotBadge} aria-live="polite">{status}</span>
      </div>
      <h3>{title}</h3>
      {image ? <Image src={image.url} alt={`Generated image for ${title}`} width={480} height={270} unoptimized className={styles.shotImage} />
        : <p className={styles.shotPrompt}>{shot.prompt || "No image prompt yet."}</p>}
      {image?.cast && <p className={styles.shotSelection}>{image.cast.name} · {image.cast.look} · Portrait v{image.cast.version}</p>}
      {draft !== null ? (
        <form onSubmit={(event) => { event.preventDefault(); void save(); }} className={styles.shotEdit}>
          <label htmlFor={`shot-prompt-${shot.id}`}>Prompt for {title}</label>
          <textarea id={`shot-prompt-${shot.id}`} value={draft} rows={4} maxLength={8000} disabled={saving} onChange={(event) => setDraft(event.target.value)} />
          <div className={styles.shotActions}>
            <button type="submit" disabled={saving || draft.trim() === (shot.prompt ?? "").trim()}>{saving ? "Saving…" : "Save prompt"}</button>
            <button type="button" disabled={saving} onClick={() => { setDraft(null); setMessage(null); }}>Cancel edit</button>
          </div>
        </form>
      ) : (
        <div className={styles.shotActions}>
          <button type="button" onClick={() => { setDraft(shot.prompt ?? ""); setMessage(null); }}>Edit prompt</button>
          <button type="button" onClick={() => onCastShot(shot.id, shot.prompt || '')}>Cast character</button>
          {shot.prompt?.trim() && (
            <button type="button" onClick={() => onUseShot(shot.id, shot.prompt ?? "")}>{selected ? "Reload shot prompt" : "Use shot prompt"}</button>
          )}
          {selected && <span className={styles.shotSelection}>In composer</span>}
        </div>
      )}
      {message && <p role={message.error ? "alert" : "status"}>{message.text}</p>}
      <ShotAnimation title={title} projectId={projectId} sceneId={shot.id} frameId={image?.predictionId} imageUrl={image?.url}
        suggestedMotion={shot.suggestedMotion} video={shot.video} latestAttempt={shot.latestVideoAttempt} onRefresh={onRefresh} onGenerationSubmitted={onGenerationSubmitted} />
    </li>
  );
}

export function ProjectStoryboard({
  projectId, jobs, selectedSceneId, onUseShot, onGenerationSubmitted, onCastShot,
}: {
  projectId: string; jobs: GenerationJob[]; selectedSceneId: string | null;
  onUseShot: (id: string, prompt: string) => void;
  onGenerationSubmitted: () => void;
  onCastShot: (id: string, prompt: string) => void;
}) {
  const [result, setResult] = useState<Storyboard | null>(null);
  const [savedPrompts, setSavedPrompts] = useState<Record<string, string>>({});
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [refreshWarning, setRefreshWarning] = useState(false);
  const [refreshing, setRefreshing] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let consecutiveFailures = 0;
    async function refresh() {
      setRefreshing(true);
      try {
        const response: { scenes?: Shot[] } = await api.getProjectStoryboard(projectId, controller.signal);
        if (controller.signal.aborted) return;
        const scenes = (response.scenes ?? []).slice().sort((a, b) => a.index - b.index);
        setResult({ scenes });
        setRefreshWarning(false);
        consecutiveFailures = 0;
        if (scenes.some((scene) => isGenerating(scene.latestAttempt?.status) || isGenerating(scene.latestVideoAttempt?.status))) {
          timer = setTimeout(refresh, 5000);
        }
      } catch {
        if (!controller.signal.aborted) {
          setRefreshWarning(true);
          setResult((current) => current ?? { unavailable: true });
          if (++consecutiveFailures < 3) timer = setTimeout(refresh, 5000);
        }
      } finally {
        if (!controller.signal.aborted) setRefreshing(false);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [projectId, revision]);

  const cards = result && "scenes" in result ? result.scenes.map((scene) => {
    const shot = { ...scene, prompt: savedPrompts[scene.id] ?? scene.prompt };
    return { shot, ...summarizeShot(shot, jobs, projectId) };
  }) : [];
  const refreshShots = () => { setRefreshing(true); setSavedPrompts({}); setRevision((n) => n + 1); };
  const readyCount = cards.filter((card) => card.image).length;
  const visible = onlyMissing ? cards.filter((card) => !card.image) : cards;

  return (
    <section className={styles.storyboard} aria-labelledby="studio-storyboard-title">
      <header>
        <span className={styles.eyebrow}>Project shots</span>
        <h2 id="studio-storyboard-title">Storyboard</h2>
        <p>Edit a shot prompt here, then load it into the composer to generate. Saving never uses credits.</p>
      </header>
      <div className={styles.shotToolbar}>
        {result && "scenes" in result && <span role="status">{readyCount} of {cards.length} shots ready</span>}
        <button type="button" className={styles.storyboardToggle} aria-pressed={onlyMissing} onClick={() => setOnlyMissing(!onlyMissing)}>Needs image</button>
        <button type="button" className={styles.storyboardToggle} onClick={refreshShots}>Refresh shots</button>
      </div>
      {result && "scenes" in result && <StoryboardPromptAssistant projectId={projectId}
        disabled={refreshing || refreshWarning || cards.length === 0}
        scenes={cards.map((card) => card.shot)} onCreditsChanged={onGenerationSubmitted} onSave={(id, prompt) => {
          setSavedPrompts((current) => ({ ...current, [id]: prompt }));
          if (selectedSceneId === id) onUseShot(id, prompt);
        }} />}
      <SceneManager projectId={projectId} scenes={cards.map((card) => card.shot)} onRefresh={refreshShots}
        disabled={refreshing || refreshWarning || !result || !('scenes' in result)} />
      {result === null ? <p role="status">Loading storyboard…</p>
        : "unavailable" in result ? <p role="alert">Could not load this storyboard. Refresh shots to try again.</p>
        : cards.length === 0 ? <p>No shots yet.</p>
        : visible.length === 0 ? <p>Every shot has an image.</p>
        : <ol className={styles.shotGrid}>
          {visible.map(({ shot, image, status }) => (
            <ShotCard key={shot.id} shot={shot} image={image} status={status} projectId={projectId}
              selected={selectedSceneId === shot.id} onCastShot={onCastShot} onUseShot={onUseShot} onRefresh={refreshShots} onGenerationSubmitted={onGenerationSubmitted}
              onSave={(id, prompt) => {
                setSavedPrompts((prompts) => ({ ...prompts, [id]: prompt }));
                if (selectedSceneId === id) onUseShot(id, prompt);
              }} />
          ))}
        </ol>}
      {refreshWarning && result && "scenes" in result && <p role="alert">Could not refresh shots. Showing the last loaded storyboard.</p>}
    </section>
  );
}
