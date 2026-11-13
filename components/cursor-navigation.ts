"use client";
import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Keep cursor positions, never records or workspace identity, in navigation state. */
export function useCursorNavigation() {
  const pathname = usePathname(),
    query = useSearchParams();
  const cursor = query.get("cursor") || "";
  const filters = new URLSearchParams(query.toString());
  filters.delete("cursor");
  filters.delete("page");
  const key = `${pathname}?${filters}`;
  const [trail, setTrail] = useState<{ key: string; cursors: string[] }>({
    key,
    cursors: [""],
  });
  const known = trail.key === key ? trail.cursors : [""];
  const index = known.indexOf(cursor);
  function navigate(value: string) {
    const params = new URLSearchParams(query.toString());
    params.delete("page");
    value ? params.set("cursor", value) : params.delete("cursor");
    window.history.pushState(null, "", `${pathname}?${params}`);
  }
  return {
    cursor,
    canPrevious: !!cursor,
    // A copied deep link can always return safely to the first page.
    previous: () => navigate(index > 0 ? known[index - 1] : ""),
    next: (value: string) => {
      const prefix = index >= 0 ? known.slice(0, index + 1) : ["", cursor];
      setTrail({ key, cursors: [...prefix, value] });
      navigate(value);
    },
  };
}
