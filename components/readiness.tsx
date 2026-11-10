import Link from "next/link";
import type { WorkspaceReadiness } from "@/lib/readiness";
import { formatDate, plural } from "@/lib/format";
import { Icon } from "./icons";
export function DeliveryEvidence({
  evidence,
  timezone,
}: {
  evidence: WorkspaceReadiness["evidence"];
  timezone: string;
}) {
  return (
    <>
      <strong>
        {evidence.accepted
          ? `${plural(evidence.accepted, "accepted request")} recorded`
          : "No accepted requests recorded"}
      </strong>
      <p>
        {evidence.lastAcceptedAt
          ? `Latest accepted or confirmed send: ${formatDate(evidence.lastAcceptedAt, timezone)} (${timezone}). `
          : evidence.lastAcceptedJobCreatedAt
            ? `Latest accepted job was created ${formatDate(evidence.lastAcceptedJobCreatedAt, timezone)} (${timezone}); its acceptance time was not recorded. `
            : "Publish a tested rule to process eligible comments. "}
        Delivery and read receipts are unavailable.
      </p>
    </>
  );
}
export function ReadinessSummary({
  readiness,
  timezone,
}: {
  readiness?: WorkspaceReadiness;
  timezone: string;
}) {
  return (
    <div className="readiness-note">
      <Icon name="shield" />
      <div>
        {readiness ? (
          <>
            <p>
              <strong>
                {readiness.delivery.enabled
                  ? readiness.delivery.developmentTesting
                    ? "Live testing enabled"
                    : "Live delivery enabled"
                  : "Live delivery disabled"}
              </strong>
              {readiness.delivery.enabled
                ? " · Published automations can send real replies."
                : " · No messages will be sent until delivery is enabled."}
            </p>
            <DeliveryEvidence
              evidence={readiness.evidence}
              timezone={timezone}
            />
            <p>
              {readiness.worker.healthy
                ? "Delivery worker: recent heartbeat."
                : "Delivery worker: no recent heartbeat; pending sends may wait."}{" "}
              {plural(readiness.evidence.pending, "pending job")} ·{" "}
              {plural(readiness.evidence.review, "uncertain outcome")} requiring
              review.
            </p>
            <small>
              Evidence refreshed {formatDate(readiness.fetchedAt, timezone)} (
              {timezone}). Previews excluded.
            </small>
          </>
        ) : (
          <p>
            Delivery evidence is unavailable. Check Delivery activity for
            current outcomes.
          </p>
        )}
        <Link href="/activity" className="text-button">
          Inspect delivery activity
          <Icon name="arrow" size={15} />
        </Link>
      </div>
    </div>
  );
}
