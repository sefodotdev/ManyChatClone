import type { Activity, Automation } from "./types";
export type LibraryResult = {
  rows: Automation[];
  metrics: Record<
    string,
    { accepted: number; runs: number; uniqueContacts: number }
  >;
  total: number;
  page: number;
  pages: number;
};
export type InstalledTemplate = {
  id: string;
  templateId: string;
  version: number;
  automationId: string;
  created: string;
  name: string | null;
  deletedAt: string | null;
};
export type DeliveryDetail = {
  delivery: Activity;
  attempts: {
    attempt: number;
    started: string;
    finished: string | null;
    outcome: string;
    error: string;
    providerId: string | null;
  }[];
  reviews: {
    actor: string;
    reason: string;
    note: string;
    outcome: string;
    created: string;
  }[];
};
export type OperationsHistory = {
  logs: {
    id: string;
    workspace: string;
    action: string;
    resource: string;
    created: string;
  }[];
  activity: Activity[];
  page: number;
  pages: number;
  total: number;
  queue: { status: string; count: number; oldest: string; nextDue: number }[];
  worker: { lastSeen: string | null; healthy: boolean };
  fetchedAt: string;
};

/** Cursor pages may contain no matches; isDone alone determines exhaustion. */
export type ContactsPage = {
  items: import("./types").Contact[];
  cursor: string;
  isDone: boolean;
};
export type OperationsPage = Omit<
  OperationsHistory,
  "page" | "pages" | "total"
> & { cursor: string; isDone: boolean; queueError?: string };
