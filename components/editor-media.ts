"use client";
import { mediaRequest } from "@/lib/operation-client";
import type { Media } from "@/lib/types";
import { useEffect, useRef, useState } from "react";
import { useApi, useCachedQuery } from "./data-cache";
export function useEditorMedia(channelId?: string) {
  const api = useApi(),
    mediaGeneration = useRef(0);
  const [morePosts, setMorePosts] = useState<Media[]>([]),
    [moreAfter, setAfter] = useState<string | null | undefined>(),
    [loadingMorePosts, setLoadingPosts] = useState(false),
    [morePostError, setPostError] = useState("");
  const mediaQuery = useCachedQuery(channelId ? mediaRequest(channelId) : null);
  const posts = [
    ...(mediaQuery.data?.data ?? []),
    ...morePosts.filter(
      (post) => !mediaQuery.data?.data.some((item) => item.id === post.id),
    ),
  ];
  const after =
    moreAfter === undefined ? (mediaQuery.data?.after ?? null) : moreAfter;
  const loadingPosts =
    loadingMorePosts || (!mediaQuery.data && mediaQuery.isLoading);
  const postError = morePostError || mediaQuery.error?.message;
  useEffect(() => {
    const generation = ++mediaGeneration.current;
    setMorePosts([]);
    setAfter(undefined);
    setPostError("");
    setLoadingPosts(false);
    return () => {
      mediaGeneration.current = generation + 1;
    };
  }, [channelId]);
  async function loadMore() {
    if (!after || !channelId) return;
    const generation = mediaGeneration.current;
    setLoadingPosts(true);
    setPostError("");
    try {
      const r = await api(mediaRequest(channelId, after));
      if (generation === mediaGeneration.current) {
        setMorePosts((p) => [
          ...p,
          ...r.data.filter((x) => !p.some((y) => y.id === x.id)),
        ]);
        setAfter(r.after);
      }
    } catch (e) {
      if (generation === mediaGeneration.current)
        setPostError((e as Error).message);
    } finally {
      if (generation === mediaGeneration.current) setLoadingPosts(false);
    }
  }

  return { posts, after, loadingPosts, postError, loadMore };
}
