"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import styles from "./studio-v2.module.css";

type Shot = { id: string; index: number; title: string; prompt: string | null; durationSeconds: number | null };
type Storyboard = { scenes: Shot[] } | { unavailable: true };

export function ProjectStoryboard({ projectId, onUseShot }: { projectId: string; onUseShot: (id: string, prompt: string) => void }) {
  const [result, setResult] = useState<Storyboard | null>(null);

  useEffect(() => {
    let current = true;
    void api.getProject(encodeURIComponent(projectId))
      .then((project: { scenes?: Shot[] }) => {
        if (current) setResult({ scenes: (project.scenes ?? []).slice().sort((a, b) => a.index - b.index) });
      })
      .catch(() => { if (current) setResult({ unavailable: true }); });
    return () => { current = false; };
  }, [projectId]);

  return (
    <section className={styles.storyboard} aria-labelledby="studio-storyboard-title">
      <header>
        <span className={styles.eyebrow}>Project shots</span>
        <h2 id="studio-storyboard-title">Storyboard</h2>
        <p>Review your planned shots and bring a shot into the image composer. Nothing generates until you submit it.</p>
      </header>
      {result === null ? <p role="status">Loading storyboard…</p>
        : "unavailable" in result ? <p role="alert">Could not load this storyboard. Reopen it to try again.</p>
        : result.scenes.length === 0 ? <p>No shots yet.</p>
        : <ol className={styles.shotGrid}>
          {result.scenes.map((shot, i) => (
            <li key={shot.id} className={styles.shot}>
              <span className={styles.eyebrow}>Shot {i + 1}{shot.durationSeconds ? ` · ${shot.durationSeconds}s` : ""}</span>
              <h3>{shot.title}</h3>
              <p>{shot.prompt || "No image prompt yet."}</p>
              {shot.prompt?.trim() && <button type="button" onClick={() => onUseShot(shot.id, shot.prompt!)}>Use shot prompt</button>}
            </li>
          ))}
        </ol>}
      <a href={`/projects?project_id=${encodeURIComponent(projectId)}`}>Open scene editor</a>
    </section>
  );
}
