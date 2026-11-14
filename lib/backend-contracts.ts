import type {
  Automation,
  Channel,
  Contact,
  FlowMetrics,
  Folder,
  Media,
  Stats,
  WorkspaceSettings,
} from "./types";
import type { AccountCatalog } from "./account-types";
import type { IdentityWorkspace } from "./identity";
import type { WorkspaceReadiness } from "./readiness";
import type {
  ContactsPage,
  DeliveryDetail,
  InstalledTemplate,
  LibraryResult,
  OperationsHistory,
  OperationsPage,
} from "./backend-types";

export type Workspace = { id: string; name: string; slug: string };
export type AutomationDetail = {
  automation: Automation;
  metrics: FlowMetrics;
  revisions: { id: string; data: Automation; created: string }[];
};
export type ContactDetail = {
  contact: Contact;
  runs: {
    id: string;
    automationId: string;
    revisionId: string;
    created: string;
    outcome?: string;
    reason?: string;
    triggerType?: string;
  }[];
};
export type ContactExport = { items: Contact[]; timezone: string };
export type ContactList = { items: Contact[]; total: number; page: number };
export type ShellData = { settings: WorkspaceSettings; channels: Channel[] };
export type QueryResults = {
  activeWorkspace: Workspace | null;
  identity: { items: IdentityWorkspace[]; active: Workspace | null };
  account: AccountCatalog;
  shell: ShellData;
  settings: WorkspaceSettings;
  sequences: import("./triggers").Sequence[];
  channels: Channel[];
  activity: import("./types").Activity[];
  stats: Stats;
  readiness: WorkspaceReadiness;
  contactCount: number;
  dashboard: ShellData & {
    contactCount: number;
    readiness: WorkspaceReadiness;
    stats: Stats;
    automations: Automation[];
    activity: import("./types").Activity[];
  };
  folders: Folder[];
  tags: { id: string; name: string; usage: number }[];
  automations:
    | Automation[]
    | AutomationDetail
    | { automation: Automation }
    | LibraryResult;
  contacts: ContactList | ContactDetail | ContactExport | ContactsPage;
  operations: OperationsHistory | DeliveryDetail | OperationsPage;
  templates: InstalledTemplate[];
};
export type QueryName = keyof QueryResults;
export const queryNames = [
  "activeWorkspace",
  "identity",
  "shell",
  "settings",
  "sequences",
  "channels",
  "activity",
  "stats",
  "readiness",
  "contactCount",
  "dashboard",
  "folders",
  "tags",
  "automations",
  "contacts",
  "operations",
  "templates",
] as const satisfies readonly QueryName[];
export const mutationNames = [
  "sequences",
  "workspaces",
  "automations",
  "folders",
  "tags",
  "contacts",
  "settings",
  "channels",
  "templates",
  "operations",
  "contacts.export",
] as const;
export type MutationName = (typeof mutationNames)[number];
export type WorkspaceActionResult = Partial<Workspace> & {
  error?: string;
  status?: number;
};
export type MutationResults = {
  sequences: import("./triggers").Sequence | { ok: boolean };
  workspaces: WorkspaceActionResult;
  automations: Automation | { ok: boolean };
  folders: Folder | { ok: boolean };
  tags: { id: string; name: string } | { ok: boolean };
  contacts: { ok: boolean };
  settings: WorkspaceSettings;
  channels: Channel | { ok: boolean };
  templates: { automation: Automation; installationId: string };
  operations: { ok: boolean } | { cancelled: number };
  "contacts.export": { ok: boolean };
};
export type ActionResults = {
  "channels.media": { data: Media[]; after: string | null };
  "channels.check": Channel;
  "account.connect": { workspace: Workspace; channel: Channel };
  "account.oauth.start": { state: string; error?: string; status?: number };
  "oauth.start": { state: string; error?: string; status?: number };
  "account.oauth.exchange": {
    count: number;
    warnings: string[];
    platform: import("./types").Platform;
    reconnectId?: string;
    reconnected?: boolean;
    connected?: boolean;
    chooseAccount?: boolean;
  };
  "oauth.exchange": { key: string };
  "oauth.pages": {
    platform: import("./types").Platform;
    warnings: string[];
    pages: {
      id: string;
      name: string;
      instagram?: { id: string; username?: string };
    }[];
  };
  "oauth.select": Channel;
  "workspaces.claim": WorkspaceActionResult;
  "session.login": { token: string; workspace: string };
  "session.logout": { ok: boolean };
  webhook: { received: boolean };
};
export type ActionName = keyof ActionResults;

export function isQueryName(
  value: string,
): value is (typeof queryNames)[number] {
  return (queryNames as readonly string[]).includes(value);
}
export function isMutationName(value: string): value is MutationName {
  return (mutationNames as readonly string[]).includes(value);
}
