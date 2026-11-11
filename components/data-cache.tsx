"use client";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import useSWR, { SWRConfig, useSWRConfig, type State } from "swr";
import { api as request } from "./shared";
import {
  cacheKey,
  cacheLifetime,
  affectedResources,
  matchesResource,
} from "@/lib/client-cache";

function createStore(initial: Record<string, unknown>, workspaceId?: string) {
  const cache = new Map<string, State>(),
    fetchedAt = new Map<string, number>(),
    versions = new Map<string, number>(),
    pending = new Map<string, Promise<unknown>>();
  for (const [url, data] of Object.entries(initial)) {
    const key = cacheKey(url);
    cache.set(key, { data, _k: key } as State);
    fetchedAt.set(key, Date.now());
  }
  return {
    request<T>(url: string, options?: RequestInit) {
      return request<T>(url, {
        ...options,
        headers: {
          ...options?.headers,
          ...(workspaceId ? { "X-Workspace-Id": workspaceId } : {}),
        },
      });
    },
    cache,
    fetchedAt,
    versions,
    pending,
    async fetcher(key: string): Promise<unknown> {
      const value = cache.get(key)?.data;
      if (
        value !== undefined &&
        Date.now() - (fetchedAt.get(key) || 0) < cacheLifetime(key)
      )
        return value;
      const existing = pending.get(key);
      if (existing) return existing;
      const version = versions.get(key) || 0;
      const promise = this.request(key, { cache: "no-store" })
        .then((data) => {
          if ((versions.get(key) || 0) !== version) return this.fetcher(key);
          fetchedAt.set(key, Date.now());
          return data;
        })
        .finally(() => {
          if (pending.get(key) === promise) pending.delete(key);
        });
      pending.set(key, promise);
      return promise;
    },
  };
}
const CacheContext = createContext<ReturnType<typeof createStore> | null>(null);

/** A new instance for each verified identity/workspace; never module-global. */
export function DataCacheProvider({
  initial = {},
  workspaceId,
  children,
}: {
  initial?: Record<string, unknown>;
  workspaceId?: string;
  children: ReactNode;
}) {
  const [store] = useState(() => createStore(initial, workspaceId));
  const config = useMemo(
    () => ({
      provider: () => store.cache,
      fetcher: (key: string) => store.fetcher(key),
      dedupingInterval: 2000,
      focusThrottleInterval: 30_000,
      refreshWhenHidden: false,
      refreshWhenOffline: false,
      shouldRetryOnError: false,
    }),
    [store],
  );
  return (
    <CacheContext.Provider value={store}>
      <SWRConfig value={config}>{children}</SWRConfig>
    </CacheContext.Provider>
  );
}
function useStore() {
  const store = useContext(CacheContext);
  if (!store)
    throw new Error(
      "Data queries must be inside their account/workspace cache.",
    );
  return store;
}
export function useCachedQuery<T>(url: string | null, refreshInterval = 0) {
  const store = useStore();
  const key = url ? cacheKey(url) : null;
  const fresh =
    key !== null &&
    Date.now() - (store.fetchedAt.get(key) || 0) < cacheLifetime(key);
  const query = useSWR<T, Error>(key, {
    // Fresh data renders synchronously on remount; stale data stays visible during refresh.
    revalidateOnMount: !fresh,
    refreshInterval,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
  });
  return {
    ...query,
    refresh: () => {
      if (key) store.fetchedAt.delete(key);
      return query.mutate();
    },
  };
}
export function useApi() {
  const store = useStore();
  const { mutate } = useSWRConfig();
  return useMemo(
    () =>
      async function api<T>(url: string, options?: RequestInit): Promise<T> {
        const key = cacheKey(url),
          method = (options?.method || "GET").toUpperCase();
        if (method === "GET") {
          const value = store.cache.get(key)?.data;
          if (
            options?.cache !== "no-store" &&
            value !== undefined &&
            Date.now() - (store.fetchedAt.get(key) || 0) < cacheLifetime(key)
          )
            return value as T;
          if (options?.cache === "no-store") store.fetchedAt.delete(key);
          const version = store.versions.get(key) || 0;
          const data = await store.fetcher(key);
          // A read started before a write cannot repopulate an invalidated cache.
          if ((store.versions.get(key) || 0) !== version)
            return api<T>(url, options);
          await mutate(key, data, { revalidate: false });
          return data as T;
        }
        const result = await store.request<T>(url, options);
        const resources = affectedResources(url);
        for (const cached of new Set([
          ...store.cache.keys(),
          ...store.pending.keys(),
        ])) {
          if (!matchesResource(cached, resources)) continue;
          store.fetchedAt.delete(cached);
          store.versions.set(cached, (store.versions.get(cached) || 0) + 1);
          store.pending.delete(cached);
        }
        // Keep the current display while mounted queries refresh. Inactive queries
        // revalidate when next opened because their freshness timestamp was removed.
        void mutate(
          (cached) =>
            typeof cached === "string" && matchesResource(cached, resources),
          (current: unknown) => current,
          { revalidate: true },
        );
        return result;
      },
    [store, mutate],
  );
}
