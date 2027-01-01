import { plural } from "./report.js";
import type { Alert } from "./types.js";

let alertCount = 0;
export function showErrorAlert(error: any) {
  const alertElem = document.getElementById("error-alert");
  if (!alertElem) return;
  alertElem.classList.remove("hidden");
  document.getElementById("error-msg")!.innerText = errorText(error);
  console.error(error);
  const alertId = ++alertCount;
  setTimeout(() => {
    if (alertId !== alertCount) return;
    alertElem.classList.add("hidden");
  }, 3000);
}

// Errors thrown in the main process arrive wrapped by Electron's IPC
export function errorText(error: unknown) {
  return String(error instanceof Error ? error.message : error).replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    "",
  );
}

let successAlertCount = 0;
export function showSuccessAlert(text: string = "Success!") {
  const alertElem = document.getElementById("success-alert");
  if (!alertElem) return;
  alertElem.classList.remove("hidden");
  document.getElementById("success-msg")!.innerText = text;

  const alertId = ++successAlertCount;
  setTimeout(() => {
    if (alertId !== successAlertCount) return;
    alertElem.classList.add("hidden");
  }, 3000);
}

export function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** One row of a folder report: icon, "Error in 03: message", then affected files as chips. */
export function getAlertItemHtml(alert: Alert) {
  const isError = alert.type === "error";
  const files = alert.files?.length
    ? `<div class="mt-1.5 flex flex-wrap gap-1">${alert.files
        .map(
          (file) =>
            `<span class="chip font-mono text-[11px]">${escapeHtml(file)}</span>`,
        )
        .join("")}</div>`
    : "";

  return `<li class="flex items-start gap-2.5 text-[13px]">
        <i data-lucide="${isError ? "circle-x" : "triangle-alert"}" class="mt-0.5 h-4 w-4 shrink-0 ${isError ? "text-danger" : "text-warning"}"></i>
        <div class="min-w-0">
            <p class="text-ink-muted"><span class="font-medium text-ink">${capitalize(alert.type)}</span>${alert.key ? ` in <span class="font-mono font-medium text-ink">${escapeHtml(alert.key)}</span>` : ""}: ${escapeHtml(alert.msg)}</p>
            ${files}
        </div>
    </li>`;
}

// The counts as chips; a count of zero is left out
export function getReportSummaryHtml(errors: number, warnings: number) {
  if (errors + warnings === 0)
    return '<span class="status status-ok"><i data-lucide="circle-check"></i>No issues</span>';
  return `<div class="flex flex-wrap items-center gap-2">
        ${errors > 0 ? `<span class="chip chip-danger">${plural(errors, "error")}</span>` : ""}
        ${warnings > 0 ? `<span class="chip chip-warning">${plural(warnings, "warning")}</span>` : ""}
    </div>`;
}
