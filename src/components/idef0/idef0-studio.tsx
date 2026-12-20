"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  addProcess,
  childDiagramNode,
  createBlankModel,
  decomposeActivity,
  diagramTitle,
  findActivity,
  itemLabel,
  listDiagramNodes,
  removeProcess,
  updateActivity,
} from "@/lib/idef0/model";
import { renderDiagramDot } from "@/lib/idef0/render-dot";
import {
  defaultMermaidDirection,
  renderDiagramMermaid,
  type MermaidDirection,
} from "@/lib/idef0/render-mermaid";
import {
  PLANNING_DOCUMENT_FILENAME,
  renderPlanningDocument,
} from "@/lib/idef0/render-planning-md";
import { renderDiagramSvg } from "@/lib/idef0/render-svg";
import { loadSampleModel } from "@/lib/idef0/sample";
import type { Activity, IcomItem, IcomKind, Idef0Model } from "@/lib/idef0/types";
import { ICOM_LABEL, ICOM_ORDER } from "@/lib/idef0/types";
import { verifyCurrent } from "@/lib/idef0/verify";
import {
  dumpAMinus0Yaml,
  dumpCombinedYaml,
  dumpDecompositionYaml,
  parseImportedYaml,
} from "@/lib/idef0/yaml";

const STORAGE_KEY = "idef0-studio-model-v1";
const ICOM_KINDS: IcomKind[] = ICOM_ORDER;

function downloadText(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function svgToPngBlob(svg: string): Promise<Blob> {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width * 2;
    canvas.height = image.height * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法建立畫布");
    ctx.scale(2, 2);
    ctx.fillStyle = "#f6f1e7";
    ctx.fillRect(0, 0, image.width, image.height);
    ctx.drawImage(image, 0, 0);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => {
        if (value) resolve(value);
        else reject(new Error("PNG 匯出失敗"));
      }, "image/png");
    });
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function itemsOf(activity: Activity, kind: IcomKind): IcomItem[] {
  if (kind === "input") return activity.inputs;
  if (kind === "control") return activity.controls;
  if (kind === "output") return activity.outputs;
  return activity.mechanisms;
}

function withItems(activity: Activity, kind: IcomKind, items: IcomItem[]): Activity {
  if (kind === "input") return { ...activity, inputs: items };
  if (kind === "control") return { ...activity, controls: items };
  if (kind === "output") return { ...activity, outputs: items };
  return { ...activity, mechanisms: items };
}

export function Idef0Studio() {
  const [model, setModel] = useState<Idef0Model>(() => loadSampleModel());
  const [node, setNode] = useState("A-0");
  const [selectedId, setSelectedId] = useState<string | null>("A0");
  const [yamlTab, setYamlTab] = useState<"a-0" | "child" | "model">("a-0");
  const [mermaidDirection, setMermaidDirection] = useState<MermaidDirection>("LR");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const hydrated = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Idef0Model;
        if (parsed?.diagrams?.["A-0"]) setModel(parsed);
      }
    } catch {
      // Keep the sample model if stored JSON is unreadable.
    }
    hydrated.current = true;
  }, []);

  useEffect(() => {
    if (!hydrated.current) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
  }, [model]);

  const diagram = model.diagrams[node] ?? model.diagrams["A-0"];
  const mermaidText = renderDiagramMermaid(model, diagram.node, mermaidDirection);

  useEffect(() => {
    setMermaidDirection(
      defaultMermaidDirection(diagram.node, diagram.activities.length)
    );
  }, [diagram.node, diagram.activities.length]);
  const selected =
    diagram.activities.find((activity) => activity.id === selectedId) ??
    diagram.activities[0] ??
    null;
  const svg = useMemo(
    () => renderDiagramSvg(model, diagram.node, { selectedId: selected?.id }),
    [model, diagram.node, selected?.id]
  );
  const issues = useMemo(() => verifyCurrent(model, diagram.node), [model, diagram.node]);
  const unusedMechanisms = useMemo(() => {
    if (diagram.node === "A-0") return [];
    const parentId = diagram.node === "A0" ? "A0" : diagram.node;
    const parent = findActivity(model, parentId)?.activity;
    if (!parent) return [];
    const used = new Set(
      diagram.activities.flatMap((activity) => activity.mechanisms.map((item) => item.name))
    );
    return parent.mechanisms.filter((item) => item.name && !used.has(item.name));
  }, [model, diagram]);

  function replaceModel(next: Idef0Model, nextNode = node) {
    setModel(next);
    setNode(next.diagrams[nextNode] ? nextNode : "A-0");
    setError(null);
  }

  function patchSelected(updater: (activity: Activity) => Activity) {
    if (!selected) return;
    setModel((current) => updateActivity(current, diagram.node, selected.id, updater));
  }

  async function onImportFiles(files: FileList | null) {
    if (!files?.length) return;
    try {
      const payload = await Promise.all(
        [...files].map(async (file) => ({
          name: file.name,
          text: await file.text(),
        }))
      );
      const next = parseImportedYaml(payload);
      replaceModel(next, next.diagrams.A0 ? "A0" : "A-0");
      setSelectedId(next.diagrams.A0?.activities[0]?.id ?? "A0");
      setNotice(`已匯入 ${payload.map((file) => file.name).join("、")}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "YAML 匯入失敗");
    }
  }

  async function exportPng() {
    try {
      const blob = await svgToPngBlob(svg);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${model.systemName}-${diagram.node}.png`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PNG 匯出失敗");
    }
  }

  const yamlText =
    yamlTab === "a-0"
      ? dumpAMinus0Yaml(model)
      : yamlTab === "child" && model.diagrams.A0
        ? dumpDecompositionYaml(model, diagram.node === "A-0" ? "A0" : diagram.node)
        : dumpCombinedYaml(model);

  return (
    <div className="idef0-studio">
      <div className="idef0-toolbar">
        <div className="idef0-toolbar-group">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              replaceModel(loadSampleModel(), "A-0");
              setSelectedId("A0");
              setNotice("已載入閩音詩詞MV産生器範例");
            }}
          >
            載入範例
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              replaceModel(createBlankModel("新系統"), "A-0");
              setSelectedId("A0");
              setNotice("已建立空白 A-0 黑箱");
            }}
          >
            空白模型
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileRef.current?.click()}
          >
            匯入 YAML
          </Button>
          <input
            ref={fileRef}
            className="file-input-proxy"
            type="file"
            accept=".yaml,.yml,text/yaml"
            multiple
            onChange={(event) => {
              void onImportFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </div>
        <div className="idef0-toolbar-group">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => downloadText("a-0.yaml", dumpAMinus0Yaml(model), "text/yaml")}
          >
            匯出 a-0.yaml
          </Button>
          {model.diagrams.A0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                downloadText("a0.yaml", dumpDecompositionYaml(model, "A0"), "text/yaml")
              }
            >
              匯出 a0.yaml
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              downloadText(
                `${model.systemName}-${diagram.node}.svg`,
                svg,
                "image/svg+xml"
              )
            }
          >
            匯出 SVG
          </Button>
          <Button type="button" size="sm" onClick={() => void exportPng()}>
            匯出 PNG
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              downloadText(
                PLANNING_DOCUMENT_FILENAME,
                renderPlanningDocument(model),
                "text/markdown;charset=utf-8"
              )
            }
          >
            匯出 系統企劃書.md
          </Button>
        </div>
      </div>

      {notice ? <p className="idef0-notice">{notice}</p> : null}
      {error ? <p className="error">{error}</p> : null}

      <div className="idef0-workspace">
        <section className="idef0-canvas-wrap" aria-label="IDEF0 圖面">
          <div className="idef0-canvas-head">
            <strong>{diagramTitle(model, diagram.node)}</strong>
            <span>點選方塊編輯；分解後可從分解樹進入下一層</span>
          </div>
          <div
            className="idef0-canvas"
            onClick={(event) => {
              const target = (event.target as HTMLElement).closest("[data-activity]");
              const id = target?.getAttribute("data-activity");
              if (id) setSelectedId(id);
            }}
            onDoubleClick={(event) => {
              const target = (event.target as HTMLElement).closest("[data-activity]");
              const id = target?.getAttribute("data-activity");
              if (!id) return;
              const child = childDiagramNode(id);
              if (model.diagrams[child]) {
                setNode(child);
                setSelectedId(model.diagrams[child].activities[0]?.id ?? null);
              }
            }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </section>

        <aside className="idef0-tree" aria-label="IDEF0 節點樹">
          <h2>分解樹</h2>
          <ul>
            {listDiagramNodes(model).map((item) => (
              <li key={item}>
                <button
                  type="button"
                  className={item === diagram.node ? "active" : ""}
                  onClick={() => {
                    setNode(item);
                    setSelectedId(model.diagrams[item]?.activities[0]?.id ?? null);
                  }}
                >
                  {diagramTitle(model, item)}
                </button>
                <ul>
                  {model.diagrams[item]?.activities.map((activity) => (
                    <li key={activity.id}>
                      <button
                        type="button"
                        className={
                          item === diagram.node && activity.id === selected?.id
                            ? "active"
                            : ""
                        }
                        onClick={() => {
                          setNode(item);
                          setSelectedId(activity.id);
                        }}
                      >
                        {activity.id} {activity.name || "未命名"}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {selected ? (
            <div className="idef0-tree-actions">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  const child = childDiagramNode(selected.id);
                  if (!model.diagrams[child]) {
                    const next = decomposeActivity(model, selected.id, 3);
                    replaceModel(next, child);
                    setSelectedId(next.diagrams[child]?.activities[0]?.id ?? null);
                    setNotice(`已將 ${selected.id} 分解為下一層圖 ${child}`);
                    return;
                  }
                  setNode(child);
                  setSelectedId(model.diagrams[child].activities[0]?.id ?? null);
                }}
              >
                {model.diagrams[childDiagramNode(selected.id)]
                  ? `開啟 ${childDiagramNode(selected.id)}`
                  : `分解 ${selected.id}`}
              </Button>
              {diagram.node !== "A-0" ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setModel((current) => addProcess(current, diagram.node))}
                  >
                    新增子功能
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={diagram.activities.length <= 2}
                    onClick={() => {
                      setModel((current) =>
                        removeProcess(current, diagram.node, selected.id)
                      );
                      setSelectedId(null);
                    }}
                  >
                    刪除選取
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </aside>

        <aside className="idef0-inspector" aria-label="活動編輯">
          {selected ? (
            <>
              <h2>
                {selected.id} {diagram.node === "A-0" ? "黑箱" : "活動"}
              </h2>
              <label className="field-label" htmlFor="idef0-name">
                名稱
              </label>
              <input
                id="idef0-name"
                className="idef0-input"
                value={selected.name}
                onChange={(event) =>
                  patchSelected((activity) => ({
                    ...activity,
                    name: event.target.value,
                  }))
                }
              />
              <label className="field-label" htmlFor="idef0-desc">
                說明
              </label>
              <textarea
                id="idef0-desc"
                className="idef0-textarea"
                value={selected.description}
                onChange={(event) =>
                  patchSelected((activity) => ({
                    ...activity,
                    description: event.target.value,
                  }))
                }
              />
              {ICOM_KINDS.map((kind) => (
                <IcomEditor
                  key={kind}
                  kind={kind}
                  items={itemsOf(selected, kind)}
                  onChange={(items) =>
                    patchSelected((activity) => withItems(activity, kind, items))
                  }
                />
              ))}
              {unusedMechanisms.length > 0 ? (
                <div className="idef0-unused">
                  <p>上層尚未下放的機制</p>
                  <div>
                    {unusedMechanisms.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() =>
                          patchSelected((activity) => ({
                            ...activity,
                            mechanisms: [...activity.mechanisms, item],
                          }))
                        }
                      >
                        指派 {itemLabel(item)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p>請選取一個活動方塊。</p>
          )}
        </aside>
      </div>

      <section className="idef0-verify" aria-label="邊界驗證">
        <h2>上下層 ICOM 邊界驗證</h2>
        <ul>
          {issues.map((issue) => (
            <li key={`${issue.code}-${issue.message}`} className={`sev-${issue.severity}`}>
              {issue.message}
            </li>
          ))}
        </ul>
      </section>

      <section className="idef0-export" aria-label="文字圖語法">
        <div className="idef0-export-tabs">
          <button
            type="button"
            className={yamlTab === "a-0" ? "active" : ""}
            onClick={() => setYamlTab("a-0")}
          >
            a-0.yaml
          </button>
          <button
            type="button"
            className={yamlTab === "child" ? "active" : ""}
            onClick={() => setYamlTab("child")}
          >
            分解 YAML
          </button>
          <button
            type="button"
            className={yamlTab === "model" ? "active" : ""}
            onClick={() => setYamlTab("model")}
          >
            完整模型
          </button>
        </div>
        <textarea className="idef0-code" readOnly value={yamlText} />
        <div className="idef0-export-tabs" role="group" aria-label="Mermaid 方向">
          <button
            type="button"
            className={mermaidDirection === "TD" ? "active" : ""}
            onClick={() => setMermaidDirection("TD")}
          >
            Mermaid 向下
          </button>
          <button
            type="button"
            className={mermaidDirection === "LR" ? "active" : ""}
            onClick={() => setMermaidDirection("LR")}
          >
            Mermaid 向右
          </button>
        </div>
        <textarea className="idef0-code" readOnly value={mermaidText} />
        <div className="idef0-toolbar-group">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(renderDiagramDot(model, diagram.node));
              setNotice("已複製 Graphviz DOT");
            }}
          >
            複製 DOT
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(
                "```mermaid\n" + mermaidText + "```\n"
              );
              setNotice(
                mermaidDirection === "TD"
                  ? "已複製向下排列的 Mermaid"
                  : "已複製向右排列的 Mermaid"
              );
            }}
          >
            複製 Mermaid
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(yamlText);
              setNotice("已複製 YAML");
            }}
          >
            複製 YAML
          </Button>
        </div>
      </section>
    </div>
  );
}

function IcomEditor({
  kind,
  items,
  onChange,
}: {
  kind: IcomKind;
  items: IcomItem[];
  onChange: (items: IcomItem[]) => void;
}) {
  return (
    <div className={`idef0-icom idef0-icom-${kind}`}>
      <div className="idef0-icom-head">
        <strong>{ICOM_LABEL[kind]}</strong>
        <button
          type="button"
          onClick={() => onChange([...items, { name: "", type: "" }])}
        >
          新增
        </button>
      </div>
      {items.length === 0 ? <p className="field-note">尚未列出</p> : null}
      {items.map((item, index) => (
        <div className="idef0-icom-row" key={`${kind}-${index}`}>
          <input
            className="idef0-input"
            placeholder="名稱"
            value={item.name}
            onChange={(event) => {
              const next = items.map((entry, itemIndex) =>
                itemIndex === index ? { ...entry, name: event.target.value } : entry
              );
              onChange(next);
            }}
          />
          <input
            className="idef0-input"
            placeholder="型別"
            value={item.type}
            onChange={(event) => {
              const next = items.map((entry, itemIndex) =>
                itemIndex === index ? { ...entry, type: event.target.value } : entry
              );
              onChange(next);
            }}
          />
          <button
            type="button"
            onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}
          >
            刪
          </button>
        </div>
      ))}
    </div>
  );
}
