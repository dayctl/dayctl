import path from "node:path";

const escape = (value) =>
  String(value).replace(
    /[&<>"]/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char],
  );

export function reportHtml(testRun, summary) {
  const rows = summary.stages
    .map(
      (stage) =>
        `<tr><td>${escape(stage.status)}</td><td>${escape(stage.name)}</td><td>${(stage.durationMs / 1000).toFixed(1)}s</td></tr>`,
    )
    .join("");
  const failures = summary.failures
    .map(
      (failure) =>
        `<h2>${escape(failure.title)} (${escape(failure.status)})</h2><pre>${escape(failure.errors.join("\n\n"))}</pre><pre>${escape(failure.reproduce)}</pre><ul>${failure.attachments
          .map(
            (file) =>
              `<li><a href="${escape(path.relative(testRun.dir, file))}">${escape(path.basename(file))}</a></li>`,
          )
          .join("")}</ul>`,
    )
    .join("");
  return `<!doctype html><meta charset="utf-8"><title>dayctl test run</title><style>body{font:14px/1.5 ui-monospace,monospace;margin:2rem;color-scheme:light dark}td{padding:0 1rem 0 0}pre{white-space:pre-wrap}</style><h1>${escape(testRun.profile)}: ${escape(summary.result)}</h1><p>${escape(testRun.sha)}</p><table>${rows}</table>${failures}<p><a href="logs/run.log">Full log</a></p>\n`;
}
