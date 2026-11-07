export type Platform = "instagram" | "facebook";
export type Automation = {
  id: string;
  name: string;
  platform: Platform;
  channelId: string;
  postId: string;
  trigger: "any" | "keywords";
  keywords: string[];
  publicReply: string;
  dm: string;
  link: string;
  status: "draft" | "active" | "paused";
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
};
export type Candidate = {
  id: string;
  name: string;
  instagram?: { id: string; username?: string };
  token: string;
};
export type Setup = {
  workspaceName?: string;
  workspaceSlug?: string;
  signupEnabled?: boolean;
  configured: boolean;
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
