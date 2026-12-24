import {
  collectNames,
  contextActivity,
  itemKey,
  parentActivityId,
  parentDiagramNode,
  uniqueItems,
} from "./model";
import { withResolvedIcom } from "./icom-ref";
import type {
  Activity,
  IcomItem,
  Idef0Model,
  VerifyIssue,
} from "./types";

function namesOf(items: IcomItem[]): Set<string> {
  return collectNames(items);
}

/** Local-only flows stay on this diagram and are not part of the parent boundary. */
function parentBoundaryItems(items: IcomItem[]): IcomItem[] {
  return items.filter((item) => !item.local);
}

function missing(from: Set<string>, against: Set<string>): string[] {
  return [...from].filter((name) => !against.has(name)).sort();
}

function typeMap(items: IcomItem[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of items) {
    const key = itemKey(item);
    if (key) map.set(key, item.type.trim());
  }
  return map;
}

export function deriveBoundary(children: Activity[]): {
  inputs: IcomItem[];
  controls: IcomItem[];
  outputs: IcomItem[];
  mechanisms: IcomItem[];
  produced: Set<string>;
  consumed: Set<string>;
} {
  const producedItems = children.flatMap((child) => child.outputs);
  const produced = namesOf(producedItems);
  const consumed = namesOf(
    children.flatMap((child) => [...child.inputs, ...child.controls])
  );
  const inputs = uniqueItems(
    children.flatMap((child) => child.inputs).filter((item) => !produced.has(itemKey(item)))
  );
  const outputs = uniqueItems(
    producedItems.filter((item) => !consumed.has(itemKey(item)))
  );
  const controls = uniqueItems(
    children
      .flatMap((child) => child.controls)
      .filter((item) => !produced.has(itemKey(item)))
  );
  const mechanisms = uniqueItems(children.flatMap((child) => child.mechanisms));
  return { inputs, controls, outputs, mechanisms, produced, consumed };
}

function compareKind(
  label: string,
  parentItems: IcomItem[],
  childItems: IcomItem[],
  issues: VerifyIssue[]
) {
  const parentNames = namesOf(parentItems);
  const childNames = namesOf(childItems);
  const missingInParent = missing(childNames, parentNames);
  const unusedInChildren = missing(parentNames, childNames);
  if (missingInParent.length) {
    issues.push({
      severity: "error",
      code: `${label}-missing-parent`,
      message: `${label} 出現在下層、但上層尚未列出：${missingInParent.join("、")}。建議補回上層，完成反向邊界檢核。`,
    });
  }
  if (unusedInChildren.length) {
    issues.push({
      severity: "warning",
      code: `${label}-unused-child`,
      message: `${label} 已定義於上層、但下層尚未使用：${unusedInChildren.join("、")}。`,
    });
  }
  const parentTypes = typeMap(parentItems);
  const childTypes = typeMap(childItems);
  for (const name of parentNames) {
    const childType = childTypes.get(name);
    const parentType = parentTypes.get(name);
    if (childType && parentType && childType !== parentType) {
      issues.push({
        severity: "warning",
        code: `${label}-type-mismatch`,
        message: `${label}「${name}」的型別上下層不一致：上層為 ${parentType}，下層為 ${childType}。`,
      });
    }
  }
}

export function verifyDiagramPair(
  parent: Activity,
  children: Activity[],
  parentNode: string,
  childNode: string
): VerifyIssue[] {
  const issues: VerifyIssue[] = [];
  if (children.length < 2 || children.length > 7) {
    issues.push({
      severity: "warning",
      code: "child-count",
      message: `${childNode} 目前有 ${children.length} 個子功能。IDEF0 分解通常維持 2 到 7 個活動。`,
    });
  }

  const derived = deriveBoundary(children);
  compareKind("Input（輸入）", parent.inputs, parentBoundaryItems(derived.inputs), issues);
  compareKind("Output（輸出）", parent.outputs, parentBoundaryItems(derived.outputs), issues);
  compareKind("Control（控制）", parent.controls, parentBoundaryItems(derived.controls), issues);
  compareKind("Mechanism（機制）", parent.mechanisms, parentBoundaryItems(derived.mechanisms), issues);

  const produced = derived.produced;
  const parentInputs = namesOf(parent.inputs);
  const parentControls = namesOf(parent.controls);
  const parentOutputs = namesOf(parent.outputs);

  for (const child of children) {
    for (const input of child.inputs) {
      const key = itemKey(input);
      if (!key || input.local) continue;
      if (!produced.has(key) && !parentInputs.has(key)) {
        issues.push({
          severity: "error",
          code: "unsourced-input",
          message: `${child.id} 需要輸入「${key}」，但它既不是上層輸入，也不是其他子功能的輸出。`,
        });
      }
    }
    for (const control of child.controls) {
      const key = itemKey(control);
      if (!key || control.local) continue;
      if (!produced.has(key) && !parentControls.has(key) && !parentInputs.has(key)) {
        issues.push({
          severity: "warning",
          code: "unsourced-control",
          message: `${child.id} 的控制「${key}」尚未出現在上層 Control，也不是內部輸出。`,
        });
      }
    }
    for (const output of child.outputs) {
      const key = itemKey(output);
      if (!key || output.local) continue;
      const consumedInternally = children.some(
        (other) =>
          other.id !== child.id &&
          [...other.inputs, ...other.controls].some((item) => itemKey(item) === key)
      );
      if (!consumedInternally && !parentOutputs.has(key)) {
        issues.push({
          severity: "warning",
          code: "dangling-output",
          message: `${child.id} 產出「${key}」，但沒有被其他子功能使用，也還沒列為上層輸出。`,
        });
      }
    }
  }

  if (issues.length === 0) {
    issues.push({
      severity: "ok",
      code: "boundary-ok",
      message: `${parentNode} 與 ${childNode} 的 ICOM 邊界一致。`,
    });
  }
  return issues;
}

export function verifyModel(model: Idef0Model): VerifyIssue[] {
  model = withResolvedIcom(model);
  const issues: VerifyIssue[] = [];
  const context = contextActivity(model);
  if (!context) {
    return [
      {
        severity: "error",
        code: "missing-context",
        message: "模型缺少 A-0 黑箱。",
      },
    ];
  }

  const childNodes = Object.keys(model.diagrams).filter((node) => node !== "A-0");
  if (childNodes.length === 0) {
    issues.push({
      severity: "warning",
      code: "no-decomposition",
      message: "目前只有 A-0 黑箱。完成邊界定義後，可將系統分解為 2 到 7 個子功能。",
    });
    return issues;
  }

  for (const node of childNodes.sort()) {
    const parentNode = parentDiagramNode(node);
    const parentId = parentActivityId(node);
    if (!parentNode || !parentId) continue;
    const parentDiagram = model.diagrams[parentNode];
    const parent = parentDiagram?.activities.find((activity) => activity.id === parentId);
    const children = model.diagrams[node]?.activities ?? [];
    if (!parent) {
      issues.push({
        severity: "error",
        code: "missing-parent-activity",
        message: `${node} 找不到對應的上層活動 ${parentId}。`,
      });
      continue;
    }
    issues.push(...verifyDiagramPair(parent, children, parentNode, node));
  }
  return issues;
}

export function verifyCurrent(
  model: Idef0Model,
  node: string
): VerifyIssue[] {
  model = withResolvedIcom(model);
  if (node === "A-0") {
    const context = contextActivity(model);
    const children = model.diagrams.A0?.activities;
    if (!context) {
      return [
        {
          severity: "error",
          code: "missing-context",
          message: "模型缺少 A-0 黑箱。",
        },
      ];
    }
    if (!children?.length) {
      return [
        {
          severity: "warning",
          code: "no-decomposition",
          message: "A-0 尚未分解。可先確認黑箱的輸入、輸出、控制與機制，再拆成 A0。",
        },
      ];
    }
    return verifyDiagramPair(context, children, "A-0", "A0");
  }

  const parentNode = parentDiagramNode(node);
  const parentId = parentActivityId(node);
  const parent = parentNode
    ? model.diagrams[parentNode]?.activities.find((activity) => activity.id === parentId)
    : undefined;
  const children = model.diagrams[node]?.activities ?? [];
  if (!parent) {
    return [
      {
        severity: "error",
        code: "missing-parent-activity",
        message: `${node} 找不到上層活動。`,
      },
    ];
  }
  return verifyDiagramPair(parent, children, parentNode ?? "A-0", node);
}
