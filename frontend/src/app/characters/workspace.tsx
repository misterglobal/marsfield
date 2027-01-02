"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth-context";
import { api, ApiRequestError } from "@/lib/api";
import base from "../transform/transform.module.css";
import styles from "./characters.module.css";

type Look = { id: string; name: string; wardrobe: string };
type Character = {
  id: string; name: string; looks: Look[];
  portrait: { id: string; version: number; url: string } | null;
};
type Kind = "frame" | "sheet";
type Job = { id: string; status: string; output_url?: string; asset_id?: string; asset_url?: string; asset_stored?: boolean; error?: string };
type Tracked = Job & { kind: Kind; name: string; look: string; projectId?: string };
const model = "google/nano-banana-2";
const workflow = "text-to-image";
const details = "Full-body shot, eye-level camera, clear face, soft natural light.";

function active(job: Job | null) {
  return Boolean(job && (!["succeeded", "failed", "canceled", "cancelled"].includes(job.status)
    || (job.status === "succeeded" && !job.asset_id)));
}

function storedJob(key: string): Tracked | null {
  try { return JSON.parse(sessionStorage.getItem(key) || "null"); }
  catch { return null; }
}

export function CharacterWorkspace({ projectId, sceneId, onNavigate }: { projectId: string; sceneId: string; onNavigate?: (view: 'assets' | 'transform', target?: string) => void }) {
  const { user } = useAuth();
  const studioQuery = new URLSearchParams();
  if (projectId) studioQuery.set("project_id", projectId);
  if (sceneId) studioQuery.set("view", "storyboard");
  return (
    <div className={base.workspace}>
      <header className={base.hero}>
        {!onNavigate && <Link href={projectId ? `/studio-v2?${studioQuery}` : "/studio-v2"} className={base.back}>← Studio V2</Link>}
        <p className={base.eyebrow}>Marsfield / Production</p>
        <h1>Characters &amp; Looks</h1>
        <p>Keep the same character. Change the wardrobe, build a turnaround sheet, or prepare the next shot.</p>
      </header>
      {user
        ? <CharacterForm key={`${user.id}:${projectId}:${sceneId}`} userId={user.id} projectId={projectId} sceneId={sceneId} onNavigate={onNavigate} />
        : <p className={base.panel}>Sign in to use your approved characters.</p>}
    </div>
  );
}

function CharacterForm({ userId, projectId, sceneId, onNavigate }: { userId: string; projectId: string; sceneId: string; onNavigate?: (view: 'assets' | 'transform', target?: string) => void }) {
  const trackingKey = `marsfield-character-output:${userId}`;
  const [characters, setCharacters] = useState<Character[] | null>(null);
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [characterId, setCharacterId] = useState("");
  const [lookId, setLookId] = useState("");
  const [draft, setDraft] = useState<Look | null>(null);
  const [kind, setKind] = useState<Kind>("frame");
  const [ratio, setRatio] = useState("9:16");
  const [scene, setScene] = useState("");
  const [shot, setShot] = useState("");
  const [shotReady, setShotReady] = useState(!sceneId);
  const [shotError, setShotError] = useState("");
  const [generationBusy, setGenerationBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [quote, setQuote] = useState<{ key: string; credits: number } | null>(null);
  const [job, setJob] = useState<Tracked | null>(() => storedJob(trackingKey));
  const [trackingNote, setTrackingNote] = useState("");
  const lock = useRef(false);
  const character = characters?.find((item) => item.id === characterId) ?? characters?.[0];
  const look = character?.looks.find((item) => item.id === lookId) ?? character?.looks[0];
  const portrait = character?.portrait;
  const requiresShot = kind === "frame" && Boolean(sceneId);
  const parameters = { aspect_ratio: kind === "sheet" ? "16:9" : ratio, resolution: kind === "sheet" ? "2K" : "1K", output_format: "jpg", variations: 1 };
  const quoteKey = JSON.stringify([portrait?.id, look?.id, look?.wardrobe, kind, ratio]);
  const currentQuote = quote?.key === quoteKey ? quote.credits : undefined;
  const tracking = active(job);
  const pendingId = tracking ? job?.id : undefined;
  const generationDisabled = !portrait || !look || (requiresShot && !shotReady) || Boolean(draft) || generationBusy || tracking;

  useEffect(() => {
    const controller = new AbortController();
    void api.getStudioCharacters(controller.signal).then((items: Character[]) => {
      if (!controller.signal.aborted) { setCharacters(items); setLoadError(""); }
    }).catch(() => { if (!controller.signal.aborted) setLoadError("Could not load your characters."); });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (!projectId || !sceneId) return;
    const controller = new AbortController();
    void api.getProjectStoryboard(projectId, controller.signal).then((response: { scenes: { id: string; index: number; title: string | null; prompt: string | null }[] }) => {
      if (controller.signal.aborted) return;
      const selected = response.scenes.find((item) => item.id === sceneId);
      if (!selected) { setShotError("This storyboard shot is no longer available."); return; }
      setShot(selected.title || `Shot ${selected.index + 1}`);
      setScene((selected.prompt || "").slice(0, 1500));
      setShotReady(true);
    }).catch(() => { if (!controller.signal.aborted) setShotError("Could not load the storyboard shot. Refresh to try again."); });
    return () => controller.abort();
  }, [projectId, sceneId]);

  useEffect(() => {
    if (!pendingId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let polls = 0;
    async function update() {
      try {
        const next: Job = await api.getPrediction(pendingId!, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setTrackingNote("");
        if (next.status === "succeeded" && !next.asset_id && polls > 180) {
          next.status = "failed";
          next.error = "The result couldn’t be confirmed. Check the Asset Library before generating again.";
        }
        setJob((last) => {
          if (!last || last.id !== pendingId) return last;
          return { ...last, ...next };
        });
        if (active(next)) timer = setTimeout(update, 2000);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiRequestError && error.status === 404) {
          setJob((last) => last ? { ...last, status: "failed", error: "This job is no longer available." } : null);
          return;
        }
        setTrackingNote("Still checking. If you leave, look for the result in Assets.");
        timer = setTimeout(update, 5000);
      } finally { polls += 1; }
    }
    void update();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [pendingId]);

  useEffect(() => {
    if (job) {
      try { sessionStorage.setItem(trackingKey, JSON.stringify(job)); } catch { /* the asset still lands in the library */ }
    }
  }, [job, trackingKey]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!character || !draft || lock.current) return;
    lock.current = true;
    setSaving(true);
    setError("");
    try {
      const item: Look = await api.saveStudioLook(character.id, draft.id, { name: draft.name, wardrobe: draft.wardrobe });
      setCharacters((current) => current?.map((entry) => entry.id !== character.id ? entry : {
        ...entry, looks: draft.id ? entry.looks.map((old) => old.id === item.id ? item : old) : [...entry.looks, item],
      }) ?? []);
      setLookId(item.id);
      setDraft(null);
      setNotice("Look saved. No credits used.");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save the look."); }
    finally { lock.current = false; setSaving(false); }
  }

  async function requestQuote() {
    if (generationDisabled || lock.current) return;
    lock.current = true;
    setGenerationBusy(true);
    setError("");
    try {
      const result: { credits: number } = await api.quoteGeneration({ workflow, model, params: parameters });
      setQuote({ key: quoteKey, credits: result.credits });
    } catch (error) { setError(error instanceof Error ? error.message : "Could not check the credit cost."); }
    finally { lock.current = false; setGenerationBusy(false); }
  }

  async function generate() {
    if (generationDisabled || !character || !portrait || !look || currentQuote === undefined || lock.current) return;
    lock.current = true;
    setGenerationBusy(true);
    setError("");
    try {
      const response: Job = await api.generate({
        workflow, model, params: parameters,
        prompt: kind === "frame" ? scene : "",
        project_id: projectId || undefined,
        storyboard_scene_id: kind === "frame" ? sceneId || undefined : undefined,
        character_look_id: look.id, character_version_id: portrait.id, character_output: kind, max_credits: currentQuote,
      });
      setJob({ ...response, kind, name: character.name, look: look.name, projectId });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) setQuote(null);
      setError(error instanceof Error ? error.message : "Could not start generation.");
    } finally { lock.current = false; setGenerationBusy(false); }
  }

  const resultUrl = job?.asset_url || job?.output_url;
  const transformQuery = new URLSearchParams();
  if (job?.projectId) transformQuery.set("project_id", job.projectId);
  if (job?.asset_id) transformQuery.set("target", job.asset_id);
  return (
    <div className={base.layout}>
      <div className={styles.stack}>
        <section className={base.panel} aria-labelledby="character-title">
          <div className={styles.sectionHead}><div><span>01 / CAST</span><h2 id="character-title">Approved character</h2></div><Link href="/influencer">Manage characters ↗</Link></div>
          {loadError ? <p role="alert">{loadError} <button type="button" onClick={() => setRevision((n) => n + 1)}>Retry</button></p>
            : !characters ? <p role="status">Loading characters…</p>
            : !character ? <p>No approved characters yet. <Link href="/influencer">Create a character and approve a portrait.</Link></p>
            : <div className={styles.cast}>
              {portrait && <Image className={styles.portrait} src={portrait.url} width={88} height={100} alt={`Approved portrait of ${character.name}`} unoptimized />}
              <div>
                <label htmlFor="character-select">Character</label>
                <select id="character-select" value={character.id} disabled={saving} onChange={(event) => { setCharacterId(event.target.value); setLookId(""); setDraft(null); setNotice(""); setError(""); }}>
                  {characters.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
                </select>
                <small>{portrait ? `Approved portrait · Version ${portrait.version}` : "The approved portrait is missing from your Assets."}</small>
              </div>
            </div>}
        </section>
        {character && <section className={base.panel} aria-labelledby="looks-title">
          <div className={styles.sectionHead}><div><span>02 / WARDROBE</span><h2 id="looks-title">Saved looks</h2></div>
            <button type="button" disabled={saving || Boolean(draft)} onClick={() => { setDraft({ id: "", name: "", wardrobe: "" }); setNotice(""); }}>New look</button>
          </div>
          {look && <div className={styles.stack}>
            <div><label htmlFor="look-select">Look</label>
              <select id="look-select" value={look.id} disabled={Boolean(draft)} onChange={(event) => { setLookId(event.target.value); setNotice(""); setError(""); }}>
                {character.looks.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select></div>
            {!draft && <div className={styles.lookDetail}><p>{look.wardrobe}</p><button type="button" onClick={() => { setDraft({ ...look }); setNotice(""); }}>Edit look</button></div>}
          </div>}
          {!look && !draft && <p>Save a named outfit for this character. Include shoes, jewelry, or props they wear.</p>}
          {draft && <form className={styles.stack} onSubmit={save}>
            <div><label htmlFor="look-name">Look name</label><input id="look-name" required maxLength={80} value={draft.name} disabled={saving} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Downtown denim" /></div>
            <div><label htmlFor="look-wardrobe">Wardrobe and accessories</label><textarea id="look-wardrobe" required maxLength={600} rows={3} value={draft.wardrobe} disabled={saving} onChange={(event) => setDraft({ ...draft, wardrobe: event.target.value })} placeholder="Dark denim jacket, white tee, black boots, silver watch on left wrist…" /></div>
            <div className={base.buttons}><button type="button" disabled={saving} onClick={() => { setDraft(null); setError(""); }}>Cancel</button><button type="submit" disabled={saving || !draft.name.trim() || !draft.wardrobe.trim()}>{saving ? "Saving…" : "Save look"}</button></div>
          </form>}
          {notice && <p role="status">{notice}</p>}
          {draft && error && <p className={base.error} role="alert">{error}</p>}
        </section>}
        {character && <section className={base.panel} aria-labelledby="output-title">
          <div className={styles.sectionHead}><div><span>03 / OUTPUT</span><h2 id="output-title">Prepare a reference</h2></div></div>
          <fieldset disabled={generationBusy || tracking}>
            <div className={base.modes} role="group" aria-label="Reference type">
              <button type="button" aria-pressed={kind === "frame"} onClick={() => { setKind("frame"); setError(""); }}><strong>Reference frame</strong><span>One scene for your next clip.</span></button>
              <button type="button" aria-pressed={kind === "sheet"} onClick={() => { setKind("sheet"); setError(""); }}><strong>Character sheet</strong><span>Body turnaround, face and accessory details.</span></button>
            </div>
            {kind === "frame" ? <>
              {requiresShot && <small>{shotReady ? `Saves to storyboard: ${shot}` : shotError || "Loading storyboard shot…"}</small>}
              <div><label htmlFor="character-scene">Scene and framing <small>(optional)</small></label><textarea id="character-scene" value={scene} placeholder={details} onChange={(event) => setScene(event.target.value)} maxLength={1500} rows={3} disabled={requiresShot && !shotReady} /></div>
              <div><label htmlFor="character-ratio">Aspect ratio</label><select id="character-ratio" value={ratio} onChange={(event) => setRatio(event.target.value)}><option value="9:16">9:16 Vertical</option><option value="16:9">16:9 Landscape</option><option value="1:1">1:1 Square</option></select></div>
            </> : <p>One landscape board with full-body front, back, and both side views, a face close-up, and close-ups of any listed accessories. Review the generated board for consistency.</p>}
            <div className={base.buttons}>
              {currentQuote === undefined
                ? <button type="button" disabled={generationDisabled} onClick={() => void requestQuote()}>{generationBusy ? "Checking…" : "Check credits"}</button>
                : <><span>{currentQuote} credits</span><button type="button" className={base.primary} disabled={generationDisabled} onClick={() => void generate()}>{kind === "sheet" ? "Generate character sheet" : "Generate reference frame"}</button></>}
            </div>
            {!draft && error && <p role="alert" className={base.error}>{error}</p>}
          </fieldset>
        </section>}
      </div>
      <section className={`${base.panel} ${styles.result}`} aria-labelledby="result-title">
        <div className={styles.sectionHead}><div><span>PREVIEW</span><h2 id="result-title">{job?.kind === "sheet" ? "Character sheet" : "Reference frame"}</h2></div>{onNavigate ? <button type="button" onClick={() => onNavigate('assets')}>Assets</button> : <Link href="/library">Assets ↗</Link>}</div>
        {!job ? <p>Your preview will appear here. Finished images also go to Assets.</p>
          : tracking ? <p role="status">{trackingNote || "Creating your reference and saving it to Assets…"}</p>
          : job.status !== "succeeded" || !resultUrl ? <p role="alert" className={base.error}>{job.error || "No image returned. Check Assets or try again."}</p>
          : <>
            <p>{job.name} · {job.look}</p>
            <Image className={styles.resultImage} src={resultUrl} alt={`${job.kind === "sheet" ? "Character turnaround sheet" : "Reference frame"} for ${job.name} in ${job.look}`} width={640} height={480} unoptimized />
            <div className={styles.resultActions}>
              {job.kind === "frame" && (job.asset_stored !== false
                ? onNavigate ? <button type="button" onClick={() => onNavigate('transform', job.asset_id)}>Use in Video Transform</button>
                  : <Link href={`/transform?${transformQuery}`}>Use in Video Transform →</Link>
                : <p>This frame did not save to media storage. Open the image to keep a copy before continuing.</p>)}
              <a href={resultUrl} target="_blank" rel="noreferrer">Open full image ↗</a>
            </div>
          </>}
      </section>
    </div>
  );
}
