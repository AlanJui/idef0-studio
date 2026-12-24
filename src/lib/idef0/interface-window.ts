import type { LayerInterfaceView } from "./layer-export";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function cell(value: string): string {
  return `<td>${escapeHtml(value || "—")}</td>`;
}

export function interfaceListHtml(view: LayerInterfaceView): string {
  const activityRows = view.activities
    .map(
      (activity) => `<tr>
        <td>${escapeHtml(`${activity.id} ${activity.name}`)}</td>
        ${cell(activity.inputs.join("、"))}
        ${cell(activity.controls.join("、"))}
        ${cell(activity.outputs.join("、"))}
        ${cell(activity.mechanisms.join("、"))}
      </tr>`,
    )
    .join("");
  const flowRows = view.flows
    .map(
      (row) => `<tr>
        ${cell(row.source)}
        ${cell(row.name)}
        ${cell(row.type)}
        ${cell(row.target)}
        ${cell(row.kind)}
      </tr>`,
    )
    .join("");
  const mechanisms = view.mechanisms.length
    ? `<ul>${view.mechanisms.map((name) => `<li>${escapeHtml(name)}</li>`).join("")}</ul>`
    : "<p>本層沒有機制。</p>";
  const issues = view.issues.length
    ? `<h3>檢核</h3><ul>${view.issues.map((issue) => `<li>${escapeHtml(issue)}</li>`).join("")}</ul>`
    : "";
  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8"/>
  <title>本層介面清單</title>
  <style>
    body { margin: 0; padding: 18px 20px 22px; color: #203950; font: 14px/1.55 "Microsoft JhengHei", "Noto Sans TC", sans-serif; }
    h2 { margin: 0 0 12px; font-size: 18px; }
    h3 { margin: 14px 0 6px; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; }
    th, td { border: 1px solid #c5d2dc; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f4f7fa; }
    button { float: right; }
  </style>
</head>
<body>
  <button type="button" onclick="window.close()">關閉</button>
  <h2>本層介面清單</h2>
  <p>${escapeHtml(view.title)}</p>
  <h3>作業與 ICOM</h3>
  <table>
    <thead><tr><th>作業</th><th>I 輸入</th><th>C 控制</th><th>O 輸出</th><th>M 機制</th></tr></thead>
    <tbody>${activityRows}</tbody>
  </table>
  <h3>介面流向</h3>
  <table>
    <thead><tr><th>來源</th><th>介面</th><th>型態</th><th>接收端</th><th>類別</th></tr></thead>
    <tbody>${flowRows}</tbody>
  </table>
  <h3>機制</h3>
  ${mechanisms}
  ${issues}
</body>
</html>`;
}
