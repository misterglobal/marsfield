"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/api";
import styles from "./studio-v2.module.css";

export type VideoAttempt = { id: string; status: string; createdAt: string };

const MODEL = "xai/grok-imagine-video-1.5";
const DURATION = 5;

export function isGenerating(status?: string) {
  return status === "queued" || status === "starting" || status === "processing" || status === "pending";
}

export function ShotAnimation({
  title, projectId, sceneId, frameId, video, latestAttempt, onRefresh,
}: {
  title: string;
  projectId: string;
  sceneId: string;
  frameId?: string;
  video?: { url: string } | null;
  latestAttempt?: VideoAttempt | null;
  onRefresh: () => void;
}) {
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [motion, setMotion] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [accepted, setAccepted] = useState<{ id: string; createdAt?: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const requestInFlight = useRef(false);
  const awaitingRefresh = Boolean(accepted && latestAttempt?.id !== accepted.id
    && (!latestAttempt || !accepted.createdAt || Date.parse(latestAttempt.createdAt) < Date.parse(accepted.createdAt)));
  const busy = submitting || awaitingRefresh || isGenerating(latestAttempt?.status);
  const frameChanged = selectedFrameId !== null && selectedFrameId !== frameId;
  const videoStatus = busy ? "Video generating"
    : latestAttempt?.status === "failed" ? (video ? "Latest video attempt failed" : "Video failed")
    : ["cancelled", "canceled"].includes(latestAttempt?.status ?? "") ? "Latest video attempt cancelled"
    : video ? "Video ready" : null;

  async function submit() {
    if (busy || requestInFlight.current || frameChanged || !selectedFrameId || !motion.trim()) return;
    requestInFlight.current = true;
    setSubmitting(true);
    setMessage(null);
    try {
      const response = await api.generate({
        workflow: "image-to-video",
        model: MODEL,
        project_id: projectId,
        storyboard_scene_id: sceneId,
        storyboard_image_prediction_id: selectedFrameId,
        prompt: motion.trim(),
        params: { duration: DURATION, resolution: "720p", aspect_ratio: "auto" },
      }) as { id: string; created_at?: string };
      setAccepted({ id: response.id, createdAt: response.created_at });
      setSelectedFrameId(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not submit this video.");
    } finally {
      setSubmitting(false);
      requestInFlight.current = false;
      onRefresh();
    }
  }

  if (!frameId && !video && !videoStatus && selectedFrameId === null) return null;

  return (
    <div className={styles.shotVideoPanel}>
      {videoStatus && <span className={styles.shotSelection} role="status">{videoStatus}</span>}
      {video && <video className={styles.shotVideo} key={video.url} src={video.url} controls preload="none" aria-label={`Latest video for ${title}`} />}
      {selectedFrameId !== null ? (
        <form className={styles.shotEdit} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <label htmlFor={`shot-motion-${sceneId}`}>Motion prompt for {title}</label>
          <textarea id={`shot-motion-${sceneId}`} value={motion} maxLength={2000} rows={3}
            placeholder="Describe how the subject or camera should move."
            disabled={busy} onChange={(event) => setMotion(event.target.value)} />
          <p>Uses this shot’s image as the first frame. {DURATION}s · 720p · estimated 10 credits.</p>
          {frameChanged && <p role="alert">The starting image changed. Close this form and reopen it to use the new image.</p>}
          <div className={styles.shotActions}>
            <button type="submit" disabled={busy || frameChanged || !motion.trim()}>Generate video</button>
            <button type="button" disabled={submitting} onClick={() => { setSelectedFrameId(null); setMessage(null); }}>Close video form</button>
          </div>
        </form>
      ) : frameId && (
        <button type="button" disabled={busy} onClick={() => { setSelectedFrameId(frameId); setMessage(null); }}>Animate image</button>
      )}
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
