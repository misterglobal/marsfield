'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import type { Project } from './types';
import styles from './production.module.css';

export function ProjectWorkspace({ project, projects, onSelect, onSave, onStoryboard }: {
  project: Project | null; projects: Project[]; onSelect: (id: string) => void;
  onSave: (project: Project, select: boolean) => void; onStoryboard: () => void;
}) {
  const [mode, setMode] = useState<'create' | 'edit' | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  function start(next: 'create' | 'edit') {
    setName(next === 'edit' ? project?.name || '' : '');
    setDescription(next === 'edit' ? project?.description || '' : '');
    setMessage(''); setMode(next);
  }
  async function save() {
    if (!name.trim() || busy) return;
    setBusy(true); setMessage('');
    try {
      const result = mode === 'edit' && project
        ? await api.updateProject(project.id, { name: name.trim(), description })
        : await api.createProject({ name: name.trim(), description });
      onSave(result as Project, mode === 'create');
      setMode(null); setMessage(mode === 'create' ? 'Project created.' : 'Project updated.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save project.'); }
    finally { setBusy(false); }
  }
  async function duplicate() {
    if (!project || busy) return;
    setBusy(true); setMessage('');
    try { onSave(await api.duplicateProject(project.id) as Project, true); setMode(null); setMessage('Project and scene prompts copied. Generated media stays with the original.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not duplicate project.'); }
    finally { setBusy(false); }
  }
  return <section className={styles.production} aria-label="Project workspace">
    <header><span>Production workspace</span><h2>Project Workspace</h2></header>
    <div className={styles.actions}>
      <button type="button" onClick={() => start('create')}>+ New project</button>
      {project && <><button type="button" onClick={() => start('edit')}>Edit project</button>
        <button type="button" disabled={busy} onClick={() => void duplicate()}>Duplicate project</button>
        <button type="button" onClick={onStoryboard}>Open storyboard</button></>}
    </div>
    {mode && <form className={styles.panel} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <h3>{mode === 'create' ? 'Create project' : 'Edit project'}</h3>
      <label>Project name<input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>Description and visual direction<textarea maxLength={8000} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <div className={styles.actions}><button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving...' : 'Save project'}</button>
        <button type="button" disabled={busy} onClick={() => setMode(null)}>Cancel</button></div>
    </form>}
    {project && <div className={styles.panel}><h3>{project.name}</h3><p>{project.description || 'No project description yet.'}</p></div>}
    <div className={styles.panel}><h3>Your projects</h3>
      {projects.length === 0 ? <p>Create your first project to start a production.</p> : projects.map((item) =>
        <button key={item.id} type="button" aria-pressed={project?.id === item.id} onClick={() => { onSelect(item.id); setMode(null); setMessage(''); }}>{item.name}</button>)}
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
}
