import { makeZip } from "./zip";

export const WORK_PICKER_ID = "idef0-workdir";
export const IMGS_FOLDER_NAME = "imgs";

export type WorkLocation = {
  anchor?: FileSystemHandle | null;
  directory?: FileSystemHandle | null;
};

const SAVE_TYPES: Record<string, { description: string; mime: string }> = {
  ".svg": { description: "SVG 圖檔 (*.svg)", mime: "image/svg+xml" },
  ".png": { description: "PNG 圖檔 (*.png)", mime: "image/png" },
  ".dot": { description: "Graphviz (*.dot)", mime: "text/vnd.graphviz" },
  ".md": { description: "Markdown (*.md)", mime: "text/markdown" },
  ".yaml": { description: "YAML檔案 (*.yaml)", mime: "text/yaml" },
  ".yml": { description: "YAML檔案 (*.yaml)", mime: "text/yaml" },
  ".zip": { description: "ZIP 壓縮檔 (*.zip)", mime: "application/zip" },
};

export function workPickerStart(location: WorkLocation): FileSystemHandle | undefined {
  return location.anchor ?? location.directory ?? undefined;
}

export function fileExtension(name: string): string {
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index).toLowerCase() : "";
}

export function exportUsesImgsFolder(format: string): boolean {
  return format === "SVG" || format === "PNG" || format === "DOT" || format === "Graphviz";
}

export async function directoryContainingFile(
  directory: FileSystemDirectoryHandle | null | undefined,
  file: FileSystemFileHandle | null | undefined,
): Promise<FileSystemDirectoryHandle | null> {
  if (!directory) return null;
  if (!file) return directory;
  try {
    const path = await directory.resolve(file);
    return path && path.length === 1 ? directory : null;
  } catch {
    return null;
  }
}

export async function imgsDirectoryExists(
  directory: FileSystemDirectoryHandle,
): Promise<boolean> {
  try {
    await directory.getDirectoryHandle(IMGS_FOLDER_NAME);
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") return false;
    throw error;
  }
}

export async function ensureImgsDirectory(
  directory: FileSystemDirectoryHandle,
): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (await imgsDirectoryExists(directory)) {
      return await directory.getDirectoryHandle(IMGS_FOLDER_NAME);
    }
    return await directory.getDirectoryHandle(IMGS_FOLDER_NAME, { create: true });
  } catch {
    try {
      return await directory.getDirectoryHandle(IMGS_FOLDER_NAME);
    } catch {
      return null;
    }
  }
}

export function exportSuggestedName(format: string, base: string): string {
  if (format === "PNG") return `${base}.png`;
  if (format === "DOT" || format === "Graphviz") return `${base}.dot`;
  if (format === "Markdown") return `${base}.md`;
  if (format === "zip") return `${base}.zip`;
  if (format === "本層 YAML") return `${base}.yaml`;
  return `${base}.svg`;
}

export function saveFileTypes(suggestedName: string): {
  description: string;
  accept: Record<string, string[]>;
}[] {
  const ext = fileExtension(suggestedName);
  const known = SAVE_TYPES[ext];
  if (!known) {
    return [
      {
        description: "所有檔案 (*.*)",
        accept: { "application/octet-stream": [ext || ".bin"] },
      },
    ];
  }
  return [
    {
      description: known.description,
      accept: { [known.mime]: [ext] },
    },
  ];
}

export function savePickerOptions(
  suggestedName: string,
  startIn?: FileSystemHandle | null,
): {
  id: string;
  suggestedName: string;
  startIn?: FileSystemHandle;
  types: { description: string; accept: Record<string, string[]> }[];
} {
  const options: {
    id: string;
    suggestedName: string;
    startIn?: FileSystemHandle;
    types: { description: string; accept: Record<string, string[]> }[];
  } = {
    id: WORK_PICKER_ID,
    suggestedName,
    types: saveFileTypes(suggestedName),
  };
  if (startIn) options.startIn = startIn;
  return options;
}

export function embedCompanionImages(files: [string, string][]): string {
  const main = files[0]?.[1] ?? "";
  let text = main;
  for (const [path, data] of files.slice(1)) {
    if (!path.toLowerCase().endsWith(".svg")) continue;
    const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`;
    text = text.replaceAll(`./${path}`, uri).replaceAll(path, uri);
  }
  return text;
}

export function payloadForSavedName(
  files: [string, string][],
  savedName: string,
): Blob | string {
  const ext = fileExtension(savedName);
  if (ext === ".zip" || files.length === 0) return makeZip(files);
  if (files.length === 1) return files[0][1];
  if (ext === ".md") return embedCompanionImages(files);
  return makeZip(files);
}

export function canSaveFilePicker(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.showSaveFilePicker === "function" &&
    window.top === window.self
  );
}

export async function pickSaveFile(
  suggestedName: string,
  startIn?: FileSystemHandle | null,
): Promise<FileSystemFileHandle | null> {
  if (!canSaveFilePicker() || !window.showSaveFilePicker) return null;
  try {
    return await window.showSaveFilePicker(savePickerOptions(suggestedName, startIn));
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    if (startIn && error instanceof DOMException) {
      return await window.showSaveFilePicker(savePickerOptions(suggestedName));
    }
    throw error;
  }
}

export async function writeFileHandle(
  handle: FileSystemFileHandle,
  data: Blob | string,
): Promise<void> {
  const stream = await handle.createWritable();
  try {
    await stream.write(data);
    await stream.close();
  } catch (error) {
    try {
      await stream.abort();
    } catch {
      // Ignore abort failures after a write error.
    }
    throw error;
  }
}
