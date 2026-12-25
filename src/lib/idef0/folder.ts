import { WORK_PICKER_ID } from "./save-as";

const DB_NAME = "idef0-local-folders";

export const SWITCH_FILE_PATTERN = "專案*.yaml";

const YAML_ACCEPT = {
  "text/yaml": [".yaml", ".yml"],
  "application/x-yaml": [".yaml", ".yml"],
  "text/x-yaml": [".yaml", ".yml"],
};

// Chrome drops a picker type that has no file extension, so *.* cannot be
// passed through. These extensions keep the third choice in the dialog.
const ALL_FILE_EXTENSIONS = [
  ".yaml",
  ".yml",
  ".txt",
  ".json",
  ".md",
  ".csv",
  ".xml",
  ".html",
  ".htm",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".webp",
  ".pdf",
  ".zip",
  ".js",
  ".css",
  ".py",
  ".bin",
];

export const SWITCH_OPEN_FILTERS = [
  {
    description: "專案檔案 (專案*.yaml)",
    accept: YAML_ACCEPT,
  },
  {
    description: "YAML檔案 (*.yaml)",
    accept: YAML_ACCEPT,
  },
  {
    description: "所有檔案 (*.*)",
    accept: {
      "application/octet-stream": ALL_FILE_EXTENSIONS,
      "*/*": ALL_FILE_EXTENSIONS,
    },
  },
];

export function canPickDirectory(): boolean {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function" && window.top === window.self;
}

export function canOpenFilePicker(): boolean {
  return typeof window !== "undefined" && typeof window.showOpenFilePicker === "function" && window.top === window.self;
}

export function switchOpenOptions(startIn?: FileSystemHandle | null): {
  id: string;
  multiple: false;
  excludeAcceptAllOption: true;
  types: typeof SWITCH_OPEN_FILTERS;
  startIn?: FileSystemHandle;
} {
  const options: {
    id: string;
    multiple: false;
    excludeAcceptAllOption: true;
    types: typeof SWITCH_OPEN_FILTERS;
    startIn?: FileSystemHandle;
  } = {
    id: WORK_PICKER_ID,
    multiple: false,
    excludeAcceptAllOption: true,
    types: SWITCH_OPEN_FILTERS,
  };
  if (startIn) options.startIn = startIn;
  return options;
}

export async function pickSwitchFileHandle(
  startIn?: FileSystemHandle | null,
): Promise<FileSystemFileHandle | null> {
  if (!canOpenFilePicker() || !window.showOpenFilePicker) return null;
  try {
    const [handle] = await window.showOpenFilePicker(switchOpenOptions(startIn));
    return handle ?? null;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    if (startIn && error instanceof DOMException) {
      try {
        const [handle] = await window.showOpenFilePicker(switchOpenOptions());
        return handle ?? null;
      } catch (retryError) {
        if (retryError instanceof DOMException && retryError.name === "AbortError") return null;
        throw retryError;
      }
    }
    throw error;
  }
}

export async function pickSwitchFile(
  startIn?: FileSystemHandle | null,
): Promise<{ name: string; text: string; handle: FileSystemFileHandle } | null> {
  const handle = await pickSwitchFileHandle(startIn);
  if (!handle) return null;
  const file = await handle.getFile();
  return { name: file.name, text: await file.text(), handle };
}

type DirectoryPermissionHandle = FileSystemDirectoryHandle & {
  queryPermission?: (opts: { mode: "read" | "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (opts: { mode: "read" | "readwrite" }) => Promise<PermissionState>;
};

export async function directoryWriteGranted(
  directory: FileSystemDirectoryHandle,
): Promise<boolean> {
  const permission = directory as DirectoryPermissionHandle;
  if (!permission.queryPermission) return true;
  return (await permission.queryPermission({ mode: "readwrite" })) === "granted";
}

export async function ensureDirectoryWritePermission(
  directory: FileSystemDirectoryHandle,
): Promise<boolean> {
  if (await directoryWriteGranted(directory)) return true;
  const permission = directory as DirectoryPermissionHandle;
  if (!permission.requestPermission) return true;
  return (await permission.requestPermission({ mode: "readwrite" })) === "granted";
}

export async function pickWorkDirectory(
  startIn?: FileSystemHandle | null,
): Promise<FileSystemDirectoryHandle | null> {
  if (!canPickDirectory() || !window.showDirectoryPicker) return null;
  try {
    const options: {
      mode: "readwrite";
      id: string;
      startIn?: FileSystemHandle;
    } = {
      mode: "readwrite",
      id: WORK_PICKER_ID,
    };
    if (startIn) options.startIn = startIn;
    return await window.showDirectoryPicker(options);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    if (startIn && error instanceof DOMException) {
      try {
        return await window.showDirectoryPicker({
          mode: "readwrite",
          id: WORK_PICKER_ID,
        });
      } catch (retryError) {
        if (retryError instanceof DOMException && retryError.name === "AbortError") return null;
        throw retryError;
      }
    }
    throw error;
  }
}

function prefStore<T>(
  key: string,
  action: "read" | "write",
  value?: T | null,
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("prefs");
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("資料庫使用中"));
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction("prefs", action === "read" ? "readonly" : "readwrite");
        const store = tx.objectStore("prefs");
        const request =
          action === "read"
            ? store.get(key)
            : value
              ? store.put(value, key)
              : store.delete(key);
        tx.oncomplete = () => resolve(request.result as T | undefined);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export function folderStore(
  action: "read" | "write",
  value?: FileSystemDirectoryHandle | null
): Promise<FileSystemDirectoryHandle | undefined> {
  return prefStore("dir", action, value);
}

export function workAnchorStore(
  action: "read" | "write",
  value?: FileSystemFileHandle | null,
): Promise<FileSystemFileHandle | undefined> {
  return prefStore("anchor", action, value);
}

export async function putFiles(
  dir: FileSystemDirectoryHandle,
  files: [string, string][]
): Promise<boolean> {
  const permission = dir as FileSystemDirectoryHandle & {
    requestPermission?: (opts: { mode: "readwrite" }) => Promise<PermissionState>;
  };
  if (
    permission.requestPermission &&
    (await permission.requestPermission({ mode: "readwrite" })) !== "granted"
  ) {
    throw new Error("未取得寫入權限");
  }

  const plans: {
    path: string;
    dest: FileSystemDirectoryHandle;
    name: string;
    data: string;
  }[] = [];
  const exists: string[] = [];

  for (const [path, data] of files) {
    const [first, second] = path.split("/");
    const dest = second ? await dir.getDirectoryHandle(first, { create: true }) : dir;
    const name = second || first;
    try {
      await dest.getFileHandle(name);
      exists.push(path);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "NotFoundError") throw error;
    }
    plans.push({ path, dest, name, data });
  }

  if (
    exists.length &&
    !confirm(`「${dir.name}」已有下列檔案，確定覆寫？\n${exists.join("\n")}`)
  ) {
    return false;
  }

  const completed: string[] = [];
  for (const plan of plans.reverse()) {
    let stream: FileSystemWritableFileStream | undefined;
    try {
      const file = await plan.dest.getFileHandle(plan.name, { create: true });
      stream = await file.createWritable();
      await stream.write(plan.data);
      await stream.close();
      completed.push(plan.path);
    } catch (error) {
      if (stream) {
        try {
          await stream.abort();
        } catch {
          // Ignore abort failures after a write error.
        }
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `${completed.length ? `已寫入 ${completed.join("、")}。` : ""}${plan.path} 寫入失敗。${message}`
      );
    }
  }
  return true;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      mode?: "read" | "readwrite";
      id?: string;
      startIn?: FileSystemHandle | string;
    }) => Promise<FileSystemDirectoryHandle>;
    showOpenFilePicker?: (options?: {
      multiple?: boolean;
      excludeAcceptAllOption?: boolean;
      id?: string;
      startIn?: FileSystemHandle | string;
      types?: {
        description?: string;
        accept: Record<string, string[]>;
      }[];
    }) => Promise<FileSystemFileHandle[]>;
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
      excludeAcceptAllOption?: boolean;
      id?: string;
      startIn?: FileSystemHandle | string;
      types?: {
        description?: string;
        accept: Record<string, string[]>;
      }[];
    }) => Promise<FileSystemFileHandle>;
  }
}
