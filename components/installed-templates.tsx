"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { installedTemplates } from "@/lib/template-install";
import { formatDate } from "@/lib/format";
import { api } from "./shared";
export default function InstalledTemplates({ timezone }: { timezone: string }) {
  const [items, setItems] = useState<ReturnType<
      typeof installedTemplates
    > | null>(null),
    [error, setError] = useState(""),
    [generation, setGeneration] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    api<ReturnType<typeof installedTemplates>>("/api/templates")
      .then((r) => {
        if (active) setItems(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [generation]);
  return (
    <section className="module-content">
      <div className="page-heading">
        <div>
          <h1>Installed templates</h1>
          <p>
            Versioned installations and their generated drafts. Installing never
            publishes content.
          </p>
        </div>
        <Link className="button primary" href="/automation?templates=1">
          Browse templates
        </Link>
      </div>
      {error && (
        <p className="error-inline" role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => setGeneration((g) => g + 1)}
          >
            Retry
          </button>
        </p>
      )}
      {!items ? (
        <p role="status">Loading installations…</p>
      ) : items.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Template</th>
                <th>Version</th>
                <th>Created ({timezone})</th>
                <th>Generated automation</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={String(item.id)}>
                  <td>{String(item.templateId)}</td>
                  <td>{Number(item.version)}</td>
                  <td>{formatDate(String(item.created), timezone)}</td>
                  <td>
                    {item.name && !item.deletedAt ? (
                      <Link
                        className="text-button"
                        href={`/automation/${item.automationId}`}
                      >
                        {String(item.name)}
                      </Link>
                    ) : item.deletedAt ? (
                      <Link className="text-button" href="/automation?trash=1">
                        In Trash
                      </Link>
                    ) : (
                      "Automation permanently removed"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <h2>No templates installed</h2>
          <p>
            Existing recipe drafts are ordinary automations. New catalog
            installations record their version here.
          </p>
          <Link className="button secondary" href="/automation?templates=1">
            Choose a template
          </Link>
        </div>
      )}
    </section>
  );
}
