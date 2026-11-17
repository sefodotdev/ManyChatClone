import Link from "next/link";
import type { WorkspaceReadiness } from "@/lib/readiness";
import { plural } from "@/lib/format";
import { Icon } from "./icons";

export function ReadinessSummary({
  readiness,
}: {
  readiness?: WorkspaceReadiness;
}) {
  if (!readiness) return null;

  const deliveryDisabled = !readiness.delivery.enabled;
  const needsReview = readiness.evidence.review;
  if (!deliveryDisabled && !needsReview) return null;

  return (
    <div className="readiness-note" role="status">
      <Icon name="warning" />
      <div>
        {deliveryDisabled && (
          <p>
            <strong>Message sending is paused.</strong> Contact support to
            enable sending for your automations.
          </p>
        )}
        {needsReview > 0 && (
          <p>
            {plural(needsReview, "message")}{" "}
            {needsReview === 1 ? "needs" : "need"} your review.
          </p>
        )}
        {needsReview > 0 && (
          <Link href="/activity?status=review" className="text-button">
            Review messages
            <Icon name="arrow" size={15} />
          </Link>
        )}
      </div>
    </div>
  );
}
