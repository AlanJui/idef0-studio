"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  analyzeCurrent,
  applyIssueFix,
  countDiagramIssues,
  markLocalOnly,
  totalDecompositionIssues,
} from "@/lib/idef0/analyze";
import {
  canPickDirectory,
  folderStore,
  isYamlFileName,
  listDirectoryFileNames,
  matchFilePattern,
  putFiles,
  readNamedFile,
  SWITCH_FILE_PATTERN,
} from "@/lib/idef0/folder";
import { interfaceListHtml } from "@/lib/idef0/interface-window";
import {
  currentLayerFiles,
  layerBaseName,
  layerDot,
  layerGraphviz,
  layerInterfaceView,
  layerYaml,
} from "@/lib/idef0/layer-export";
import {
  canonicalizeModel,
  remapChildIcomCodes,
  remapSameLayerOutputCodes,
  resolveItem,
} from "@/lib/idef0/icom-ref";
import {
  activityIdFor,
  addNamedProcesses,
  attachProcess,
  childDiagramNode,
  createBlankModel,
  ensureActivityNotes,
  findActivity,
  insertProcess,
  listDiagramNodes,
  moveProcess,
  parentDiagramNode,
  removeProcess,
  updateActivity,
} from "@/lib/idef0/model";
import {
  PLANNING_DOCUMENT_FILENAME,
  renderPlanningDocument,
} from "@/lib/idef0/render-planning-md";
import {
  PLANNING_TEMPLATE2_ZIP,
  planningTemplate2Files,
} from "@/lib/idef0/render-planning-md-v2";
import {
  icomPickerOptions,
  kindFromField,
} from "@/lib/idef0/icom-picker";
import { parentCodeOptions } from "@/lib/idef0/icom-draw";
import { layoutDiagram } from "@/lib/idef0/layout";
import { renderDiagramSvg } from "@/lib/idef0/render-svg";
import { loadOrderSampleModel, loadSampleModel } from "@/lib/idef0/sample";
import {
  addFlowType,
  deleteFlowType,
  renameFlowType,
  typeIdForName,
  typeList,
} from "@/lib/idef0/type-list";
import { interpretViewportWheel } from "@/lib/idef0/viewport-wheel";
import type {
  Activity,
  IcomItem,
  IcomKind,
  Idef0Model,
  ProposalMeta,
} from "@/lib/idef0/types";
import { makeZip } from "@/lib/idef0/zip";
import {
  dumpProjectYaml,
  parseImportedYaml,
  parseProcessNodes,
  parseProjectTree,
  parseYamlDocument,
} from "@/lib/idef0/yaml";
import { projectToModel } from "@/lib/idef0/model";

const STORAGE_KEY = "idef0-studio-model-v1";
const PLAN_LABELS: [keyof ProposalMeta, string][] = [
  ["owner", "撰寫人或負責單位"],
  ["version", "文件版本"],
  ["audience", "使用對象與需求"],
  ["benefit", "預期效益"],
  ["scope", "範圍限制"],
  ["schedule", "執行階段與時程"],
  ["resources", "人力與預算"],
  ["acceptance", "驗收條件"],
];
const JUMP_FIELDS: Record<string, string> = {
  i: "inputs",
  o: "outputs",
  c: "controls",
  m: "mechanisms",
  n: "note",
};

type IcomDraft = {
  name: string;
  type: string;
  code?: string;
  local?: boolean;
  branch?: string;
};

type Draft = {
  name: string;
  description: string;
  note: string;
  inputs: IcomDraft[];
  outputs: IcomDraft[];
  controls: IcomDraft[];
  mechanisms: IcomDraft[];
};

type HistoryEntry = {
  model: Idef0Model;
  node: string;
  selectedId: string | null;
};

function downloadBlob(filename: string, data: Blob | string, type?: string) {
  const blob =
    data instanceof Blob
      ? data
      : new Blob([data], { type: type ?? "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function svgToPngBlob(svg: string): Promise<Blob> {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const scale = Math.min(2, 7500 / Math.max(image.width, image.height));
    canvas.width = image.width * scale;
    canvas.height = image.height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法建立畫布");
    ctx.scale(scale, scale);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, image.width, image.height);
    ctx.drawImage(image, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => {
        if (value) resolve(value);
        else reject(new Error("圖片太大，請匯出 SVG"));
      }, "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function itemsDraft(
  items: IcomItem[],
  model?: Idef0Model,
  node?: string,
  kind?: IcomKind,
): IcomDraft[] {
  return items.map((item) => {
    const resolved =
      model && node && kind ? resolveItem(model, node, kind, item) : item;
    const draft: IcomDraft = {
      name: resolved.name,
      type: resolved.type,
    };
    if (item.code?.trim()) draft.code = item.code.trim();
    if (item.local) draft.local = true;
    if (item.branch?.trim()) draft.branch = item.branch.trim();
    return draft;
  });
}

function draftFrom(
  activity: Activity | null,
  model?: Idef0Model,
  node?: string,
): Draft {
  return {
    name: activity?.name ?? "",
    description: activity?.description ?? "",
    note: activity?.note ?? "",
    inputs: itemsDraft(activity?.inputs ?? [], model, node, "input"),
    outputs: itemsDraft(activity?.outputs ?? [], model, node, "output"),
    controls: itemsDraft(activity?.controls ?? [], model, node, "control"),
    mechanisms: itemsDraft(activity?.mechanisms ?? [], model, node, "mechanism"),
  };
}

function itemsFromDraft(
  rows: IcomDraft[],
  model: Idef0Model,
  node: string,
  kind: IcomKind,
): IcomItem[] {
  return rows.flatMap((row) => {
    const name = row.name.trim();
    const type = row.type.trim();
    if (row.branch?.trim()) {
      if (!name) return [];
      return [{ name, type, branch: row.branch.trim() }];
    }
    if (row.local) {
      if (!name) return [];
      return [{ name, type, local: true }];
    }
    if (row.code) {
      const resolved = resolveItem(model, node, kind, {
        name: "",
        type: "",
        code: row.code,
      });
      if (!name || name === resolved.name.trim()) {
        return [{ name: "", type: "", code: row.code }];
      }
    }
    if (!name) return [];
    return [{ name, type }];
  });
}

function activityLabel(node: string, activity: Activity | null): string {
  if (!activity) return node;
  return node === "A-0" ? "A0" : activity.id;
}

export function Idef0Studio() {
  const [model, setModel] = useState<Idef0Model>(() => loadSampleModel());
  const [node, setNode] = useState("A-0");
  const [selectedId, setSelectedId] = useState<string | null>("A0");
  const [draft, setDraft] = useState<Draft>(() => {
    const sample = loadSampleModel();
    return draftFrom(sample.diagrams["A-0"].activities[0] ?? null, sample, "A-0");
  });
  const [dirty, setDirty] = useState(false);
  const [viewScale, setViewScale] = useState(1);
  const [pan, setPan] = useState({ x: 16, y: 16 });
  const [fitMode, setFitMode] = useState<"width" | "page" | null>("width");
  const [panning, setPanning] = useState(false);
  const [exportFormat, setExportFormat] = useState("SVG");
  const [status, setStatus] = useState("本機已暫存");
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [modal, setModal] = useState<
    | null
    | "source"
    | "help"
    | "folder"
    | "proposal"
    | "new"
    | "export"
    | "types"
    | "add"
    | "switch"
  >(null);
  const [typeNameDraft, setTypeNameDraft] = useState("");
  const [typeEdits, setTypeEdits] = useState<Record<string, string>>({});
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    activityId: string;
  } | null>(null);
  const [newName, setNewName] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [sourceText, setSourceText] = useState("");
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [folderInfo, setFolderInfo] = useState("");
  const [switchDir, setSwitchDir] = useState<FileSystemDirectoryHandle | null>(null);
  const [switchName, setSwitchName] = useState(SWITCH_FILE_PATTERN);
  const [switchFiles, setSwitchFiles] = useState<string[]>([]);
  const [switchSelected, setSwitchSelected] = useState<string | null>(null);
  const [switchInfo, setSwitchInfo] = useState("");
  const [plan, setPlan] = useState<ProposalMeta>({});
  const [planStatus, setPlanStatus] = useState("");
  const [planText, setPlanText] = useState("");
  const [planTemplate, setPlanTemplate] = useState<"1" | "2">("1");
  const [focusField, setFocusField] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const switchFileRef = useRef<HTMLInputElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const interfaceWinRef = useRef<Window | null>(null);
  const [interfaceOpen, setInterfaceOpen] = useState(false);
  const [interfaceFallback, setInterfaceFallback] = useState(false);
  const [interfacePos, setInterfacePos] = useState({ x: 80, y: 80 });
  const interfaceDragRef = useRef<{ dx: number; dy: number } | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const dirtyRef = useRef(false);
  const viewScaleRef = useRef(1);
  const panRef = useRef({ x: 16, y: 16 });
  const fitModeRef = useRef<"width" | "page" | null>("width");
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    moved: boolean;
    activityId: string | null;
  } | null>(null);
  const skipClickRef = useRef(false);
  dirtyRef.current = dirty;
  viewScaleRef.current = viewScale;
  panRef.current = pan;
  fitModeRef.current = fitMode;

  const diagram = model.diagrams[node] ?? model.diagrams["A-0"];
  const selected =
    diagram.activities.find((activity) => activity.id === selectedId) ??
    diagram.activities[0] ??
    null;
  const svg = useMemo(
    () => renderDiagramSvg(model, diagram.node, { selectedId: selected?.id }),
    [model, diagram.node, selected?.id],
  );
  const diagramSize = useMemo(() => {
    const layout = layoutDiagram(model, diagram.node);
    return { width: layout.width, height: layout.height };
  }, [model, diagram.node]);
  const analysis = useMemo(
    () => analyzeCurrent(model, diagram.node),
    [model, diagram.node],
  );
  const childNode = selected ? childDiagramNode(selected.id) : "";
  const hasChild = Boolean(selected && model.diagrams[childNode]);

  const persist = useCallback((next: Idef0Model) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setStatus("本機已暫存");
    } catch {
      setStatus("請另存專案");
    }
  }, []);

  const commit = useCallback(
    (
      updater: (current: Idef0Model) => Idef0Model,
      nextNode = node,
      nextSelected = selectedId,
    ) => {
      setHistory((stack) => [...stack.slice(-39), { model, node, selectedId }]);
      const next = canonicalizeModel(ensureActivityNotes(updater(model)));
      setModel(next);
      setNode(next.diagrams[nextNode] ? nextNode : "A-0");
      const diagramNow =
        next.diagrams[next.diagrams[nextNode] ? nextNode : "A-0"];
      const selectedNow =
        diagramNow.activities.find((activity) => activity.id === nextSelected)
          ?.id ??
        diagramNow.activities[0]?.id ??
        null;
      setSelectedId(selectedNow);
      const activity =
        diagramNow.activities.find((item) => item.id === selectedNow) ??
        diagramNow.activities[0] ??
        null;
      setDraft(draftFrom(activity, next, next.diagrams[nextNode] ? nextNode : "A-0"));
      setDirty(false);
      setError(null);
      persist(next);
    },
    [model, node, persist, selectedId],
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = canonicalizeModel(
          ensureActivityNotes(JSON.parse(raw) as Idef0Model),
        );
        if (parsed?.diagrams?.["A-0"]) {
          setModel(parsed);
          const startNode = parsed.diagrams.A0 ? "A0" : "A-0";
          setNode(startNode);
          const activity =
            parsed.diagrams[startNode]?.activities[0] ??
            parsed.diagrams["A-0"].activities[0];
          setSelectedId(activity?.id ?? "A0");
          setDraft(draftFrom(activity ?? null, parsed, startNode));
        }
      }
    } catch {
      // Keep the sample model if stored JSON is unreadable.
    }
    setHydrated(true);
    void folderStore("read")
      .then((handle) => {
        if (handle?.kind === "directory") setFolder(handle);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    persist(model);
  }, [hydrated, model, persist]);

  useEffect(() => {
    if (dirty) return;
    setDraft(draftFrom(selected, model, diagram.node));
  }, [diagram.node, dirty, model, selected]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modal && !dialog.open) dialog.showModal();
    if (!modal && dialog.open) dialog.close();
  }, [modal]);

  useEffect(() => {
    const win = interfaceWinRef.current;
    if (!interfaceOpen || !win || win.closed) return;
    win.document.open();
    win.document.write(interfaceListHtml(layerInterfaceView(model, diagram.node)));
    win.document.close();
  }, [diagram.node, interfaceOpen, model]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [contextMenu]);

  const applyView = useCallback(
    (
      scale: number,
      nextPan: { x: number; y: number },
      mode: "width" | "page" | null,
    ) => {
      const clamped = Math.max(0.12, Math.min(6, scale));
      viewScaleRef.current = clamped;
      panRef.current = nextPan;
      setViewScale(clamped);
      setPan(nextPan);
      setFitMode(mode);
    },
    [],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      const currentPan = panRef.current;
      applyView(
        viewScaleRef.current,
        { x: currentPan.x + dx, y: currentPan.y + dy },
        null,
      );
    },
    [applyView],
  );

  const fitWidth = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    const pad = 16;
    const availW = Math.max(40, paper.clientWidth - pad * 2);
    const scale = availW / diagramSize.width;
    applyView(scale, { x: pad, y: pad }, "width");
  }, [applyView, diagramSize.width]);

  const fitPage = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    const pad = 16;
    const availW = Math.max(40, paper.clientWidth - pad * 2);
    const availH = Math.max(40, paper.clientHeight - pad * 2);
    const scale = Math.min(
      availW / diagramSize.width,
      availH / diagramSize.height,
    );
    applyView(
      scale,
      {
        x: pad + (availW - diagramSize.width * scale) / 2,
        y: pad + (availH - diagramSize.height * scale) / 2,
      },
      "page",
    );
  }, [applyView, diagramSize.height, diagramSize.width]);

  const zoomAt = useCallback(
    (nextScale: number, originX: number, originY: number) => {
      const current = viewScaleRef.current;
      const clamped = Math.max(0.12, Math.min(6, nextScale));
      const ratio = clamped / current;
      const currentPan = panRef.current;
      applyView(
        clamped,
        {
          x: originX - (originX - currentPan.x) * ratio,
          y: originY - (originY - currentPan.y) * ratio,
        },
        null,
      );
    },
    [applyView],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const paper = paperRef.current;
      if (!paper) return;
      zoomAt(
        viewScaleRef.current * factor,
        paper.clientWidth / 2,
        paper.clientHeight / 2,
      );
    },
    [zoomAt],
  );

  useEffect(() => {
    if (fitMode === "page") fitPage();
    else if (fitMode === "width") fitWidth();
  }, [
    diagram.node,
    diagramSize.height,
    diagramSize.width,
    fitMode,
    fitPage,
    fitWidth,
  ]);

  useEffect(() => {
    const paper = paperRef.current;
    if (!paper) return;
    const observer = new ResizeObserver(() => {
      if (fitModeRef.current === "page") fitPage();
      else if (fitModeRef.current === "width") fitWidth();
    });
    observer.observe(paper);
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const action = interpretViewportWheel(event);
      if (action.type === "zoom") {
        const rect = paper.getBoundingClientRect();
        zoomAt(
          viewScaleRef.current * action.factor,
          event.clientX - rect.left,
          event.clientY - rect.top,
        );
        return;
      }
      panBy(action.dx, action.dy);
    };
    paper.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      paper.removeEventListener("wheel", onWheel);
    };
  }, [fitPage, fitWidth, panBy, zoomAt]);

  function guardDirty(): boolean {
    if (!dirtyRef.current) return true;
    alert("請先按右欄「套用修改」。若要放棄修改，請按 Esc。");
    return false;
  }

  function replaceModel(next: Idef0Model): boolean {
    if (!confirm("以新模型取代目前工作區？可按復原。")) return false;
    const start = next.diagrams.A0 ? "A0" : "A-0";
    commit(() => next, start, next.diagrams[start]?.activities[0]?.id ?? "A0");
    setFitMode("width");
    return true;
  }

  function undo() {
    if (!guardDirty()) return;
    const previous = history.at(-1);
    if (!previous) return;
    setHistory((stack) => stack.slice(0, -1));
    setModel(previous.model);
    setNode(previous.node);
    setSelectedId(previous.selectedId);
    const activity =
      previous.model.diagrams[previous.node]?.activities.find(
        (item) => item.id === previous.selectedId,
      ) ??
      previous.model.diagrams[previous.node]?.activities[0] ??
      null;
    setDraft(draftFrom(activity, previous.model, previous.node));
    setDirty(false);
    persist(previous.model);
  }

  function nav(nextNode: string, nextSelected?: string | null) {
    if (!guardDirty()) return;
    const target = model.diagrams[nextNode] ? nextNode : "A-0";
    setNode(target);
    const id =
      nextSelected ?? model.diagrams[target]?.activities[0]?.id ?? null;
    setSelectedId(id);
    setFitMode("width");
  }

  function applyEdit() {
    if (!selected) return;
    const name = draft.name.trim();
    if (!name) {
      alert("每個功能都需要 name，深度上限 30");
      return;
    }
    commit((current) => {
      const before = findActivity(current, selected.id)?.activity;
      let next = updateActivity(current, diagram.node, selected.id, (activity) => ({
        ...activity,
        name,
        description: draft.description,
        note: draft.note,
        inputs: itemsFromDraft(draft.inputs, current, diagram.node, "input"),
        outputs: itemsFromDraft(draft.outputs, current, diagram.node, "output"),
        controls: itemsFromDraft(draft.controls, current, diagram.node, "control"),
        mechanisms: itemsFromDraft(draft.mechanisms, current, diagram.node, "mechanism"),
      }));
      const after = findActivity(next, selected.id)?.activity;
      if (before && after) {
        next = remapChildIcomCodes(next, selected.id, before, after);
        next = remapSameLayerOutputCodes(
          next,
          diagram.node,
          selected.id,
          before,
          after,
        );
      }
      return next;
    });
  }

  const focusEditorField = useCallback(
    (id: string) => {
      if (modal) return;
      const field = document.getElementById(id) as
        HTMLTextAreaElement | HTMLInputElement | HTMLElement | null;
      if (!field) return;
      field.focus({ preventScroll: true });
      if ("value" in field && "setSelectionRange" in field) {
        const length = field.value.length;
        field.setSelectionRange(length, length);
      }
      field.scrollIntoView({ block: "nearest", inline: "nearest" });
      setFocusField(id);
    },
    [modal],
  );

  async function onImportFiles(files: FileList | null) {
    if (!files?.length) return;
    if (!guardDirty()) return;
    try {
      const payload = await Promise.all(
        [...files].map(async (file) => ({
          name: file.name,
          text: await file.text(),
        })),
      );
      const docs = payload.map((file) => ({
        file,
        data: parseYamlDocument(file.text),
      }));
      const named = docs.filter(({ data }) => typeof data.name === "string");
      const processOnly = docs.filter(
        ({ data }) =>
          Array.isArray(data.process) && typeof data.name !== "string",
      );
      if (
        named.length > 1 ||
        processOnly.length > 1 ||
        named.length + processOnly.length !== docs.length
      ) {
        throw new Error("請選一份完整專案，或一份黑箱搭配一份分解圖");
      }
      if (processOnly.length && !named.length) {
        if (!selected) throw new Error("請先選取要掛上分解圖的功能");
        const children = parseProcessNodes(processOnly[0].file.text);
        if (!confirm(`將此分解圖掛到 ${selected.name} 下方？原子圖將被取代。`))
          return;
        const nextNode = childDiagramNode(selected.id);
        commit(
          (current) => attachProcess(current, selected.id, children),
          nextNode,
          null,
        );
        setStatus(`已將分解圖掛到 ${selected.name}`);
        return;
      }
      if (named.length === 1 && processOnly.length === 1) {
        const context = parseImportedYaml([named[0].file]);
        const next = attachProcess(
          context,
          "A0",
          parseProcessNodes(processOnly[0].file.text),
        );
        replaceModel(next);
        return;
      }
      replaceModel(parseImportedYaml(payload));
    } catch (err) {
      setError(
        err instanceof Error ? `無法匯入：${err.message}` : "YAML 匯入失敗",
      );
    }
  }

  function promptNames(split: boolean, activity = selected) {
    if (!activity) return;
    const targetNode = split ? childDiagramNode(activity.id) : diagram.node;
    const existing = model.diagrams[targetNode]?.activities.length ?? 0;
    if (existing >= 7) return;
    const names = prompt(
      "各功能名稱請用全形逗號「，」隔開，最多共 7 項",
      split ? "子功能一，子功能二" : "新功能",
    );
    if (!names) return;
    const list = names
      .split("，")
      .map((item) => item.trim())
      .filter(Boolean);
    if (!list.length || existing + list.length > 7) {
      alert("請檢查功能數量");
      return;
    }
    if (split) {
      commit(
        (current) =>
          attachProcess(
            current,
            activity.id,
            list.map((name) => ({
              name,
              description: "",
              note: "",
              inputs: [],
              controls: [],
              outputs: [],
              mechanisms: [],
              process: [],
            })),
          ),
        targetNode,
        null,
      );
      return;
    }
    if (diagram.node === "A-0") return;
    commit(
      (current) => addNamedProcesses(current, diagram.node, list),
      diagram.node,
      null,
    );
  }

  function deleteSelected(activity = selected) {
    if (!activity || diagram.node === "A-0") return;
    if (!confirm("刪除此功能及全部子層，後續編號會遞補。")) return;
    const next = removeProcess(model, diagram.node, activity.id);
    const remain = next.diagrams[diagram.node]?.activities ?? [];
    if (!remain.length) {
      const parent = parentDiagramNode(diagram.node) ?? "A-0";
      commit(() => next, parent, parent === "A-0" ? "A0" : diagram.node);
      return;
    }
    commit(() => next, diagram.node, remain[0]?.id ?? null);
  }

  function insertSelected(
    place: "before" | "after" | "end",
    activity = selected,
  ) {
    if (diagram.node === "A-0") return;
    if (diagram.activities.length >= 7) return;
    const next = insertProcess(
      model,
      diagram.node,
      place === "end" ? null : activity?.id ?? null,
      place,
    );
    const createdId =
      place === "end" || !activity
        ? activityIdFor(diagram.node, diagram.activities.length + 1)
        : place === "before"
          ? activity.id
          : activityIdFor(
              diagram.node,
              diagram.activities.findIndex((item) => item.id === activity.id) + 2,
            );
    commit(() => next, diagram.node, createdId);
    setContextMenu(null);
    setModal(null);
  }

  function moveSelected(delta: -1 | 1, activity = selected) {
    if (!activity || diagram.node === "A-0") return;
    const index = diagram.activities.findIndex((item) => item.id === activity.id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= diagram.activities.length) return;
    const nextId = activityIdFor(diagram.node, target + 1);
    commit((current) => moveProcess(current, diagram.node, activity.id, delta), diagram.node, nextId);
    setContextMenu(null);
  }

  async function exportCurrent() {
    if (!guardDirty()) return;
    const base = layerBaseName(diagram.node);
    try {
      if (exportFormat === "Markdown") {
        await deliver(currentLayerFiles(model, diagram.node));
        return;
      }
      if (exportFormat === "zip") {
        downloadBlob(
          `${base}.zip`,
          makeZip(currentLayerFiles(model, diagram.node)),
        );
        setStatus(`已下載 ${base}.zip`);
        return;
      }
      if (exportFormat === "SVG") {
        await deliver([[`${base}.svg`, svg]]);
        return;
      }
      if (exportFormat === "PNG") {
        const blob = await svgToPngBlob(svg);
        downloadBlob(`${base}.png`, blob);
        setStatus(`已下載 ${base}.png`);
        return;
      }
      if (exportFormat === "本層 YAML") {
        await deliver([[`${base}.yaml`, layerYaml(model, diagram.node)]]);
        return;
      }
      if (exportFormat === "DOT") {
        await deliver([[`${base}.dot`, layerDot(model, diagram.node)]]);
        return;
      }
      if (exportFormat === "Graphviz") {
        await deliver([[`${base}.dot`, layerGraphviz(model, diagram.node)]]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "匯出失敗");
    }
  }

  async function deliver(files: [string, string][]) {
    if (!folder) {
      if (files.length === 1) {
        downloadBlob(files[0][0], files[0][1]);
        setStatus(`已下載 ${files[0][0]}`);
        return;
      }
      setFolderInfo("請先選擇工作目錄，或下載保留相對路徑的 ZIP。");
      setModal("folder");
      return;
    }
    if (await putFiles(folder, files)) {
      setStatus(
        `已儲存至 ${folder.name} ／ ${files.map((item) => item[0]).join("、")}`,
      );
    }
  }

  async function openProjectYaml(name: string, text: string) {
    const next = parseImportedYaml([{ name, text }]);
    if (!replaceModel(next)) return;
    setStatus(`已開啟 ${name}`);
    setError(null);
  }

  async function refreshSwitchFiles(
    dir: FileSystemDirectoryHandle,
    pattern: string,
  ) {
    const names = (await listDirectoryFileNames(dir)).filter(isYamlFileName);
    setSwitchFiles(names);
    const matches = names.filter((name) => matchFilePattern(name, pattern));
    setSwitchSelected((current) =>
      current && names.includes(current) ? current : matches.length === 1 ? matches[0] : null,
    );
  }

  async function chooseSwitchFolder() {
    if (!canPickDirectory()) {
      setSwitchInfo("請用 Chrome 或 Edge 直接開啟，或改用下方選擇 YAML 檔。");
      return;
    }
    try {
      const handle = await window.showDirectoryPicker?.({
        mode: "read",
        id: "idef0-work",
      });
      if (!handle) return;
      setSwitchDir(handle);
      setSwitchInfo("");
      await refreshSwitchFiles(handle, switchName);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setSwitchInfo("已取消選擇目錄。");
        return;
      }
      setSwitchInfo("未取得資料夾權限，請改選其他目錄。");
    }
  }

  async function switchProject() {
    if (!guardDirty()) return;
    setSwitchName(SWITCH_FILE_PATTERN);
    setSwitchSelected(null);
    setSwitchInfo("");
    setError(null);
    if (folder) {
      setSwitchDir(folder);
      try {
        await refreshSwitchFiles(folder, SWITCH_FILE_PATTERN);
      } catch {
        setSwitchFiles([]);
        setSwitchInfo("無法列出目前工作目錄的檔案，請重新選擇目錄。");
      }
    } else {
      setSwitchDir(null);
      setSwitchFiles([]);
    }
    setModal("switch");
  }

  async function confirmSwitch() {
    const typed = switchName.trim() || SWITCH_FILE_PATTERN;
    if (!switchDir) {
      if (!canPickDirectory()) {
        switchFileRef.current?.click();
        return;
      }
      setSwitchInfo("請先選擇工作目錄。");
      return;
    }
    const pattern = /[*?]/.test(typed);
    const fileName = pattern ? switchSelected : typed;
    if (!fileName || (pattern && !matchFilePattern(fileName, typed))) {
      setSwitchInfo("請選擇要開啟的 YAML 檔。");
      return;
    }
    try {
      const text = await readNamedFile(switchDir, fileName);
      if (text == null || !text.trim()) {
        setError(`無法開啟 ${fileName}，目前專案仍保持開啟。`);
        setModal(null);
        return;
      }
      const next = parseImportedYaml([{ name: fileName, text }]);
      setFolder(switchDir);
      try {
        await folderStore("write", switchDir);
      } catch {
        // Directory can still be used for this session.
      }
      setModal(null);
      if (!replaceModel(next)) return;
      setStatus(`已開啟 ${fileName}`);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? `無法開啟：${err.message}。目前專案仍保持開啟。`
          : "無法開啟所選檔案，目前專案仍保持開啟。",
      );
      setModal(null);
    }
  }

  async function onSwitchFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (!text.trim()) {
        setError(`無法開啟 ${file.name}，目前專案仍保持開啟。`);
        return;
      }
      await openProjectYaml(file.name, text);
    } catch (err) {
      setError(
        err instanceof Error
          ? `無法開啟：${err.message}。目前專案仍保持開啟。`
          : "無法開啟所選檔案，目前專案仍保持開啟。",
      );
    }
  }

  function openInterfaceList() {
    const popup = window.open(
      "",
      "idef0-interface-list",
      "popup=yes,width=760,height=680",
    );
    if (popup) {
      interfaceWinRef.current = popup;
      setInterfaceFallback(false);
      setInterfaceOpen(true);
      popup.document.open();
      popup.document.write(interfaceListHtml(layerInterfaceView(model, diagram.node)));
      popup.document.close();
      const timer = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(timer);
          if (interfaceWinRef.current === popup) {
            interfaceWinRef.current = null;
            setInterfaceOpen(false);
          }
        }
      }, 400);
      return;
    }
    setInterfaceFallback(true);
    setInterfaceOpen(true);
  }

  function closeInterfaceList() {
    interfaceWinRef.current?.close();
    interfaceWinRef.current = null;
    setInterfaceOpen(false);
    setInterfaceFallback(false);
  }

  async function chooseFolder() {
    if (!canPickDirectory()) {
      setFolderInfo("請用 Chrome 或 Edge 直接開啟，或使用 ZIP。");
      return;
    }
    try {
      const handle = await window.showDirectoryPicker?.({
        mode: "readwrite",
        id: "idef0-work",
      });
      if (!handle) return;
      setFolder(handle);
      try {
        await folderStore("write", handle);
        setFolderInfo("已設定工作目錄。");
      } catch {
        setFolderInfo("本次可用，但瀏覽器無法記住此目錄。");
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setFolderInfo("已取消。");
      } else {
        setFolderInfo("未取得資料夾權限，請改選其他目錄或下載 ZIP。");
      }
    }
  }

  async function forgetFolder() {
    setFolder(null);
    try {
      await folderStore("write", null);
      setFolderInfo("已取消指定，原有檔案仍保留。");
    } catch {
      setFolderInfo("本次已取消指定，無法清除儲存的設定。");
    }
  }

  function planningFiles(): [string, string][] {
    if (planTemplate === "2") {
      return planningTemplate2Files(
        { ...model, proposal: plan },
        { proposal: plan },
      );
    }
    const markdown = renderPlanningDocument({ ...model, proposal: plan });
    const pics = listDiagramNodes(model).map(
      (item) =>
        [`imgs/${layerBaseName(item)}.svg`, renderDiagramSvg(model, item)] as [
          string,
          string,
        ],
    );
    return [[PLANNING_DOCUMENT_FILENAME, markdown], ...pics];
  }

  async function makeProposal(mode: 1 | 2 | 3) {
    const meta: ProposalMeta = {};
    for (const [key] of PLAN_LABELS) {
      const value = plan[key]?.trim();
      if (value) meta[key] = value;
    }
    if (JSON.stringify(meta) !== JSON.stringify(model.proposal ?? {})) {
      commit((current) => ({ ...current, proposal: meta }));
    }
    const files = planningFiles();
    if (mode === 3) {
      setPlanText(files[0][1]);
      setPlanStatus(
        `共 ${files.length - 1} 張圖。附註會納入文件，分享前請確認內容。`,
      );
      return;
    }
    if (mode === 2) {
      downloadBlob("系統企劃書.zip", makeZip(files));
      setPlanStatus("已建立 ZIP，請解壓縮後開啟 Markdown。");
      return;
    }
    try {
      let dir = folder;
      if (!dir) {
        if (!canPickDirectory()) {
          setPlanStatus("此環境無法指定目錄，請改用「下載 ZIP（含圖）」。");
          return;
        }
        dir =
          (await window.showDirectoryPicker?.({
            mode: "readwrite",
            id: "idef0-work",
          })) ?? null;
        if (!dir) return;
        setFolder(dir);
        try {
          await folderStore("write", dir);
        } catch {
          // Directory can still be used for this session.
        }
      }
      if (await putFiles(dir, files)) {
        setPlanStatus(
          `已寫入 ${dir.name} ／ ${files[0][0]} 及 ${files.length - 1} 張 SVG。`,
        );
      } else {
        setPlanStatus("已取消覆寫。");
      }
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      setPlanStatus(
        name === "AbortError"
          ? "已取消。"
          : `未完成。${err instanceof Error ? err.message : ""} 可改用 ZIP。`,
      );
    }
  }

  function downloadPlanning() {
    if (!guardDirty()) return;
    if (planTemplate === "2") {
      downloadBlob(
        PLANNING_TEMPLATE2_ZIP,
        makeZip(planningTemplate2Files(model)),
      );
      setStatus(`已下載 ${PLANNING_TEMPLATE2_ZIP}`);
      return;
    }
    downloadBlob(
      PLANNING_DOCUMENT_FILENAME,
      renderPlanningDocument(model),
      "text/markdown;charset=utf-8",
    );
    setStatus(`已下載 ${PLANNING_DOCUMENT_FILENAME}`);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      if (modal) return;
      const field = JUMP_FIELDS[event.key.toLowerCase()];
      const target = event.target as HTMLElement | null;
      const editing = Boolean(
        target?.closest("input,textarea,select,[contenteditable]"),
      );
      if (field && !event.repeat && (event.altKey || !editing)) {
        event.preventDefault();
        focusEditorField(field);
        return;
      }
      if (dirty && event.key === "Escape") {
        setDraft(draftFrom(selected, model, diagram.node));
        setDirty(false);
        setStatus("已放棄欄位修改");
      }
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    }
    document.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [diagram.node, dirty, focusEditorField, modal, model, selected]);

  const treeButtons = [];
  treeButtons.push(
    <button
      key="A-0"
      type="button"
      className={node === "A-0" ? "active" : ""}
      onClick={() => nav("A-0", "A0")}
      style={{ paddingLeft: 10 }}
    >
      A-0　系統概觀
    </button>,
  );
  function walk(activityId: string, depth: number) {
    const child = childDiagramNode(activityId);
    const childDiagram = model.diagrams[child];
    if (!childDiagram) return;
    const count = countDiagramIssues(model, child);
    const parent = findActivity(model, activityId)?.activity;
    treeButtons.push(
      <button
        key={child}
        type="button"
        className={node === child ? "active" : ""}
        style={{ paddingLeft: depth <= 1 ? 10 : 10 + (depth - 1) * 8 }}
        onClick={() => nav(child)}
      >
        {child}　{parent?.name || childDiagram.title}
        {count ? ` · ${count}` : ""}
      </button>,
    );
    for (const activity of childDiagram.activities)
      walk(activity.id, depth + 1);
  }
  walk("A0", 1);

  return (
    <div className="workbench">
      <header className="wb-header">
        <strong className="wb-logo">IDEF0</strong>
        <b>功能解構工作臺</b>
        <span className="wb-status">{status}</span>
        <button
          type="button"
          onClick={() => {
            if (!guardDirty()) return;
            setNewName("");
            setFolderInfo(
              canPickDirectory()
                ? ""
                : "目前的預覽或瀏覽器可能無法選取目錄。請下載後用 Chrome 或 Edge 開啟，或下載 ZIP。",
            );
            setModal("new");
          }}
        >
          新建
        </button>
        <button type="button" onClick={() => void switchProject()}>
          切換
        </button>
        <button
          type="button"
          className="go"
          onClick={() => {
            if (!guardDirty()) return;
            void deliver([["專案.yaml", dumpProjectYaml(model)]]);
          }}
        >
          儲存
        </button>
        <div className="wb-menu">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={importOpen}
            onClick={() => setImportOpen((open) => !open)}
          >
            匯入
          </button>
          {importOpen ? (
            <div className="wb-menu-list" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setImportOpen(false);
                  if (!guardDirty()) return;
                  replaceModel(loadSampleModel());
                }}
              >
                MV産生器範例
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setImportOpen(false);
                  if (!guardDirty()) return;
                  replaceModel(loadOrderSampleModel());
                }}
              >
                訂單範例
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setImportOpen(false);
                  fileRef.current?.click();
                }}
              >
                匯入 YAML
              </button>
            </div>
          ) : null}
        </div>
        <input
          ref={fileRef}
          hidden
          multiple
          type="file"
          accept=".yaml,.yml,.json"
          onChange={(event) => {
            void onImportFiles(event.target.files);
            event.target.value = "";
          }}
        />
        <input
          ref={switchFileRef}
          hidden
          type="file"
          accept=".yaml,.yml"
          onChange={(event) => {
            void onSwitchFiles(event.target.files);
            event.target.value = "";
          }}
        />
        <button
          type="button"
          className="go"
          onClick={() => {
            if (!guardDirty()) return;
            setFolderInfo(
              canPickDirectory()
                ? ""
                : "目前的預覽或瀏覽器可能無法選取目錄。請下載後用 Chrome 或 Edge 開啟，或下載 ZIP。",
            );
            setModal("export");
          }}
        >
          匯出
        </button>
        <button
          type="button"
          onClick={() => {
            if (!guardDirty()) return;
            setTypeNameDraft("");
            setTypeEdits(
              Object.fromEntries(typeList(model).map((entry) => [entry.id, entry.name])),
            );
            setModal("types");
          }}
        >
          型態清單
        </button>
        <button
          type="button"
          onClick={() => {
            if (!guardDirty()) return;
            setSourceText(dumpProjectYaml(model));
            setModal("source");
          }}
        >
          編輯 YAML
        </button>
        <button
          type="button"
          onClick={() => {
            if (!guardDirty()) return;
            setPlan(model.proposal ?? {});
            setPlanStatus(
              folder
                ? `目前目錄　${folder.name}`
                : "寫入時可選取資料夾，或直接下載 ZIP。",
            );
            setPlanText("");
            setModal("proposal");
          }}
        >
          製作《系統企劃書》
        </button>
        <button type="button" onClick={() => setModal("help")}>
          使用說明
        </button>
      </header>

      {error ? <p className="wb-error">{error}</p> : null}

      <main className="wb-main">
        <aside className="wb-tree">
          <h3>模型階層</h3>
          {treeButtons}
          <small>分解圖共 {totalDecompositionIssues(model)} 項提醒</small>
          <hr />
          <h3>本圖功能</h3>
          {diagram.activities.map((activity) => (
            <button
              key={activity.id}
              type="button"
              className={activity.id === selected?.id ? "active" : ""}
              onClick={() => {
                if (!guardDirty()) return;
                setSelectedId(activity.id);
              }}
            >
              {activityLabel(diagram.node, activity)}　{activity.name}
            </button>
          ))}
          {diagram.node !== "A-0" && diagram.activities.length < 7 ? (
            <button
              type="button"
              className="go"
              onClick={() => {
                if (!guardDirty()) return;
                setModal("add");
              }}
            >
              ＋ 新增功能
            </button>
          ) : null}
          <hr />
          <button type="button" onClick={() => openInterfaceList()}>
            查看介面清單
          </button>
        </aside>

        <section className="wb-center">
          <div className="wb-bar">
            <button type="button" onClick={undo}>
              ↶ 復原
            </button>
            <b className="wb-title">
              {diagram.node} ·{" "}
              {diagram.node === "A-0" ? "系統黑箱" : "功能分解"}
            </b>
            <button type="button" onClick={() => zoomBy(1 / 1.2)}>
              −
            </button>
            <button type="button" onClick={fitWidth}>
              適寬
            </button>
            <button type="button" onClick={fitPage}>
              適頁
            </button>
            <button type="button" onClick={() => zoomBy(1.2)}>
              ＋
            </button>
            <select
              value={exportFormat}
              onChange={(event) => setExportFormat(event.target.value)}
            >
              <option>SVG</option>
              <option>PNG</option>
              <option>DOT</option>
              <option>Graphviz</option>
              <option value="Markdown">Markdown + SVG</option>
              <option value="zip">Markdown + SVG（ZIP）</option>
              <option>本層 YAML</option>
            </select>
            <button type="button" onClick={() => void exportCurrent()}>
              匯出
            </button>
          </div>
          <div
            className={`wb-paper${panning ? " panning" : ""}`}
            ref={paperRef}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              const hit = (event.target as HTMLElement).closest(
                "[data-activity]",
              );
              dragRef.current = {
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                panX: panRef.current.x,
                panY: panRef.current.y,
                moved: false,
                activityId: hit?.getAttribute("data-activity") ?? null,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const drag = dragRef.current;
              if (!drag || drag.pointerId !== event.pointerId) return;
              const dx = event.clientX - drag.startX;
              const dy = event.clientY - drag.startY;
              if (!drag.moved && Math.hypot(dx, dy) < 4) return;
              drag.moved = true;
              setPanning(true);
              setFitMode(null);
              setPan({ x: drag.panX + dx, y: drag.panY + dy });
            }}
            onPointerUp={(event) => {
              const drag = dragRef.current;
              if (!drag || drag.pointerId !== event.pointerId) return;
              dragRef.current = null;
              setPanning(false);
              if (drag.moved) {
                skipClickRef.current = true;
                return;
              }
              const id =
                drag.activityId ??
                (
                  document.elementFromPoint(
                    event.clientX,
                    event.clientY,
                  ) as HTMLElement | null
                )
                  ?.closest("[data-activity]")
                  ?.getAttribute("data-activity") ??
                null;
              if (!id) return;
              if (!guardDirty()) return;
              setSelectedId(id);
            }}
            onPointerCancel={() => {
              dragRef.current = null;
              setPanning(false);
            }}
            onContextMenu={(event) => {
              const id =
                (
                  document.elementFromPoint(
                    event.clientX,
                    event.clientY,
                  ) as HTMLElement | null
                )
                  ?.closest("[data-activity]")
                  ?.getAttribute("data-activity") ?? null;
              if (!id) {
                setContextMenu(null);
                return;
              }
              event.preventDefault();
              if (!guardDirty()) return;
              setSelectedId(id);
              setContextMenu({ x: event.clientX, y: event.clientY, activityId: id });
            }}
            onClick={(event) => {
              if (skipClickRef.current) {
                skipClickRef.current = false;
                event.preventDefault();
              }
            }}
            onDoubleClick={(event) => {
              const id =
                (
                  document.elementFromPoint(
                    event.clientX,
                    event.clientY,
                  ) as HTMLElement | null
                )
                  ?.closest("[data-activity]")
                  ?.getAttribute("data-activity") ?? null;
              if (!id) return;
              const child = childDiagramNode(id);
              if (model.diagrams[child]) nav(child);
            }}
          >
            <div
              className="wb-svg"
              style={{
                width: diagramSize.width,
                height: diagramSize.height,
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${viewScale})`,
              }}
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
          <div className="wb-bar wb-quick-bar">
            <div className="wb-quick" role="group" aria-label="快速定位欄位">
              <button
                type="button"
                data-field="inputs"
                className={focusField === "inputs" ? "on" : ""}
                style={{ color: "#235da6" }}
                title="定位至輸入（編輯時用 Alt + I）"
                onClick={() => focusEditorField("inputs")}
              >
                <kbd>I</kbd> 輸入
              </button>
              <button
                type="button"
                data-field="outputs"
                className={focusField === "outputs" ? "on" : ""}
                style={{ color: "#6245a2" }}
                title="定位至輸出（編輯時用 Alt + O）"
                onClick={() => focusEditorField("outputs")}
              >
                <kbd>O</kbd> 輸出
              </button>
              <button
                type="button"
                data-field="controls"
                className={focusField === "controls" ? "on" : ""}
                style={{ color: "#a35a09" }}
                title="定位至控制（編輯時用 Alt + C）"
                onClick={() => focusEditorField("controls")}
              >
                <kbd>C</kbd> 控制
              </button>
              <button
                type="button"
                data-field="mechanisms"
                className={focusField === "mechanisms" ? "on" : ""}
                style={{ color: "#067963" }}
                title="定位至機制（編輯時用 Alt + M）"
                onClick={() => focusEditorField("mechanisms")}
              >
                <kbd>M</kbd> 機制
              </button>
              <button
                type="button"
                data-field="note"
                className={focusField === "note" ? "on" : ""}
                style={{ color: "#506176" }}
                title="定位至附註（編輯時用 Alt + N）"
                onClick={() => focusEditorField("note")}
              >
                <kbd>N</kbd> 附註
              </button>
            </div>
            <small>● 分流　弧線跨越不相接</small>
          </div>
          <div className="wb-audit">
            <details open>
              <summary>
                本圖檢核　
                {analysis.issues.length
                  ? `${analysis.issues.length} 項提醒`
                  : "✓ 未發現差異"}
              </summary>
              {analysis.issues.map((issue, index) => (
                <div className="issue" key={`${issue.msg}-${index}`}>
                  {issue.msg}
                  {issue.to ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (!guardDirty() || !selected) return;
                          commit((current) =>
                            applyIssueFix(
                              current,
                              diagram.node,
                              selected.id,
                              issue,
                            ),
                          );
                        }}
                      >
                        {issue.to === "parent"
                          ? "補入上層"
                          : `分配至 ${activityLabel(diagram.node, selected)}`}
                      </button>
                      {issue.to === "parent" ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (!guardDirty()) return;
                            commit((current) =>
                              markLocalOnly(current, diagram.node, issue),
                            );
                          }}
                        >
                          只在本層顯現
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              ))}
            </details>
          </div>
        </section>

        <article className="wb-edit">
          {selected ? (
            <>
              <b>{activityLabel(diagram.node, selected)}　作業定義</b>
              <h3>功能名稱</h3>
              <input
                id="name"
                value={draft.name}
                onChange={(event) => {
                  setDraft((current) => ({
                    ...current,
                    name: event.target.value,
                  }));
                  setDirty(true);
                  setStatus("修改尚未套用");
                }}
              />
              <small>說明</small>
              <textarea
                id="desc"
                value={draft.description}
                onChange={(event) => {
                  setDraft((current) => ({
                    ...current,
                    description: event.target.value,
                  }));
                  setDirty(true);
                  setStatus("修改尚未套用");
                }}
              />
              <hr />
              <small>
                每列一項。型態從清單選擇。也可從選單插入本圖與上層的編號流程。
                <br />
                同名輸出自動接到輸入或控制。通道只在本層顯現，分支要指定上層編號。
              </small>
              {(
                [
                  ["inputs", "I 輸入", "#235da6"],
                  ["outputs", "O 輸出", "#6245a2"],
                  ["controls", "C 控制", "#a35a09"],
                  ["mechanisms", "M 機制", "#067963"],
                ] as [keyof Draft, string, string][]
              ).map(([field, label, color]) => {
                const kind = kindFromField(field);
                const rows = (draft[field] as IcomDraft[]) ?? [];
                const options = kind
                  ? icomPickerOptions(model, diagram.node, kind, selected?.id)
                  : [];
                const groups = [...new Set(options.map((option) => option.diagram))];
                const types = typeList(model);
                const parentChoices = kind
                  ? parentCodeOptions(model, diagram.node, kind)
                  : [];
                return (
                <div key={field} id={String(field)} tabIndex={-1}>
                  <h3 style={{ color }}>
                    <label htmlFor={`${field}-name-0`}>{label}</label>
                  </h3>
                  {rows.map((row, index) => (
                    <div className="wb-icom-row" key={`${field}-${index}`}>
                      <input
                        id={`${field}-name-${index}`}
                        value={row.name}
                        onFocus={() => setFocusField(String(field))}
                        onChange={(event) => {
                          const name = event.target.value;
                          setDraft((current) => ({
                            ...current,
                            [field]: (current[field] as IcomDraft[]).map((item, itemIndex) =>
                              itemIndex === index ? { ...item, name, code: undefined } : item,
                            ),
                          }));
                          setDirty(true);
                          setStatus("修改尚未套用");
                        }}
                      />
                      <select
                        aria-label={`${label}型態`}
                        value={row.type}
                        disabled={Boolean(row.code) && !row.local && !row.branch}
                        onFocus={() => setFocusField(String(field))}
                        onChange={(event) => {
                          const type = event.target.value;
                          setDraft((current) => ({
                            ...current,
                            [field]: (current[field] as IcomDraft[]).map((item, itemIndex) =>
                              itemIndex === index ? { ...item, type } : item,
                            ),
                          }));
                          setDirty(true);
                          setStatus("修改尚未套用");
                        }}
                      >
                        <option value=""></option>
                        {types.map((entry) => (
                          <option key={entry.id} value={entry.id}>
                            {entry.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((current) => ({
                            ...current,
                            [field]: (current[field] as IcomDraft[]).filter((_, itemIndex) => itemIndex !== index),
                          }));
                          setDirty(true);
                          setStatus("修改尚未套用");
                        }}
                      >
                        刪
                      </button>
                      {diagram.node !== "A-0" ? (
                        <>
                          <select
                            aria-label={`${label}畫法`}
                            value={row.local ? "tunnel" : row.branch ? "branch" : "plain"}
                            onFocus={() => setFocusField(String(field))}
                            onChange={(event) => {
                              const mode = event.target.value;
                              setDraft((current) => ({
                                ...current,
                                [field]: (current[field] as IcomDraft[]).map((item, itemIndex) => {
                                  if (itemIndex !== index) return item;
                                  if (mode === "tunnel") {
                                    return { name: item.name, type: item.type, local: true };
                                  }
                                  if (mode === "branch") {
                                    return {
                                      name: item.name,
                                      type: item.type,
                                      branch: item.branch || parentChoices[0]?.code || "",
                                    };
                                  }
                                  return { name: item.name, type: item.type };
                                }),
                              }));
                              setDirty(true);
                              setStatus("修改尚未套用");
                            }}
                          >
                            <option value="plain">一般</option>
                            <option value="tunnel">通道</option>
                            <option value="branch">分支</option>
                          </select>
                          {row.branch ? (
                            <select
                              aria-label={`${label}上層編號`}
                              value={row.branch}
                              onFocus={() => setFocusField(String(field))}
                              onChange={(event) => {
                                const branch = event.target.value;
                                setDraft((current) => ({
                                  ...current,
                                  [field]: (current[field] as IcomDraft[]).map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, branch, local: undefined, code: undefined } : item,
                                  ),
                                }));
                                setDirty(true);
                                setStatus("修改尚未套用");
                              }}
                            >
                              {parentChoices.map((choice) => (
                                <option key={choice.code} value={choice.code}>
                                  {choice.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span />
                          )}
                        </>
                      ) : null}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((current) => ({
                        ...current,
                        [field]: [...(current[field] as IcomDraft[]), { name: "", type: "" }],
                      }));
                      setDirty(true);
                      setStatus("修改尚未套用");
                    }}
                  >
                    ＋
                  </button>
                  {kind ? (
                    <select
                      aria-label={`插入${label}`}
                      value=""
                      onChange={(event) => {
                        const picked = options.find(
                          (option) =>
                            `${option.diagram}:${option.code}` === event.target.value,
                        );
                        if (!picked) return;
                        const nextRow: IcomDraft = {
                          name: picked.item.name,
                          type: typeIdForName(model, picked.item.type),
                        };
                        if (diagram.node !== "A-0") nextRow.code = picked.code;
                        setDraft((current) => {
                          const currentRows = current[field] as IcomDraft[];
                          if (currentRows.some((item) => item.code === nextRow.code && nextRow.code)) {
                            return current;
                          }
                          return { ...current, [field]: [...currentRows, nextRow] };
                        });
                        setDirty(true);
                        setStatus("修改尚未套用");
                      }}
                    >
                      <option value=""></option>
                      {groups.map((group) => (
                        <optgroup key={group} label={group}>
                          {options
                            .filter((option) => option.diagram === group)
                            .map((option) => (
                              <option
                                key={`${option.diagram}:${option.code}`}
                                value={`${option.diagram}:${option.code}`}
                              >
                                {option.label}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                  ) : null}
                </div>
                );
              })}
              <h3 style={{ color: "#506176" }}>
                <label htmlFor="note">N 附註</label>
              </h3>
              <textarea
                id="note"
                rows={4}
                placeholder="自由文字，可分行記錄"
                value={draft.note}
                onFocus={() => setFocusField("note")}
                onChange={(event) => {
                  setDraft((current) => ({
                    ...current,
                    note: event.target.value,
                  }));
                  setDirty(true);
                  setStatus("修改尚未套用");
                }}
              />
              <button type="button" className="go" onClick={applyEdit}>
                套用修改
              </button>{" "}
              <button
                type="button"
                onClick={() => {
                  if (!guardDirty() || !selected) return;
                  if (hasChild) nav(childNode);
                  else promptNames(true);
                }}
              >
                {hasChild ? "進入子圖" : "分解作業"}
              </button>
              {diagram.node !== "A-0" ? (
                <>
                  <hr />
                  <button
                    type="button"
                    onClick={() => {
                      if (!guardDirty()) return;
                      deleteSelected();
                    }}
                  >
                    刪除作業
                  </button>
                </>
              ) : null}
            </>
          ) : (
            <p>請選取一個活動方塊。</p>
          )}
        </article>
      </main>

      {modal ? (
        <dialog
          className="wb-modal"
          ref={dialogRef}
          onClose={() => setModal(null)}
        >
          <button
            type="button"
            className="wb-close"
            onClick={() => setModal(null)}
          >
            關閉
          </button>
          {modal === "source" ? (
            <>
              <h2>編輯 YAML</h2>
              <textarea
                id="src"
                spellCheck={false}
                value={sourceText}
                onChange={(event) => setSourceText(event.target.value)}
              />
              <button
                type="button"
                className="go"
                onClick={() => {
                  try {
                    const next = projectToModel(parseProjectTree(sourceText));
                    setModal(null);
                    commit(() => next, next.diagrams.A0 ? "A0" : "A-0", "A0");
                  } catch (err) {
                    alert(
                      err instanceof Error ? err.message : "無法套用原始碼",
                    );
                  }
                }}
              >
                套用並重新繪圖
              </button>
            </>
          ) : null}
          {modal === "add" ? (
            <>
              <h2>新增功能</h2>
              {selectedId && diagram.activities.some((item) => item.id === selectedId) ? (
                <>
                  <p>
                    相對目前選取的 {selectedId}{" "}
                    {diagram.activities.find((item) => item.id === selectedId)?.name}
                  </p>
                  <button
                    type="button"
                    className="go"
                    disabled={diagram.activities.length >= 7}
                    onClick={() => insertSelected("before")}
                  >
                    新增前置作業
                  </button>{" "}
                  <button
                    type="button"
                    className="go"
                    disabled={diagram.activities.length >= 7}
                    onClick={() => insertSelected("after")}
                  >
                    新增後續作業
                  </button>
                </>
              ) : (
                <>
                  <p>目前沒有選取作業，將加在本層最後。</p>
                  <button
                    type="button"
                    className="go"
                    disabled={diagram.activities.length >= 7}
                    onClick={() => insertSelected("end")}
                  >
                    加在本層最後
                  </button>
                </>
              )}
            </>
          ) : null}
          {modal === "types" ? (
            <>
              <h2>型態清單</h2>
              <table className="wb-type-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>型態名稱</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {typeList(model).map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.id}</td>
                      <td>
                        <input
                          value={typeEdits[entry.id] ?? entry.name}
                          onChange={(event) =>
                            setTypeEdits((current) => ({
                              ...current,
                              [entry.id]: event.target.value,
                            }))
                          }
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              commit((current) =>
                                renameFlowType(
                                  current,
                                  entry.id,
                                  typeEdits[entry.id] ?? entry.name,
                                ),
                              );
                            } catch (err) {
                              alert(err instanceof Error ? err.message : "無法更新型態");
                            }
                          }}
                        >
                          更新
                        </button>{" "}
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              commit((current) => deleteFlowType(current, entry.id));
                            } catch (err) {
                              alert(err instanceof Error ? err.message : "無法刪除型態");
                            }
                          }}
                        >
                          刪除
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <label>
                新型態名稱
                <input
                  value={typeNameDraft}
                  onChange={(event) => setTypeNameDraft(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="go"
                onClick={() => {
                  try {
                    commit((current) => addFlowType(current, typeNameDraft));
                    setTypeNameDraft("");
                    setTypeEdits((current) => current);
                  } catch (err) {
                    alert(err instanceof Error ? err.message : "無法新增型態");
                  }
                }}
              >
                新增
              </button>
            </>
          ) : null}
          {modal === "help" ? (
            <>
              <h2>從黑箱到單元程式</h2>
              <ol>
                <li>
                  點圖下方的按鈕或在欄位外按
                  I、O、C、M、N，游標會移至欄位末端。編輯中可用 Alt
                  加字母切換，也可按 Tab 移至下一欄。附註隨 YAML
                  儲存，不參與連線及檢核。
                </li>
                <li>
                  按「新建」，設定系統名稱與工作目錄，再在 A-0
                  定義全系統。右欄每列填一個介面名稱，型態從清單選擇。編輯後先按「套用修改」再切換。
                </li>
                <li>
                  按「分解作業」，用全形逗號分隔 2 至 7
                  個功能名稱。點方塊選取，從下方檢核列分配上層介面。可再向下分解。
                </li>
                <li>
                  同層輸出與其他功能的輸入或控制同名即連線。型別不同會提醒。外部輸出若也供內部使用，請在上層明列。多個來源請用不同名稱區分。
                </li>
                <li>
                  「匯入」可載入 MV産生器範例或訂單範例，也可匯入 YAML。範例中選
                  A2，可看到語音合成器與字幕合成器。試在 A2 加入控制「語速」，再按「補入上層」。
                </li>
                <li>
                  「儲存」可保留所有層次。下層連到上層 ICOM
                  的流程只存編號，名稱以上層為準。匯入時選完整專案，或同選 a-0.yaml 和
                  a0.yaml。單選 process 檔會掛在選取的功能下。本層 YAML
                  僅匯出一層。編號按排列重建，註解、額外欄位與原排版不保留。
                </li>
                <li>
                  請使用可信任的簡單
                  YAML。自動暫存依瀏覽器而定，關閉前請另存。圓點是分流，弧線代表跨線不相接。I、C、O、M
                  編號依上層排列，問號表示上層未列。密集標籤或回饋線可能交疊，可查介面清單。按「匯出」選擇文件範本與存檔目錄路徑：範本一下載「系統企劃書.md」，內含
                  Graphviz
                  附錄；範本二下載「系統企劃書.zip」，內含表格、檢核清單與 imgs
                  圖檔。同一對話框可匯出本層 SVG、PNG、DOT、Graphviz、Markdown + SVG
                  或本層 YAML。按「製作《系統企劃書》」可預覽、下載 ZIP
                  或寫入工作目錄。Graphviz
                  會下載本層 .dot，繪圖規則與企劃書附錄相同。Markdown + SVG
                  會在目錄建立本層 .md 並將圖存入 imgs，圖檔路徑相對於
                  .md。若使用 ZIP，請先解壓縮。工作臺圖面的邊界輸入、輸出與機制寫成
                  I1 名稱，控制寫成 C1 名稱。內部流只寫名稱。
                </li>
                <li>
                  圖面滾輪：一般滾輪上下捲動，Shift
                  加滾輪左右捲動，Ctrl 加滾輪縮放（向前放大、向後縮小）。拖曳仍可平移圖面。工具列的適頁、適寬、＋、− 維持不變。
                </li>
              </ol>
              <small>IDEF0 工作臺 · 依 1.4 參考介面修訂</small>
            </>
          ) : null}
          {modal === "new" ? (
            <>
              <h2>新建</h2>
              <label>
                系統名稱
                <input
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="未命名系統"
                />
              </label>
              <h3>工作目錄設定</h3>
              <p>
                目前位置　<b>{folder?.name || "尚未選取"}</b>
              </p>
              <button
                type="button"
                className="go"
                onClick={() => void chooseFolder()}
              >
                選擇資料夾
              </button>{" "}
              {folder ? (
                <button type="button" onClick={() => void forgetFolder()}>
                  取消指定
                </button>
              ) : null}
              <p className="wb-warn">{folderInfo}</p>
              <p>
                在 Windows 資料夾選擇視窗按 Alt + D，貼上完整路徑，按 Enter
                後選取該資料夾。此處只顯示資料夾名稱。重新開啟時，瀏覽器可能再次要求授權。
              </p>
              <button
                type="button"
                className="go"
                onClick={() => {
                  const name = newName.trim();
                  if (!name) {
                    alert("請輸入系統名稱");
                    return;
                  }
                  setModal(null);
                  replaceModel(createBlankModel(name));
                }}
              >
                建立
              </button>
            </>
          ) : null}
          {modal === "switch" ? (
            <>
              <h2>切換</h2>
              <h3>工作目錄</h3>
              <p>
                目前位置　<b>{switchDir?.name || "尚未選取"}</b>
              </p>
              <button
                type="button"
                className="go"
                onClick={() => void chooseSwitchFolder()}
              >
                選擇資料夾
              </button>
              <p className="wb-warn">{switchInfo}</p>
              <div className="wb-switch-files" role="listbox" aria-label="YAML 檔案">
                {switchFiles.length ? (
                  switchFiles.map((name) => (
                    <button
                      key={name}
                      type="button"
                      role="option"
                      aria-selected={switchSelected === name}
                      onClick={() => {
                        setSwitchSelected(name);
                        setSwitchName(name);
                      }}
                    >
                      {name}
                    </button>
                  ))
                ) : (
                  <p style={{ margin: "8px 10px" }}>
                    {switchDir ? "這個目錄沒有 YAML 檔。" : "請先選擇工作目錄。"}
                  </p>
                )}
              </div>
              <label>
                檔案名稱
                <input
                  aria-label="檔案名稱"
                  value={switchName}
                  onChange={(event) => {
                    const next = event.target.value;
                    setSwitchName(next);
                    if (switchFiles.includes(next)) setSwitchSelected(next);
                  }}
                />
              </label>
              <p className="wb-switch-type">存檔類型：YAML 檔案 (*.yaml)</p>
              {!canPickDirectory() ? (
                <p>
                  <button
                    type="button"
                    onClick={() => switchFileRef.current?.click()}
                  >
                    選擇 YAML 檔
                  </button>
                </p>
              ) : null}
              <button
                type="button"
                className="go"
                onClick={() => void confirmSwitch()}
              >
                開啟
              </button>{" "}
              <button type="button" onClick={() => setModal(null)}>
                取消
              </button>
            </>
          ) : null}
          {modal === "export" ? (
            <>
              <h2>匯出</h2>
              <label className="plan-template">
                文件範本
                <select
                  aria-label="文件範本"
                  value={planTemplate}
                  onChange={(event) =>
                    setPlanTemplate(event.target.value === "2" ? "2" : "1")
                  }
                >
                  <option value="1">範本一</option>
                  <option value="2">範本二</option>
                </select>
              </label>
              <h3>存檔目錄路徑</h3>
              <p>
                目前位置　<b>{folder?.name || "尚未選取"}</b>
              </p>
              <button
                type="button"
                className="go"
                onClick={() => void chooseFolder()}
              >
                選擇資料夾
              </button>{" "}
              {folder ? (
                <button type="button" onClick={() => void forgetFolder()}>
                  取消指定
                </button>
              ) : null}
              <p className="wb-warn">{folderInfo}</p>
              <p>
                瀏覽器只顯示資料夾名稱。在 Windows 資料夾選擇視窗按 Alt + D，貼上完整路徑後選取該資料夾。
              </p>
              <hr />
              <h3>本層匯出</h3>
              <label className="plan-template">
                格式
                <select
                  aria-label="本層匯出格式"
                  value={exportFormat}
                  onChange={(event) => setExportFormat(event.target.value)}
                >
                  <option>SVG</option>
                  <option>PNG</option>
                  <option>DOT</option>
                  <option>Graphviz</option>
                  <option value="Markdown">Markdown + SVG</option>
                  <option value="zip">Markdown + SVG（ZIP）</option>
                  <option>本層 YAML</option>
                </select>
              </label>
              <div className="wb-bar">
                <button
                  type="button"
                  className="go"
                  onClick={() => void exportCurrent()}
                >
                  匯出本層
                </button>
                <button type="button" className="go" onClick={downloadPlanning}>
                  匯出企統企劃書
                </button>
              </div>
            </>
          ) : null}
          {modal === "folder" ? (
            <>
              <h2>工作目錄</h2>
              <p>
                目前位置　<b>{folder?.name || "尚未選取"}</b>
              </p>
              <button
                type="button"
                className="go"
                onClick={() => void chooseFolder()}
              >
                選擇資料夾
              </button>{" "}
              {folder ? (
                <button type="button" onClick={() => void forgetFolder()}>
                  取消指定
                </button>
              ) : null}
              <p className="wb-warn">{folderInfo}</p>
              <p>
                在 Windows 資料夾選擇視窗按 Alt + D，貼上完整路徑，按 Enter
                後選取該資料夾。此處只顯示資料夾名稱。重新開啟時，瀏覽器可能再次要求授權。
              </p>
              <hr />
              <h3>本層 Markdown 與 SVG</h3>
              <pre>{`${folder?.name || "工作目錄"}/${layerBaseName(diagram.node)}.md\n${folder?.name || "工作目錄"}/imgs/${layerBaseName(diagram.node)}.svg`}</pre>
              <p>
                Markdown 使用{" "}
                <code>./imgs/{layerBaseName(diagram.node)}.svg</code>
                。如需搬移，請連同 imgs
                一起移動。其他格式與專案檔也會存入工作目錄。
              </p>
              <button
                type="button"
                className="go"
                disabled={!folder}
                onClick={() =>
                  void deliver(currentLayerFiles(model, diagram.node))
                }
              >
                匯出本層 Markdown 與 SVG
              </button>{" "}
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    `${layerBaseName(diagram.node)}.zip`,
                    makeZip(currentLayerFiles(model, diagram.node)),
                  )
                }
              >
                下載 ZIP
              </button>
            </>
          ) : null}
          {modal === "proposal" ? (
            <>
              <h2>製作《系統企劃書》</h2>
              <p>
                彙整整個專案。請先選擇文件範本。範本一維持「系統企劃書.md」與
                Graphviz 附錄；範本二依上傳範本產生表格、檢核清單與 imgs
                圖檔。此處可預覽原文、下載含圖 ZIP，或寫入工作目錄。
              </p>
              <label className="plan-template">
                文件範本
                <select
                  aria-label="製作企劃書文件範本"
                  value={planTemplate}
                  onChange={(event) =>
                    setPlanTemplate(event.target.value === "2" ? "2" : "1")
                  }
                >
                  <option value="1">範本一（Graphviz 附錄）</option>
                  <option value="2">範本二（表格與圖檔）</option>
                </select>
              </label>
              <details>
                <summary>補充企劃資料（選填）</summary>
                <p>產生時一併記入目前模型。若要保留，請另按「儲存」。</p>
                {PLAN_LABELS.map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <textarea
                      rows={2}
                      value={plan[key] ?? ""}
                      onChange={(event) =>
                        setPlan((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                      }
                    />
                  </label>
                ))}
              </details>
              <p role="status">{planStatus}</p>
              <div className="wb-bar">
                <button
                  type="button"
                  className="go"
                  onClick={() => void makeProposal(1)}
                >
                  寫入工作目錄
                </button>
                <button type="button" onClick={() => void makeProposal(2)}>
                  下載 ZIP（含圖）
                </button>
                <button type="button" onClick={() => void makeProposal(3)}>
                  預覽 Markdown 原文
                </button>
                <button type="button" onClick={downloadPlanning}>
                  匯出企統企劃書
                </button>
              </div>
              <pre className="plan-text">{planText}</pre>
            </>
          ) : null}
        </dialog>
      ) : null}
      {contextMenu ? (
        <div
          className="wb-context"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          onClick={(event) => event.stopPropagation()}
        >
          {(() => {
            const activity =
              diagram.activities.find((item) => item.id === contextMenu.activityId) ??
              null;
            const index = diagram.activities.findIndex(
              (item) => item.id === contextMenu.activityId,
            );
            const activityHasChild = Boolean(
              activity && model.diagrams[childDiagramNode(activity.id)],
            );
            const canDecompose = Boolean(activity && !activityHasChild);
            const canDelete = diagram.node !== "A-0";
            const canMoveEarlier = diagram.node !== "A-0" && index > 0;
            const canMoveLater =
              diagram.node !== "A-0" &&
              index >= 0 &&
              index < diagram.activities.length - 1;
            const canInsert =
              diagram.node !== "A-0" && diagram.activities.length < 7;
            return (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canDecompose}
                  onClick={() => {
                    if (!activity || !canDecompose) return;
                    setContextMenu(null);
                    promptNames(true, activity);
                  }}
                >
                  分解作業
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canInsert}
                  onClick={() => {
                    if (!activity || !canInsert) return;
                    insertSelected("before", activity);
                  }}
                >
                  新增前置作業
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canInsert}
                  onClick={() => {
                    if (!activity || !canInsert) return;
                    insertSelected("after", activity);
                  }}
                >
                  新增後續作業
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canMoveEarlier}
                  onClick={() => {
                    if (!activity || !canMoveEarlier) return;
                    moveSelected(-1, activity);
                  }}
                >
                  作業前移
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canMoveLater}
                  onClick={() => {
                    if (!activity || !canMoveLater) return;
                    moveSelected(1, activity);
                  }}
                >
                  作業後移
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canDelete}
                  onClick={() => {
                    if (!activity || !canDelete) return;
                    setContextMenu(null);
                    deleteSelected(activity);
                  }}
                >
                  刪除作業
                </button>
              </>
            );
          })()}
        </div>
      ) : null}
      {interfaceOpen && interfaceFallback ? (
        <div
          className="wb-interface-panel"
          style={{ left: interfacePos.x, top: interfacePos.y }}
        >
          <button type="button" className="wb-close" onClick={() => closeInterfaceList()}>
            關閉
          </button>
          <h2
            onPointerDown={(event) => {
              interfaceDragRef.current = {
                dx: event.clientX - interfacePos.x,
                dy: event.clientY - interfacePos.y,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const drag = interfaceDragRef.current;
              if (!drag) return;
              setInterfacePos({
                x: event.clientX - drag.dx,
                y: event.clientY - drag.dy,
              });
            }}
            onPointerUp={() => {
              interfaceDragRef.current = null;
            }}
          >
            本層介面清單
          </h2>
          {(() => {
            const view = layerInterfaceView(model, diagram.node);
            return (
              <div className="wb-interface">
                <p>{view.title}</p>
                <h3>作業與 ICOM</h3>
                <table className="wb-type-table">
                  <thead>
                    <tr>
                      <th>作業</th>
                      <th>I 輸入</th>
                      <th>C 控制</th>
                      <th>O 輸出</th>
                      <th>M 機制</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.activities.map((activity) => (
                      <tr key={activity.id}>
                        <td>
                          {activity.id} {activity.name}
                        </td>
                        <td>{activity.inputs.join("、") || "—"}</td>
                        <td>{activity.controls.join("、") || "—"}</td>
                        <td>{activity.outputs.join("、") || "—"}</td>
                        <td>{activity.mechanisms.join("、") || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <h3>介面流向</h3>
                <table className="wb-type-table">
                  <thead>
                    <tr>
                      <th>來源</th>
                      <th>介面</th>
                      <th>型態</th>
                      <th>接收端</th>
                      <th>類別</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.flows.map((row, index) => (
                      <tr key={`${row.source}-${row.name}-${row.target}-${index}`}>
                        <td>{row.source}</td>
                        <td>{row.name}</td>
                        <td>{row.type || "—"}</td>
                        <td>{row.target}</td>
                        <td>{row.kind}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <h3>機制</h3>
                {view.mechanisms.length ? (
                  <ul>
                    {view.mechanisms.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                ) : (
                  <p>本層沒有機制。</p>
                )}
                {view.issues.length ? (
                  <>
                    <h3>檢核</h3>
                    <ul>
                      {view.issues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            );
          })()}
        </div>
      ) : null}
    </div>
  );
}
