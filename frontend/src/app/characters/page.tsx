import type { Metadata } from "next";
import { CharacterWorkspace } from "./workspace";

export const metadata: Metadata = { title: "Characters & Looks | Marsfield" };

export default async function CharactersPage({ searchParams }: {
  searchParams: Promise<{ project_id?: string; shot?: string }>;
}) {
  const { project_id, shot } = await searchParams;
  return <CharacterWorkspace projectId={typeof project_id === "string" ? project_id : ""}
    sceneId={typeof project_id === "string" && typeof shot === "string" ? shot : ""} />;
}
