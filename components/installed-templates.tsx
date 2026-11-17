"use client";
import { formatDate } from "@/lib/format";
import { operation } from "@/lib/operation-client";
import Link from "next/link";
import { useCachedQuery } from "./data-cache";
import PageHeading from "./page-heading";
export default function InstalledTemplates({ timezone }: { timezone: string }) {
  const {
    data: items,
    error,
    refresh,
  } = useCachedQuery(operation("installedTemplates", {}));
  return (
    <section className="module-content">
      <PageHeading>
        <div>
          <h1>Installed templates</h1>
          <p>Manage the automations created from your templates.</p>
        </div>
        <Link className="button primary" href="/automation?templates=1">
          Browse templates
        </Link>
      </PageHeading>
      {error && (
        <p className="error-inline" role="alert">
          {error.message}{" "}
          <button className="text-button" onClick={() => void refresh()}>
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
                <th>Automation</th>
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
          <p>Choose a template to create your first automation.</p>
          <Link className="button secondary" href="/automation?templates=1">
            Choose a template
          </Link>
        </div>
      )}
    </section>
  );
}
