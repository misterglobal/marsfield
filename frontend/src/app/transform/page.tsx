import type { Metadata } from "next";
import { TransformWorkspace } from "./workspace";

export const metadata: Metadata = { title: "Video Transform | Marsfield" };

export default async function TransformPage({ searchParams }: { searchParams: Promise<{ project_id?: string; asset?: string; target?: string }> }) {
  const { project_id, asset, target } = await searchParams;
  return <TransformWorkspace initialProject={typeof project_id === "string" ? project_id : ""}
    initialAsset={typeof asset === "string" ? asset : ""} initialTarget={typeof target === "string" ? target : ""} />;
}
