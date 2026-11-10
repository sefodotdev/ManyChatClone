import { internalMutation } from "./_generated/server";
import { Store } from "./store";
export const expire = internalMutation({
  args: {},
  handler: async (ctx) => {
    const s = new Store(ctx);
    for (const table of [
      "pending",
      "message_sessions",
      "account_pending",
      "sessions",
      "limits",
    ] as const) {
      const field = table === "limits" ? "reset" : "expires";
      const rows = await ctx.db
        .query(table)
        .withIndex("by_expiry", (q) => q.lt(field, Date.now()))
        .take(100);
      for (const row of rows) await s.remove(row);
    }
  },
});
