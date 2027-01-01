import type { Asset } from "./types";

export function getSelectedImageReferenceId(assets: readonly Asset[], selectedId: string | null): string | undefined {
  return assets.find((asset) => asset.id === selectedId && asset.kind === "image" && asset.storageObjectId)?.storageObjectId;
}
