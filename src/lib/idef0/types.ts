export type IcomKind = "input" | "control" | "output" | "mechanism";

export type IcomItem = {
  name: string;
  /** Type-list ID. Empty when the flow has no type. */
  type: string;
  /** Parent ICOM code such as M3. Child diagrams store this instead of name+type. */
  code?: string;
  /** When true, this flow stays on the current layer and is not promoted upward. */
  local?: boolean;
  /** Parent ICOM code this flow branches from, such as M1. The item keeps its own name. */
  branch?: string;
};

export type FlowType = {
  id: string;
  name: string;
};

export type Activity = {
  id: string;
  number: number;
  name: string;
  description: string;
  note: string;
  inputs: IcomItem[];
  controls: IcomItem[];
  outputs: IcomItem[];
  mechanisms: IcomItem[];
};

export type ProposalMeta = {
  owner?: string;
  version?: string;
  audience?: string;
  benefit?: string;
  scope?: string;
  schedule?: string;
  resources?: string;
  acceptance?: string;
};

export type Diagram = {
  node: string;
  title: string;
  activities: Activity[];
};

export type Idef0Model = {
  systemName: string;
  description: string;
  note?: string;
  proposal?: ProposalMeta;
  types?: FlowType[];
  diagrams: Record<string, Diagram>;
};

export type VerifySeverity = "ok" | "warning" | "error";

export type VerifyIssue = {
  severity: VerifySeverity;
  code: string;
  message: string;
};

export const ICOM_ORDER: IcomKind[] = ["input", "output", "control", "mechanism"];

export const ICOM_LABEL: Record<IcomKind, string> = {
  input: "輸入 Input",
  output: "輸出 Output",
  control: "控制 Control",
  mechanism: "機制 Mechanism",
};

/** 與編輯欄欄名相同的用色，圖上 ICOM 線條也用這組顏色。 */
export const ICOM_COLOR: Record<IcomKind, string> = {
  input: "#9ec9d6",
  output: "#9ec9d6",
  control: "#e0b86c",
  mechanism: "#7dcea0",
};

export const ICOM_SHORT: Record<IcomKind, string> = {
  input: "I",
  control: "C",
  output: "O",
  mechanism: "M",
};
