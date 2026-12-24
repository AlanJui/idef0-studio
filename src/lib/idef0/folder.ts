const DB_NAME = "idef0-local-folders";

export const SWITCH_FILE_PATTERN = "專案*.yaml";

export function canPickDirectory(): boolean {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function" && window.top === window.self;
}

export function matchFilePattern(name: string, pattern: string): boolean {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`, "i").test(name);
}

export function isYamlFileName(name: string): boolean {
  return /\.ya?ml$/i.test(name);
}

export async function listDirectoryFileNames(
  dir: FileSystemDirectoryHandle,
): Promise<string[]> {
  const names: string[] = [];
  const iterable = dir as FileSystemDirectoryHandle & {
    entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
  };
  for await (const [name, handle] of iterable.entries()) {
    if (handle.kind === "file") names.push(name);
  }
  return names.sort((a, b) => a.localeCompare(b, "zh-Hant"));
}

export function folderStore(
  action: "read" | "write",
  value?: FileSystemDirectoryHandle | null
): Promise<FileSystemDirectoryHandle | undefined> {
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
            ? store.get("dir")
            : value
              ? store.put(value, "dir")
              : store.delete("dir");
        tx.oncomplete = () => resolve(request.result as FileSystemDirectoryHandle | undefined);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export async function readNamedFile(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<string | null> {
  try {
    const handle = await dir.getFileHandle(name);
    const file = await handle.getFile();
    return file.text();
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") return null;
    throw error;
  }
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
    }) => Promise<FileSystemDirectoryHandle>;
  }
}
