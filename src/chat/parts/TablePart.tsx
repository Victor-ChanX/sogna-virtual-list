import { useEffect, useRef, useState } from "react";

import { useChatContent, useKeepInPlace, usePartState } from "../state";
import type { PartRendererProps, TablePart } from "../types";

const DEFAULT_PREVIEW_ROWS = 8;

export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";

  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** Tab-separated text, which spreadsheets paste as cells. */
export function tableToText({ columns, rows }: TablePart): string {
  const line = (cells: string[]) =>
    cells.map((cell) => cell.replace(/\s+/g, " ").trim()).join("\t");

  return [
    line(columns.map((column) => column.label)),
    ...rows.map((row) => line(columns.map((column) => cellText(row[column.key])))),
  ].join("\n");
}

export function TablePartView({ part }: PartRendererProps<TablePart>) {
  const { labels } = useChatContent();
  const keepInPlace = useKeepInPlace();
  const [expanded, setExpanded] = usePartState("expanded", false);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const preview = Math.max(1, Math.floor(part.previewRows ?? DEFAULT_PREVIEW_ROWS));
  const collapsible = part.rows.length > preview;
  const rows = collapsible && !expanded ? part.rows.slice(0, preview) : part.rows;

  const onCopy = async () => {
    let result: "copied" | "failed" = "copied";
    try {
      await navigator.clipboard.writeText(tableToText(part));
    } catch {
      // Missing outside secure contexts, or denied by the reader.
      result = "failed";
    }

    setCopy(result);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopy("idle"), 2000);
  };

  return (
    <div className="svl-box svl-table">
      {/* Focusable, so that a wide table can be scrolled with the keyboard. */}
      <div
        className="svl-table-scroll"
        role="region"
        aria-label={part.caption || labels.table}
        tabIndex={0}
      >
        <table>
          {part.caption ? <caption>{part.caption}</caption> : null}
          <thead>
            <tr>
              {part.columns.map((column) => (
                <th key={column.key} scope="col" style={{ textAlign: column.align ?? "start" }}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {part.columns.map((column) => (
                  <td key={column.key} style={{ textAlign: column.align ?? "start" }}>
                    {cellText(row[column.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="svl-table-actions">
        {collapsible ? (
          <button
            type="button"
            className="svl-link"
            aria-expanded={expanded}
            onClick={(event) =>
              keepInPlace(event.currentTarget, () => setExpanded((open) => !open))
            }
          >
            {expanded ? labels.showFewerRows : labels.showAllRows(part.rows.length)}
          </button>
        ) : null}
        <button type="button" className="svl-link" onClick={() => void onCopy()}>
          <span aria-live="polite">
            {copy === "copied"
              ? labels.copied
              : copy === "failed"
                ? labels.copyFailed
                : labels.copyTable}
          </span>
        </button>
      </div>
    </div>
  );
}
