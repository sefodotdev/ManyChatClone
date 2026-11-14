import type { Platform } from "./types";

export type AccountChannel = {
  id: string;
  assetId?: string;
  platform: Platform;
  accountId: string;
  name: string;
  username: string;
  pictureUrl?: string;
  workspace?: { id: string; name: string; slug: string };
  connected: boolean;
  reconnect?: import("./meta-connection").ReconnectNotice;
};
export type AccountCatalog = {
  items: AccountChannel[];
  workspaces: { id: string; name: string; slug: string }[];
  active: { id: string; name: string; slug: string } | null;
};
