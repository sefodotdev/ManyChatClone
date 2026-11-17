import { api } from "../convex/_generated/api";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
export const operations = {
  listAutomations: {
    kind: "query",
    ref: api.workspace.listAutomations,
    scoped: true,
    credential: true,
  },
  automationRecord: {
    kind: "query",
    ref: api.workspace.automationRecord,
    scoped: true,
    credential: true,
  },
  automationDetail: {
    kind: "query",
    ref: api.workspace.automationDetail,
    scoped: true,
    credential: true,
  },
  automationLibrary: {
    kind: "query",
    ref: api.workspace.automationLibrary,
    scoped: true,
    credential: true,
  },
  shell: {
    kind: "query",
    ref: api.workspace.shell,
    scoped: true,
    credential: true,
  },
  settings: {
    kind: "query",
    ref: api.workspace.settings,
    scoped: true,
    credential: true,
  },
  channels: {
    kind: "query",
    ref: api.workspace.channels,
    scoped: true,
    credential: true,
  },
  stats: {
    kind: "query",
    ref: api.workspace.stats,
    scoped: true,
    credential: true,
  },
  readiness: {
    kind: "query",
    ref: api.workspace.readiness,
    scoped: true,
    credential: true,
  },
  dashboard: {
    kind: "query",
    ref: api.workspace.dashboard,
    scoped: true,
    credential: true,
  },
  activity: {
    kind: "query",
    ref: api.workspace.activity,
    scoped: true,
    credential: true,
  },
  contactCount: {
    kind: "query",
    ref: api.workspace.contactCount,
    scoped: true,
    credential: true,
  },
  tags: {
    kind: "query",
    ref: api.workspace.tags,
    scoped: true,
    credential: true,
  },
  folders: {
    kind: "query",
    ref: api.workspace.folders,
    scoped: true,
    credential: true,
  },
  sequences: {
    kind: "query",
    ref: api.workspace.sequences,
    scoped: true,
    credential: true,
  },
  installedTemplates: {
    kind: "query",
    ref: api.workspace.installedTemplates,
    scoped: true,
    credential: true,
  },
  contacts: {
    kind: "query",
    ref: api.workspace.contacts,
    scoped: true,
    credential: true,
  },
  contactDetail: {
    kind: "query",
    ref: api.workspace.contactDetail,
    scoped: true,
    credential: true,
  },
  operations: {
    kind: "query",
    ref: api.workspace.operations,
    scoped: true,
    credential: true,
  },
  deliveryDetail: {
    kind: "query",
    ref: api.workspace.deliveryDetail,
    scoped: true,
    credential: true,
  },
  saveDraft: {
    kind: "mutation",
    ref: api.workspace.saveDraft,
    scoped: true,
    credential: true,
  },
  publishDraft: {
    kind: "mutation",
    ref: api.workspace.publishDraft,
    scoped: true,
    credential: true,
  },
  restoreRevision: {
    kind: "mutation",
    ref: api.workspace.restoreRevision,
    scoped: true,
    credential: true,
  },
  setAutomationState: {
    kind: "mutation",
    ref: api.workspace.setAutomationState,
    scoped: true,
    credential: true,
  },
  setTrigger: {
    kind: "mutation",
    ref: api.workspace.setTrigger,
    scoped: true,
    credential: true,
  },
  renameAutomation: {
    kind: "mutation",
    ref: api.workspace.renameAutomation,
    scoped: true,
    credential: true,
  },
  moveAutomation: {
    kind: "mutation",
    ref: api.workspace.moveAutomation,
    scoped: true,
    credential: true,
  },
  duplicateAutomation: {
    kind: "mutation",
    ref: api.workspace.duplicateAutomation,
    scoped: true,
    credential: true,
  },
  deleteAutomation: {
    kind: "mutation",
    ref: api.workspace.deleteAutomation,
    scoped: true,
    credential: true,
  },
  saveSettings: {
    kind: "mutation",
    ref: api.workspace.saveSettings,
    scoped: true,
    credential: true,
  },
  setChannelEnabled: {
    kind: "mutation",
    ref: api.workspace.setChannelEnabled,
    scoped: true,
    credential: true,
  },
  disconnectChannel: {
    kind: "mutation",
    ref: api.workspace.disconnectChannel,
    scoped: true,
    credential: true,
  },
  saveFolder: {
    kind: "mutation",
    ref: api.workspace.saveFolder,
    scoped: true,
    credential: true,
  },
  deleteFolder: {
    kind: "mutation",
    ref: api.workspace.deleteFolder,
    scoped: true,
    credential: true,
  },
  createTag: {
    kind: "mutation",
    ref: api.workspace.createTag,
    scoped: true,
    credential: true,
  },
  deleteTag: {
    kind: "mutation",
    ref: api.workspace.deleteTag,
    scoped: true,
    credential: true,
  },
  setContactTag: {
    kind: "mutation",
    ref: api.workspace.setContactTag,
    scoped: true,
    credential: true,
  },
  setContactField: {
    kind: "mutation",
    ref: api.workspace.setContactField,
    scoped: true,
    credential: true,
  },
  setContactSequence: {
    kind: "mutation",
    ref: api.workspace.setContactSequence,
    scoped: true,
    credential: true,
  },
  saveSequence: {
    kind: "mutation",
    ref: api.workspace.saveSequence,
    scoped: true,
    credential: true,
  },
  deleteSequence: {
    kind: "mutation",
    ref: api.workspace.deleteSequence,
    scoped: true,
    credential: true,
  },
  installTemplate: {
    kind: "mutation",
    ref: api.workspace.installTemplate,
    scoped: true,
    credential: true,
  },
  cancelDelivery: {
    kind: "mutation",
    ref: api.workspace.cancelDelivery,
    scoped: true,
    credential: true,
  },
  recordExport: {
    kind: "mutation",
    ref: api.workspace.recordExport,
    scoped: true,
    credential: true,
  },
  resolveDelivery: {
    kind: "mutation",
    ref: api.workspace.resolveDelivery,
    scoped: true,
    credential: true,
  },
  media: {
    kind: "action",
    ref: api.actions.media,
    scoped: true,
    credential: true,
  },
  checkChannel: {
    kind: "action",
    ref: api.actions.checkChannel,
    scoped: true,
    credential: true,
  },
  connectAccount: {
    kind: "action",
    ref: api.actions.connectAccount,
    scoped: false,
    credential: false,
  },
  startAccountOAuth: {
    kind: "action",
    ref: api.actions.startAccountOAuth,
    scoped: false,
    credential: false,
  },
  exchangeAccountOAuth: {
    kind: "action",
    ref: api.actions.exchangeAccountOAuth,
    scoped: false,
    credential: false,
  },
  startOAuth: {
    kind: "action",
    ref: api.actions.startOAuth,
    scoped: true,
    credential: true,
  },
  exchangeOAuth: {
    kind: "action",
    ref: api.actions.exchangeOAuth,
    scoped: true,
    credential: true,
  },
  oauthPages: {
    kind: "action",
    ref: api.actions.oauthPages,
    scoped: true,
    credential: true,
  },
  selectOAuthPage: {
    kind: "action",
    ref: api.actions.selectOAuthPage,
    scoped: true,
    credential: true,
  },
  claimWorkspace: {
    kind: "action",
    ref: api.actions.claimWorkspace,
    scoped: false,
    credential: false,
  },
  login: {
    kind: "action",
    ref: api.actions.login,
    scoped: false,
    credential: true,
  },
  logout: {
    kind: "action",
    ref: api.actions.logout,
    scoped: false,
    credential: true,
  },
  webhook: {
    kind: "action",
    ref: api.actions.webhook,
    scoped: false,
    credential: false,
  },
  currentWorkspace: {
    kind: "query",
    ref: api.navigation.current,
    scoped: false,
    credential: true,
  },
  identity: {
    kind: "query",
    ref: api.navigation.identity,
    scoped: false,
    credential: false,
  },
  account: {
    kind: "query",
    ref: api.account.catalog,
    scoped: false,
    credential: false,
  },
  switchWorkspace: {
    kind: "mutation",
    ref: api.navigation.switchWorkspace,
    scoped: false,
    credential: false,
  },
  createWorkspace: {
    kind: "mutation",
    ref: api.navigation.createWorkspace,
    scoped: false,
    credential: false,
  },
} as const;
export type Operation = keyof typeof operations;
export type Input<N extends Operation> = Omit<
  FunctionArgs<(typeof operations)[N]["ref"]>,
  "workspace" | "credential"
> &
  (N extends "login" ? { workspace: string } : {});
export type Output<N extends Operation> = FunctionReturnType<
  (typeof operations)[N]["ref"]
>;
export type QueryOperation = {
  [N in Operation]: (typeof operations)[N]["kind"] extends "query" ? N : never;
}[Operation];
export type OperationRequest<N extends Operation> = {
  operation: N;
  input: Input<N>;
};
export function operation<N extends Operation>(
  name: N,
  input: Input<N>,
): OperationRequest<N> {
  return { operation: name, input };
}
