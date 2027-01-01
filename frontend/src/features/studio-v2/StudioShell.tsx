"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/layout";
import { ProjectStoryboard } from "./ProjectStoryboard";
import { StudioCredits } from "./StudioCredits";
import { generateImage, type ImageModel } from "./generation-service";
import { getSelectedImageReferenceId } from "./image-reference";
import { EmptyState, IconButton, SegmentedControl, StudioRegion } from "./StudioPrimitives";
import { StudioProvider, useStudio } from "./state";
import type { WorkspaceView } from "./types";
import styles from "./studio-v2.module.css";

function StudioNavigation() {
  const { state, dispatch } = useStudio();
  const projectsHref = state.selectedProjectId ? `/projects?project_id=${encodeURIComponent(state.selectedProjectId)}` : "/projects";
  const closeNavigation = () => dispatch({ type: "set-navigation-open", open: false });

  return (
    <aside
      id="studio-v2-navigation"
      className={`${styles.navigation} ${state.workspace.navigationOpen ? styles.navigationOpen : ""}`}
      aria-label="Studio V2 navigation"
    >
      <div className={styles.brand}>
        <span aria-hidden="true" className={styles.brandMark}>M</span>
        <div>
          <strong>Marsfield</strong>
          <small>Studio V2</small>
        </div>
      </div>
      <nav aria-label="Studio V2 sections">
        <button type="button" className={styles.navActive} aria-current="page" onClick={closeNavigation}>Workspace</button>
        <Link href={projectsHref}>Projects</Link>
        <Link href="/library">Assets</Link>
        <Link href={state.selectedProjectId ? `/characters?project_id=${encodeURIComponent(state.selectedProjectId)}` : "/characters"}>Characters &amp; Looks</Link>
        <Link href={state.selectedProjectId ? `/transform?project_id=${encodeURIComponent(state.selectedProjectId)}` : "/transform"}>Video Transform</Link>
        <Link href="/settings">Account</Link>
      </nav>
      <div className={styles.projectList}>
        <span className={styles.sectionLabel}>Switch project</span>
        {state.projectsLoading ? <p>Loading projects…</p> : state.projects.length === 0 ? <p>No projects yet</p> : (
          <div className={styles.selectionList}>
            {state.projects.map((project) => (
              <button
                type="button"
                key={project.id}
                className={state.selectedProjectId === project.id ? styles.selectionActive : ""}
                aria-pressed={state.selectedProjectId === project.id}
                onClick={() => {
                  dispatch({ type: "select-project", projectId: project.id });
                  closeNavigation();
                }}
              >
                {project.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <Link href="/explore" className={styles.internalLabel}>Explore tools ↗</Link>
    </aside>
  );
}

function StudioInspector() {
  const { state, selectedAsset, selectedProject, dispatch } = useStudio();

  return (
    <aside
      hidden={!state.workspace.inspectorOpen}
      id="studio-v2-inspector"
      className={`${styles.inspector} ${state.workspace.inspectorOpen ? styles.inspectorOpen : ""}`}
      aria-label="Contextual inspector"
    >
      <div className={styles.panelHeader}>
        <div>
          <span className={styles.sectionLabel}>Inspector</span>
          <h2>{selectedAsset?.name ?? selectedProject?.name ?? "Nothing selected"}</h2>
        </div>
        <IconButton aria-label="Close inspector" onClick={() => dispatch({ type: "set-inspector-open", open: false })}>×</IconButton>
      </div>
      <div className={styles.inspectorBody}>
        <p>{selectedAsset ? "This owned asset is selected as the composer reference." : selectedProject ? "New generations will be saved to this project." : "Select a project or asset to establish creative context."}</p>
        <dl>
          <div><dt>Selection</dt><dd>{selectedAsset?.kind ?? (selectedProject ? "project" : "none")}</dd></div>
          {selectedAsset?.storageObjectId && <div><dt>Reference</dt><dd>Ready</dd></div>}
          <div><dt>Active jobs</dt><dd>{state.jobs.filter((job) => job.status === "processing" || job.status === "queued").length}</dd></div>
          <div><dt>Workspace</dt><dd>{state.workspace.view}</dd></div>
        </dl>
      </div>
    </aside>
  );
}

<<<<<<< HEAD
function StudioComposer({ onGenerationSubmitted, model, setModel }: {
  onGenerationSubmitted: () => void; model: ImageModel; setModel: (model: ImageModel) => void;
}) {
  const { state, dispatch } = useStudio();
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [klingResolution, setKlingResolution] = useState<'2k' | '4k' | '8k'>('2k');
  const referenceStorageObjectId = getSelectedImageReferenceId(state.assets, state.selectedAssetId);
=======
function StudioComposer({ onGenerationSubmitted }: { onGenerationSubmitted: () => void }) {
  const { state, selectedProject, selectedAsset, dispatch } = useStudio();
>>>>>>> origin/main
  const abortController = useRef<AbortController | null>(null);
  const submitting = useRef(false);
  const activeUserId = useRef(state.activeUserId);
  const activeJob = state.jobs[0];

  useEffect(() => {
    activeUserId.current = state.activeUserId;
    return () => abortController.current?.abort();
  }, [state.activeUserId]);

  const submitGeneration = async () => {
    if (submitting.current) return;
    submitting.current = true;
    const generationUserId = state.activeUserId;
    abortController.current?.abort();
    abortController.current = new AbortController();
    try {
      await generateImage(
        {
          prompt: state.workspace.composerDraft,
          model, aspectRatio, klingResolution,
          projectId: state.selectedProjectId ?? undefined,
          storyboardSceneId: state.selectedSceneId ?? undefined,
          referenceStorageObjectId,
        },
        {
          signal: abortController.current.signal,
          onSubmitted: onGenerationSubmitted,
          onUpdate: (job) => {
            if (generationUserId && activeUserId.current === generationUserId) {
              dispatch({ type: "upsert-job", job });
            }
          },
        },
      );
    } finally {
      submitting.current = false;
    }
  };

  return (
    <form className={styles.composer} aria-label="Universal composer" onSubmit={(event) => {
      event.preventDefault();
      void submitGeneration();
    }}>
      <label htmlFor="studio-v2-prompt">What do you want to create?</label>
      <div className={styles.shotActions}>
        <label>Image model <select value={model} onChange={(event) => setModel(event.target.value as ImageModel)}>
          <option value="google/nano-banana-2">Nano Banana 2</option>
          <option value="kwaivgi/kling-v4-image">Kling Image 4.0</option>
        </select></label>
        <label>Aspect ratio <select value={aspectRatio} onChange={(event) => setAspectRatio(event.target.value)}>
          {['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'].map((ratio) => <option key={ratio}>{ratio}</option>)}
        </select></label>
        {model === 'kwaivgi/kling-v4-image' && <label>Resolution <select value={klingResolution} onChange={(event) => setKlingResolution(event.target.value as '2k' | '4k' | '8k')}>
          <option value="2k">2K</option><option value="4k">4K</option><option value="8k">8K</option>
        </select></label>}
        {model === 'kwaivgi/kling-v4-image' && <small>Estimated {(klingResolution === '8k' ? 12 : klingResolution === '4k' ? 6 : 3) + (referenceStorageObjectId ? 1 : 0)} credits</small>}
      </div>
      <div className={styles.composerInput}>
        <textarea
          id="studio-v2-prompt"
          disabled={!state.activeUserId}
          value={state.workspace.composerDraft}
          onChange={(event) => dispatch({ type: "set-composer-draft", value: event.target.value })}
          placeholder="Describe the subject, setting, and look of your image…"
          rows={2}
        />
        <button
          type="submit"
          disabled={!state.activeUserId || !state.workspace.composerDraft.trim() || activeJob?.status === "queued" || activeJob?.status === "processing"}
        >
          {activeJob?.status === "queued" || activeJob?.status === "processing" ? "Creating…" : "Create image"}
        </button>
        {(activeJob?.status === "queued" || activeJob?.status === "processing") && (
          <button type="button" className={styles.cancelButton} onClick={() => abortController.current?.abort()}>
            Cancel tracking
          </button>
        )}
      </div>
      <div className={styles.composerMeta}>
<<<<<<< HEAD
        <span>{referenceStorageObjectId ? "1 image reference attached" : "No references attached"}</span>
=======
        {selectedAsset?.kind === "image" && selectedAsset.storageObjectId
          ? <button type="button" className={styles.cancelButton} onClick={() => dispatch({ type: "select-asset", assetId: null })} aria-label="Remove image reference" title={selectedAsset.name}>1 image reference attached <span aria-hidden="true">×</span></button>
          : <span>No references attached</span>}
>>>>>>> origin/main
        {state.selectedSceneId && <button type="button" className={styles.cancelButton} onClick={() => dispatch({ type: "clear-scene" })}>Detach storyboard shot</button>}
        <span className={styles.destination} title={selectedProject?.name}>Saving to {selectedProject?.name ?? "Asset Library"}</span>
      </div>
    </form>
  );
}

function StudioWorkspace({ openStoryboard, projectId, creditRevision, onGenerationSubmitted }: {
  openStoryboard?: boolean; projectId?: string; creditRevision: number; onGenerationSubmitted: () => void;
}) {
  const [showStoryboard, setShowStoryboard] = useState(Boolean(openStoryboard));
  const { state, selectedProject, dispatch } = useStudio();
<<<<<<< HEAD
  const activeJob = state.jobs[0];
  const [model, setModel] = useState<ImageModel>('google/nano-banana-2');
  const alternativeModel: ImageModel = activeJob?.provider?.model === 'kwaivgi/kling-v4-image'
    ? 'google/nano-banana-2' : 'kwaivgi/kling-v4-image';
  const selectAlternative = () => {
    setModel(alternativeModel);
    if (activeJob) dispatch({ type: "set-composer-draft", value: activeJob.prompt });
    requestAnimationFrame(() => document.getElementById("studio-v2-prompt")?.focus());
  };
=======
  const activeJob = state.jobs.find((job) => !selectedProject || job.projectId === selectedProject.id);
  const inStoryboard = Boolean(showStoryboard && selectedProject);
  const projectQuery = selectedProject ? `?project_id=${encodeURIComponent(selectedProject.id)}` : "";
  const workspaceRef = useRef<HTMLElement>(null);
  const inspectorButton = useRef<HTMLButtonElement>(null);
  const navigationButton = useRef<HTMLButtonElement>(null);
  const hasLoaded = state.activeUserId && !state.projectsLoading && !state.assetsLoading;

  useEffect(() => { workspaceRef.current?.scrollTo({ top: 0 }); }, [inStoryboard, selectedProject?.id]);
  useEffect(() => {
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (state.workspace.inspectorOpen) {
        dispatch({ type: "set-inspector-open", open: false });
        inspectorButton.current?.focus();
      } else if (state.workspace.navigationOpen) {
        dispatch({ type: "set-navigation-open", open: false });
        navigationButton.current?.focus();
      }
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [dispatch, state.workspace.inspectorOpen, state.workspace.navigationOpen]);
>>>>>>> origin/main

  return (
    <div className={styles.workspace} role="region" aria-label="Studio V2 workspace">
      <header className={styles.workspaceHeader}>
        <div className={styles.mobileActions}>
          <IconButton
            ref={navigationButton}
            aria-label="Open Studio navigation"
            aria-controls="studio-v2-navigation"
            aria-expanded={state.workspace.navigationOpen}
            onClick={() => dispatch({ type: "set-navigation-open", open: !state.workspace.navigationOpen })}
          >
            ☰
          </IconButton>
        </div>
        <div className={styles.projectHeading}>
          <span className={styles.eyebrow}>Studio V2 / {selectedProject ? "Project" : "Workspace"}</span>
          <h1 title={selectedProject?.name}>{selectedProject?.name ?? "All creative work"}</h1>
        </div>
        <div className={styles.workspaceTools}>
          {state.activeUserId && <StudioCredits revision={creditRevision} />}
          <IconButton
            ref={inspectorButton}
            aria-label="Open contextual inspector"
            aria-controls="studio-v2-inspector"
            aria-expanded={state.workspace.inspectorOpen}
            onClick={() => dispatch({ type: "set-inspector-open", open: !state.workspace.inspectorOpen })}
          >
            ⋯
          </IconButton>
        </div>
      </header>
      <StudioRegion label="Creative workspace" className={styles.canvas} regionRef={workspaceRef}>
        {hasLoaded && !state.loadError && (!projectId || selectedProject) && (
          <div className={styles.workflowBar}>
            <div>
              <span className={styles.eyebrow}>{inStoryboard ? "Production" : "Create"}</span>
              <p>{inStoryboard ? "Plan and animate your shots." : selectedProject ? "Create and reuse media in this project." : "Create a frame or start with an existing asset."}</p>
            </div>
            <div className={styles.workflowActions} role="group" aria-label="Creative tools">
              {selectedProject && <button type="button" className={styles.storyboardToggle} aria-pressed={inStoryboard} onClick={() => setShowStoryboard(!showStoryboard)}>{inStoryboard ? "Show workspace" : "Show storyboard"}</button>}
              <Link href={`/characters${projectQuery}`}>Cast &amp; wardrobe</Link>
              <Link href={`/transform${projectQuery}`}>Transform a clip</Link>
            </div>
          </div>
        )}
        {state.loadError ? (
          <EmptyState eyebrow="Workspace unavailable" title="We couldn't load your workspace" description={state.loadError} />
        ) : projectId && !selectedProject ? (
          state.projectsLoading && state.activeUserId ? <p role="status">Loading project…</p> : <EmptyState eyebrow="Storyboard" title="Project unavailable" description="Sign in with the account that owns this project, or choose another project." />
        ) : inStoryboard && selectedProject ? (
          <ProjectStoryboard key={selectedProject.id} projectId={selectedProject.id} jobs={state.jobs} selectedSceneId={state.selectedSceneId} onGenerationSubmitted={onGenerationSubmitted} onUseShot={(sceneId, prompt) => {
            dispatch({ type: "use-scene", sceneId, prompt });
            document.getElementById("studio-v2-prompt")?.focus();
          }} />
<<<<<<< HEAD
        ) : activeJob ? (
          <article className={styles.generationCard} aria-live="polite" data-error-code={activeJob.error?.code}>
            <span className={styles.eyebrow}>Image generation</span>
            <h2>{activeJob.status === "completed" ? "Image ready" : activeJob.status === "failed" ? "Generation failed" : activeJob.status === "cancelled" ? "Tracking cancelled" : "Creating your image"}</h2>
            <p>{activeJob.prompt}</p>
            {(activeJob.status === "queued" || activeJob.status === "processing") && (
              <div className={styles.progress} role="progressbar" aria-label="Image generation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={activeJob.progress}>
                <span style={{ width: `${activeJob.progress}%` }} />
              </div>
            )}
            {activeJob.error && <p className={styles.generationError}>{activeJob.error.message}</p>}
            {activeJob.error && (
              <p>{activeJob.error.retryable ? "You can try this request again." : "Review your account or request before trying again."}</p>
            )}
            {activeJob.status === "failed" && (
              <button type="button" className={styles.storyboardToggle} onClick={selectAlternative}>
                Use {alternativeModel === 'kwaivgi/kling-v4-image' ? 'Kling Image 4.0' : 'Nano Banana 2'}
              </button>
            )}
            {activeJob.results[0] && (
              <Image
                className={styles.generatedImage}
                src={activeJob.results[0].url}
                alt={`Generated result for ${activeJob.prompt}`}
                width={768}
                height={768}
                unoptimized
              />
            )}
            <p className={styles.generationMeta}>{activeJob.status} · {activeJob.progress}% · {activeJob.credits.charged} credits</p>
          </article>
        ) : state.projectsLoading || state.assetsLoading ? (
=======
        ) : !state.restored || (state.activeUserId && (state.projectsLoading || state.assetsLoading)) ? (
>>>>>>> origin/main
          <p role="status">Loading workspace…</p>
        ) : !state.activeUserId ? (
          <EmptyState eyebrow="Studio V2" title="Sign in to create" description="Your projects, assets, and credits will appear here when you sign in." action={<Link href="/">Go to Marsfield</Link>} />
        ) : (
          <>
            {activeJob && <article className={styles.generationCard} aria-live="polite" data-error-code={activeJob.error?.code}>
              <span className={styles.eyebrow}>Image generation</span>
              <h2>{activeJob.status === "completed" ? "Image ready" : activeJob.status === "failed" ? "Generation failed" : activeJob.status === "cancelled" ? "Tracking cancelled" : "Creating your image"}</h2>
              <p>{activeJob.prompt}</p>
              {(activeJob.status === "queued" || activeJob.status === "processing") && (
                <div className={styles.progress} role="progressbar" aria-label="Image generation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={activeJob.progress}>
                  <span style={{ width: `${activeJob.progress}%` }} />
                </div>
              )}
              {activeJob.error && <p className={styles.generationError}>{activeJob.error.message}</p>}
              {activeJob.error && (
                <p>{activeJob.error.retryable ? "You can try this request again." : "Review your account or request before trying again."}</p>
              )}
              {activeJob.results[0] && (
                <Image
                  className={styles.generatedImage}
                  src={activeJob.results[0].url}
                  alt={`Generated result for ${activeJob.prompt}`}
                  width={768}
                  height={768}
                  unoptimized
                />
              )}
              <p className={styles.generationMeta}>{activeJob.status} · {activeJob.progress}% · {activeJob.credits.charged} credits</p>
            </article>}
            <section className={styles.assetSection} aria-labelledby="studio-assets-title">
              <header className={styles.assetHeader}>
                <div><h2 id="studio-assets-title">{selectedProject ? "Project assets" : "Workspace assets"}</h2><p>{state.assets.length} {state.assets.length === 1 ? "item" : "items"} · Select an image to use as a reference</p></div>
                <SegmentedControl
                  label="Workspace view"
                  value={state.workspace.view}
                  options={[{ label: "Board", value: "board" }, { label: "Grid", value: "grid" }]}
                  onChange={(view) => dispatch({ type: "set-workspace-view", view: view as WorkspaceView })}
                />
              </header>
            {state.assets.length > 0 ? <div className={styles.assetGrid} data-layout={state.workspace.view} aria-label="Workspace assets">
              {state.assets.map((asset) => (
                <button
                  type="button"
                  key={asset.id}
                  className={state.selectedAssetId === asset.id ? styles.assetSelected : ""}
                  aria-pressed={state.selectedAssetId === asset.id}
                  disabled={asset.kind !== "image" || !asset.storageObjectId}
                  onClick={() => dispatch({ type: "select-asset", assetId: asset.id })}
                >
                  {asset.thumbnailUrl || (asset.kind === "image" && asset.url) ? (
                    <Image src={asset.thumbnailUrl || asset.url} alt="" width={240} height={240} unoptimized />
                  ) : <span className={styles.assetPlaceholder}>{asset.kind}</span>}
                  <span className={styles.assetCaption}><strong title={asset.name}>{asset.name}</strong><small aria-hidden="true">{asset.kind}{state.selectedAssetId === asset.id && " · Attached"}</small></span>
                </button>
              ))}
            </div> : !activeJob && <EmptyState
              eyebrow="First frame"
              title="Start with the creative outcome"
              description={selectedProject ? "No assets in this project yet. Create your first image or open the storyboard to work from a shot." : "Describe your first image below, or choose a project to pick up where you left off."}
              action={<button type="button" onClick={() => document.getElementById("studio-v2-prompt")?.focus()}>Describe an image</button>}
            />}
            </section>
          </>
        )}
      </StudioRegion>
      {(!projectId || selectedProject) && <StudioComposer onGenerationSubmitted={onGenerationSubmitted} model={model} setModel={setModel} />}
    </div>
  );
}

function StudioFrame(props: { openStoryboard?: boolean; projectId?: string }) {
  const [creditRevision, setCreditRevision] = useState(0);
  const refreshCredits = useCallback(() => setCreditRevision((revision) => revision + 1), []);
  return (
    <div className={styles.studioV2} data-testid="studio-v2-shell">
      <StudioNavigation />
      <StudioWorkspace {...props} creditRevision={creditRevision} onGenerationSubmitted={refreshCredits} />
      <StudioInspector />
    </div>
  );
}

export function StudioShell({ projectId, openStoryboard }: { projectId?: string; openStoryboard?: boolean }) {
  const { user } = useAuth();
  return <StudioProvider key={JSON.stringify([user?.id, projectId, openStoryboard])} userId={user?.id} requestedProjectId={projectId}><StudioFrame projectId={projectId} openStoryboard={openStoryboard} /></StudioProvider>;
}
