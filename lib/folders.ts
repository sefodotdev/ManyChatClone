import type { Folder } from "./types";

export function folderPath(folders: Folder[], id: string): Folder[] {
  const path: Folder[] = [],
    visited = new Set<string>();
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  while (id && !visited.has(id)) {
    visited.add(id);
    const folder = byId.get(id);
    if (!folder) break;
    path.unshift(folder);
    id = folder.parentId || "";
  }
  return path;
}
export function folderLabel(folders: Folder[], id: string) {
  return folderPath(folders, id)
    .map((folder) => folder.name)
    .join(" / ");
}
