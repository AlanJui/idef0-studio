export type IcomKind = "input" | "control" | "output" | "mechanism";

export type IcomItem = {
  name: string;
  type: string;
};

export type Activity = {
  id: string;
  number: number;
  name: string;
  description: string;
  inputs: IcomItem[];
  controls: IcomItem[];
  outputs: IcomItem[];
  mechanisms: IcomItem[];
};

export type Diagram = {
  node: string;
  title: string;
  activities: Activity[];
};

export type Idef0Model = {
  systemName: string;
  description: string;
  diagrams: Record<string, Diagram>;
};

export type VerifySeverity = "ok" | "warning" | "error";

export type VerifyIssue = {
  severity: VerifySeverity;
  code: string;
  message: string;
};

export const ICOM_LABEL: Record<IcomKind, string> = {
  input: "輸入 Input",
  control: "控制 Control",
  output: "輸出 Output",
  mechanism: "機制 Mechanism",
};

export const ICOM_SHORT: Record<IcomKind, string> = {
  input: "I",
  control: "C",
  output: "O",
  mechanism: "M",
};
