import type { Metadata } from "next";
import { StudioShell } from "@/features/studio-v2/StudioShell";
import { StudioV2FailureProbe } from "./StudioV2FailureProbe";

export const metadata: Metadata = {
  title: "Creative Studio | Marsfield",
  robots: { index: false, follow: false },
};

interface StudioV2PageProps {
  searchParams: Promise<{ simulateFailure?: string; project_id?: string | string[]; view?: string | string[]; target?: string | string[]; asset?: string | string[] }>;
}

export default async function StudioV2Page({ searchParams }: StudioV2PageProps) {
  const { simulateFailure, project_id, view, target, asset } = await searchParams;

  const shouldSimulateFailure =
    process.env.STUDIO_V2_FAILURE_TEST === "enabled" && simulateFailure === "1";

  const projectId = typeof project_id === "string" && /^[a-z0-9_-]{1,100}$/i.test(project_id) ? project_id : undefined;
  const initialView = typeof view === 'string' && ['overview', 'storyboard', 'music', 'editor', 'assets', 'characters', 'transform', 'account'].includes(view) ? view as 'overview' | 'storyboard' | 'music' | 'editor' | 'assets' | 'characters' | 'transform' | 'account' : undefined;
  return <StudioV2FailureProbe enabled={shouldSimulateFailure}><StudioShell projectId={projectId} initialView={initialView} initialTarget={typeof target === "string" ? target : undefined} initialAsset={typeof asset === "string" ? asset : undefined} /></StudioV2FailureProbe>;
}
