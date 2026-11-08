"use client";
import type { Platform, Setup } from "@/lib/types";
import Modal from "./modal";
import { Icon } from "./icons";
export function ConnectionDetails({
  platform,
  setup,
}: {
  platform: Platform;
  setup: Setup;
}) {
  return (
    <>
      <div className="connect-platform-hero">
        <Icon name={platform} size={48} />
        <Icon name="link" size={24} />
        <Icon name="automation" size={38} />
      </div>
      <ol className="connection-instructions">
        <li>
          <strong>Authorize through Meta</strong>
          <p>
            Continue to Facebook Login for Business. This app never receives
            your Facebook password.
          </p>
        </li>
        <li>
          <strong>Grant access to the intended Page</strong>
          <p>
            {platform === "instagram"
              ? "Choose a professional Instagram account linked to a Page you manage."
              : "Choose a Page you manage with messaging and comment permissions."}
          </p>
        </li>
        <li>
          <strong>Select your account here</strong>
          <p>
            Return to this workspace to confirm the account. Cancelling
            authorization leaves current connections unchanged.
          </p>
        </li>
      </ol>
      <div className="info-note">
        <Icon name="info" />
        <p>
          Workspace signup does not grant Meta permission. Standard Access may
          restrict independent accounts until the operator completes the
          required approval path.
        </p>
      </div>
      {setup.configured ? (
        <a
          className="button primary full"
          href={`/api/meta/connect?platform=${platform}`}
        >
          <Icon name="facebook" size={20} />
          Continue with Meta
          <Icon name="external" size={17} />
        </a>
      ) : (
        <div className="error-inline" role="status">
          Connections are not configured by the service operator. You can save
          and preview drafts while setup is unavailable.
        </div>
      )}
      <p className="field-hint">
        Only the Facebook Login for Business connection method is implemented.
      </p>
    </>
  );
}
export function ConnectionDialog({
  platform,
  setup,
  onClose,
}: {
  platform: Platform;
  setup: Setup;
  onClose: () => void;
}) {
  return (
    <Modal
      title={`Connect ${platform === "instagram" ? "Instagram" : "Facebook Messenger"}`}
      subtitle="Secure account authorization and selection"
      onClose={onClose}
    >
      <ConnectionDetails platform={platform} setup={setup} />
    </Modal>
  );
}
export function SetupDialog({
  setup,
  onClose,
}: {
  setup: Setup;
  onClose: () => void;
}) {
  return (
    <Modal title="Operator configuration" onClose={onClose}>
      <p className="modal-description">
        Owner setup instructions are maintained in README.md and
        docs/meta-development-setup.md. Testers only authorize their eligible
        accounts.
      </p>
      <p>
        {setup.configured
          ? "Required server configuration is present. Provider approval and real delivery remain separate."
          : "The operator must complete server configuration before account authorization."}
      </p>
    </Modal>
  );
}
