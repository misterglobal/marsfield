"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth-context";
import { api, ApiRequestError } from "@/lib/api";
import styles from "./transform.module.css";

type Mode = "motion" | "edit";
type Kind = "image" | "video";
type Asset = {
  id: string; storageObjectId: string | null; url: string; type: Kind; thumbnailUrl?: string | null;
  storageObject?: { mimeType?: string };
  prediction?: { prompt?: string };
  project?: { name?: string };
  name?: string;
};
type Project = { id: string; name: string };
type Quote = { credits: number; inspected: { duration: number } };
type Job = { id: string; status: string; output_url?: string; error?: string; credits_charged?: number; asset_id?: string };
const EDIT_TARGETS = ["Person", "Wardrobe", "Object", "Background", "Look"] as const;

function assetLabel(asset: Asset) {
  const title = asset.name || asset.prediction?.prompt?.trim().slice(0, 70) || `${asset.type === "image" ? "Image" : "Clip"} · ${asset.id.slice(0, 8)}`;
  return asset.project?.name ? `${title} · ${asset.project.name}` : title;
}

function loadTrackedJob(key: string): Job | null {
  if (typeof window === "undefined") return null;
  try {
    const id = sessionStorage.getItem(key);
    return id ? { id, status: "processing" } : null;
  } catch { return null; }
}

function isActive(job: Job | null) {
  return Boolean(job && !["succeeded", "failed", "canceled", "cancelled"].includes(job.status));
}

export function TransformWorkspace({ initialProject, initialAsset, initialTarget, onNavigate }: { initialProject: string; initialAsset: string; initialTarget: string; onNavigate?: (view: 'assets' | 'characters') => void }) {
  const { user } = useAuth();
  return (
    <div className={styles.workspace}>
      <header className={styles.hero}>
        {!onNavigate && <Link href="/studio-v2" className={styles.back}>← Studio V2</Link>}
        <p className={styles.eyebrow}>Marsfield / Video tools</p>
        <h1>Video Transform</h1>
        <p>Carry the motion into a new scene, or edit one part of the original shot.</p>
        {initialTarget && (onNavigate ? <button type="button" onClick={() => onNavigate('characters')}>Characters &amp; Looks</button> : <Link className={styles.back} href={initialProject ? `/characters?project_id=${encodeURIComponent(initialProject)}` : "/characters"}>← Characters &amp; Looks</Link>)}
      </header>
      {user ? <TransformForm key={user.id} userId={user.id} initialProject={initialProject} initialAsset={initialAsset} initialTarget={initialTarget} onNavigate={onNavigate} />
        : <p className={styles.panel}>Sign in to select clips from your library or upload your own.</p>}
    </div>
  );
}

function TransformForm({ userId, initialProject, initialAsset, initialTarget, onNavigate }: { userId: string; initialProject: string; initialAsset: string; initialTarget: string; onNavigate?: (view: 'assets' | 'characters') => void }) {
  const jobKey = `marsfield-video-transform:${userId}`;
  const [mode, setMode] = useState<Mode>("motion");
  const [quality, setQuality] = useState<"standard" | "pro">("standard");
  const [target, setTarget] = useState<typeof EDIT_TARGETS[number]>("Object");
  const [sourceId, setSourceId] = useState(initialAsset);
  const [referenceId, setReferenceId] = useState(initialTarget);
  const [projectId, setProjectId] = useState(initialProject);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [direction, setDirection] = useState("");
  const [keepSound, setKeepSound] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [failure, setFailure] = useState("");
  const [loadFailure, setLoadFailure] = useState("");
  const [trackingWarning, setTrackingWarning] = useState("");
  const [quote, setQuote] = useState<(Quote & { key: string }) | null>(null);
  const [quotePending, setQuotePending] = useState(false);
  const [upload, setUpload] = useState<Kind | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [job, setJob] = useState<Job | null>(() => loadTrackedJob(jobKey));
  const lock = useRef(false);
  const source = assets.find((asset) => asset.id === sourceId && asset.type === "video");
  const reference = assets.find((asset) => asset.id === referenceId && asset.type === "image");
  const project = projects.find((p) => p.id === projectId);
  const busy = submitting || isActive(job);
  const quoteKey = JSON.stringify([mode, source?.storageObjectId, quality]);
  const currentQuote = quote?.key === quoteKey ? quote : null;
  const trackedId = isActive(job) ? job?.id : undefined;

  useEffect(() => {
    let alive = true;
    void Promise.all([api.getAssets(), api.getProjects()]).then(([ownedAssets, ownedProjects]) => {
      if (!alive) return;
      setAssets((ownedAssets as Asset[]).filter((asset) => asset.storageObjectId && ["image", "video"].includes(asset.type)));
      setProjects(ownedProjects as Project[]);
    }).catch(() => { if (alive) setLoadFailure("Could not load the library or projects. Refresh to try again."); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!trackedId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function track() {
      try {
        const update: Job = await api.getPrediction(trackedId!, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setTrackingWarning("");
        setJob((previous) => ({ ...previous, ...update }));
        if (isActive(update)) timer = setTimeout(track, 5000);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiRequestError && error.status === 404) {
          try { sessionStorage.removeItem(jobKey); } catch { /* tracking still works without storage */ }
          setJob((previous) => previous ? { ...previous, status: "failed", error: "This job is no longer available." } : null);
          return;
        }
        setTrackingWarning("Can’t reach job status right now. Still checking.");
        timer = setTimeout(track, 10000);
      }
    }
    void track();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [jobKey, trackedId]);

  const workflow = mode === "motion" ? "motion-transfer" : "video-edit";
  const model = mode === "motion" ? "kwaivgi/kling-v3-motion-control" : "kwaivgi/kling-v3-omni-video";
  const canSpecifyEdit = Boolean(direction.trim() || reference);
  const ready = Boolean(source && currentQuote && confirmed && (mode === "motion" ? reference : canSpecifyEdit));

  async function checkCredits() {
    if (!source?.storageObjectId || quotePending || busy) return;
    setFailure("");
    setQuotePending(true);
    setQuote(null);
    try {
      const value: Quote = await api.quoteGeneration({ workflow, model, params: { mode: quality, reference_video_id: source.storageObjectId } });
      setQuote({ ...value, key: quoteKey });
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Could not check the credit cost.");
    } finally { setQuotePending(false); }
  }

  async function uploadAsset(file: File, type: Kind) {
    if (upload || busy) return;
    const allowed = type === "video" ? ["video/mp4", "video/quicktime"] : ["image/jpeg", "image/png"];
    if (!allowed.includes(file.type) || file.size > (type === "video" ? 100 : 10) * 1024 * 1024 || file.size === 0) {
      setFailure(type === "video" ? "Choose an MP4 or MOV up to 100 MB." : "Choose a JPG or PNG up to 10 MB.");
      return;
    }
    setFailure("");
    setUpload(type);
    setUploadProgress(0);
    try {
      const result = await api.uploadFile(file, "generation-reference", setUploadProgress);
      const asset: Asset = { id: result.asset_id, storageObjectId: result.id, url: result.url, type, name: file.name };
      setAssets((previous) => [asset, ...previous.filter((value) => value.id !== asset.id)]);
      if (type === "video") { setSourceId(asset.id); setConfirmed(false); }
      else { setReferenceId(asset.id); setConfirmed(false); }
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Could not upload the file.");
    } finally { setUpload(null); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || !source?.storageObjectId || !currentQuote || lock.current || busy || upload || quotePending) return;
    lock.current = true;
    setSubmitting(true);
    setFailure("");
    const prompt = mode === "motion" ? direction.trim()
      : `Edit only the selected ${target.toLowerCase()} in <<<video_1>>>${reference ? " to match <<<image_1>>>" : ""}.${direction.trim() ? ` ${direction.trim()}` : ""} Preserve the original motion, camera, timing, and all other elements.`;
    try {
      const submitted: Job = await api.generate({
        workflow, model, prompt, project_id: project?.id, max_credits: currentQuote.credits,
        params: {
          mode: quality, reference_video_id: source.storageObjectId, keep_original_sound: keepSound,
          ...(mode === "motion"
            ? { reference_image_id: reference?.storageObjectId }
            : { reference_image_ids: reference?.storageObjectId ? [reference.storageObjectId] : [] }),
        },
      });
      try { sessionStorage.setItem(jobKey, submitted.id); } catch { /* tracking still works without storage */ }
      setJob(submitted);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) setQuote(null);
      setFailure(error instanceof Error ? error.message : "Could not submit this transformation.");
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.layout}>
      <form onSubmit={submit} className={styles.panel}>
        <fieldset disabled={busy || Boolean(upload) || quotePending}>
          <legend>Choose what to transform</legend>
          <div className={styles.modes} role="group" aria-label="Transformation mode">
            <button type="button" aria-pressed={mode === "motion"} onClick={() => { if (mode !== "motion") { setMode("motion"); setDirection(""); setFailure(""); } }}>
              <strong>Transfer motion</strong><span>Use the performance, rebuild the scene.</span>
            </button>
            <button type="button" aria-pressed={mode === "edit"} onClick={() => { if (mode !== "edit") { setMode("edit"); setDirection(""); setFailure(""); } }}>
              <strong>Edit this shot</strong><span>Change one element in the original clip.</span>
            </button>
          </div>

          <div className={styles.inputGrid}>
            <div>
              <label htmlFor="transform-source">Source clip</label>
              <select id="transform-source" value={source?.id || ""} onChange={(event) => { setSourceId(event.target.value); setConfirmed(false); }}>
                <option value="">Choose a video from your library</option>
                {assets.filter((asset) => asset.type === "video").map((asset) => <option key={asset.id} value={asset.id}>{assetLabel(asset)}</option>)}
              </select>
              <label className={styles.file}>Upload a source clip
                <input type="file" accept="video/mp4,video/quicktime,.mp4,.mov" onChange={(event) => {
                  const file = event.target.files?.[0]; event.target.value = ""; if (file) void uploadAsset(file, "video");
                }} />
              </label>
              <small>{mode === "motion" ? "MP4 or MOV, 3–30 seconds. One clearly visible performer works best." : "MP4 or MOV, at least 3 seconds and under 9.8 seconds."}</small>
            </div>
            <div>
              <label htmlFor="transform-reference">{mode === "motion" ? "Target frame" : "Replacement reference (optional)"}</label>
              <select id="transform-reference" value={reference?.id || ""} onChange={(event) => { setReferenceId(event.target.value); setConfirmed(false); }}>
                <option value="">Choose an image from your library</option>
                {assets.filter((asset) => asset.type === "image" && (!asset.storageObject?.mimeType || ["image/jpeg", "image/png"].includes(asset.storageObject.mimeType))).map((asset) =>
                  <option key={asset.id} value={asset.id}>{assetLabel(asset)}</option>)}
              </select>
              <label className={styles.file}>Upload a reference image
                <input type="file" accept="image/jpeg,image/png,.jpeg,.jpg,.png" onChange={(event) => {
                  const file = event.target.files?.[0]; event.target.value = ""; if (file) void uploadAsset(file, "image");
                }} />
              </label>
              <small>{mode === "motion" ? "Use a JPG or PNG that shows the character and the setting or look you want." : "Use a JPG or PNG if you want a visual match, or describe the change below."}</small>
            </div>
          </div>

          {mode === "edit" && <div><label htmlFor="transform-target">What should change?</label>
            <select id="transform-target" value={target} onChange={(event) => setTarget(event.target.value as typeof target)}>
              {EDIT_TARGETS.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>}
          <div>
            <label htmlFor="transform-direction">{mode === "motion" ? "Direction (optional)" : "Describe the edit"}</label>
            <textarea id="transform-direction" rows={3} maxLength={1500} value={direction} onChange={(event) => setDirection(event.target.value)}
              placeholder={mode === "motion" ? "Keep the rooftop setting as the character follows the reference movement." : "Replace the red mug on the desk with a clear glass. Leave the hand and camera movement alone."} />
          </div>

          <div className={styles.inputGrid}>
            <div><label htmlFor="transform-quality">Quality</label>
              <select id="transform-quality" value={quality} onChange={(event) => setQuality(event.target.value as typeof quality)}>
                <option value="standard">Standard · 720p</option><option value="pro">Pro · 1080p</option>
              </select></div>
            <div><label htmlFor="transform-project">Save to project</label>
              <select id="transform-project" value={project?.id || ""} onChange={(event) => setProjectId(event.target.value)}>
                <option value="">Asset Library only</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select></div>
          </div>
          <label className={styles.check}><input type="checkbox" checked={keepSound} onChange={(event) => setKeepSound(event.target.checked)} /> Keep source audio</label>
          <label className={styles.check}><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I have permission to use this footage and any likenesses in my references.</label>
          <div className={styles.buttons}>
            <button type="button" disabled={!source} onClick={() => void checkCredits()}>{quotePending ? "Checking…" : "Check credits"}</button>
            {currentQuote && <span role="status">{currentQuote.credits} credits · {currentQuote.inspected.duration.toFixed(1)}s source</span>}
            <button className={styles.primary} type="submit" disabled={!ready || busy}>Generate video</button>
          </div>
          <small>{mode === "edit" ? "The credit quote is based on the edit model’s 15-second request. Generative edits can affect surrounding details." : "Credits are quoted from source duration and quality. Check the result for motion and identity fidelity."}</small>
        </fieldset>
        {upload && <p role="status">Uploading {upload}: {uploadProgress}%</p>}
        {(loadFailure || failure) && <p role="alert" className={styles.error}>{failure || loadFailure}</p>}
      </form>

      <section className={styles.panel} aria-label="Transformation preview">
        <h2>Preview</h2>
        <div className={styles.previews}>
          <div><h3>Source clip</h3>{source ? <video controls preload="metadata" src={source.url} aria-label="Source clip preview" /> : <p>Choose a source clip.</p>}</div>
          {reference && <div><h3>{mode === "motion" ? "Target frame" : "Replacement reference"}</h3>
            <Image src={reference.thumbnailUrl || reference.url} width={480} height={270} className={styles.previewImage} alt="Selected reference" unoptimized /></div>}
          <div><h3>Result</h3>
            {job?.status === "succeeded" && job.output_url ? <>
              <video controls preload="metadata" src={job.output_url} aria-label="Transformed video" />
              {onNavigate ? <button type="button" onClick={() => onNavigate('assets')}>Open in Asset Library</button> : <Link href="/library">Open in Asset Library</Link>}
            </> : busy ? <p role="status">Transforming your video. You can reload this tab and keep tracking the job.</p>
              : job?.error ? <p role="alert" className={styles.error}>{job.error}</p>
                : job ? <p>No video returned. Check the library or try again.</p> : <p>Your transformed video appears here.</p>}
            {trackingWarning && <p role="status">{trackingWarning}</p>}
          </div>
        </div>
      </section>
    </div>
  );
}
