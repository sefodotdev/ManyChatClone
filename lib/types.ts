import type { CommentGraph } from "./comment-graph";
export type Platform = "instagram" | "facebook";
export type Automation = {
  id: string;
  name: string;
  platform: Platform;
  channelId: string;
  postId: string;
  trigger: "any" | "keywords";
  keywords: string[];
  excludedKeywords?: string[];
  firstLevelOnly?: boolean;
  triggerEnabled?: boolean;
  replyVariants?: string[];
  firstNameFallback?: string;
  publicReply: string;
  dm: string;
  link: string;
  status: "draft" | "active" | "paused";
  published?: Automation;
  publishedRevisionId?: string;
  publishedAt?: string;
  graph?: CommentGraph;
  folderId?: string;
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
};
export type Channel = {
  id: string;
  platform: Platform;
  accountId: string;
  pageId: string;
  name: string;
  username: string;
  enabled?: boolean;
  health?: "unknown" | "healthy" | "error";
  healthMessage?: string;
  checkedAt?: string;
  connectedAt: string;
};
export type Activity = {
  id: string;
  automationId: string;
  automationName: string;
  platform: Platform;
  username: string;
  comment: string;
  action: "reply" | "dm";
  status: string;
  error: string;
  text?: string;
  revisionId?: string;
  attempts?: number;
  createdAt: string;
};
export type Media = {
  id: string;
  caption?: string;
  message?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  full_picture?: string;
  permalink_url?: string;
  timestamp?: string;
  created_time?: string;
};
export type Candidate = {
  id: string;
  name: string;
  instagram?: { id: string; username?: string };
  token: string;
};
export type Setup = {
  authProvider?: "clerk" | "legacy";
  workspaceName?: string;
  workspaceSlug?: string;
  signupEnabled?: boolean;
  configured: boolean;
  connectionIssue?: "public-origin" | "server-settings";
  missing: string[];
  appUrl: string;
  authenticated: boolean;
  loginRequired: boolean;
  production: boolean;
};
export type Stats = {
  sentDm: number;
  sentReply: number;
  byAutomation: Record<string, number>;
};
export type DashboardData = {
  stats: Stats;
  automations: Automation[];
  channels: Channel[];
  activity: Activity[];
  setup: Setup;
};

export type Contact = {
  id: string;
  platform: Platform;
  accountId: string;
  authorId: string;
  name: string;
  subscription: "unknown" | "subscribed" | "unsubscribed";
  createdAt: string;
  updatedAt: string;
  tags: { id: string; name: string }[];
};
export type Folder = { id: string; name: string };
export type WorkspaceSettings = {
  name: string;
  timezone: string;
  collapsedNav: boolean;
};
export type FlowMetrics = {
  runs: number;
  uniqueContacts: number;
  repliesAccepted: number;
  dmsAccepted: number;
  failed: number;
  review: number;
};
