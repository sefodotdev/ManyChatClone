"use node";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { graph, MetaError, redactProviderError } from "../lib/meta";
import { loadDynamicContent } from "../lib/dynamic-content";
import { contentMessage } from "../lib/message-content";
import { decrypt } from "../lib/security";
import { deliveryRequest } from "../lib/capabilities";
import { generateStepReply } from "../lib/ai-step";

export const deliver = internalAction({
  args: { id: v.string(), attempt: v.number() },
  handler: async (ctx, a) => {
    const prepared = await ctx.runMutation(internal.delivery.prepare, a);
    if (!prepared) return;
    let token = "",
      dispatched = false;
    let reauthorizationRequired = false;
    let outcome: "sent" | "failed" | "review" | "pending" = "failed",
      error = "",
      providerId: string | undefined,
      recipientId: string | undefined;
    try {
      token = decrypt(prepared.token);
      if (prepared.data.aiPrompt) {
        const text = await generateStepReply(
          prepared.data.aiPrompt,
          prepared.data.aiInput,
          { key: process.env.OPENAI_API_KEY, model: process.env.AI_STEP_MODEL },
        );
        const message = { text };
        await ctx.runMutation(internal.delivery.freezeDynamic, {
          id: a.id,
          attempt: a.attempt,
          message,
        });
        prepared.data.message = message;
      }
      if (prepared.data.dynamicUrl) {
        const block = await loadDynamicContent(
          prepared.data.dynamicUrl,
          prepared.data.variables,
        );
        block.id = prepared.data.contentBlockId;
        const message = contentMessage(
          block,
          prepared.data.contentNode,
          prepared.data.sessionId,
          prepared.data.variables,
          prepared.data.fallback,
        );
        await ctx.runMutation(internal.delivery.freezeDynamic, {
          id: a.id,
          attempt: a.attempt,
          message,
        });
        prepared.data.message = message;
      }
      // Optional content I/O may outlive a stop, reconnect, window or lease.
      // Recheck the immutable job and all delivery gates immediately before Meta.
      const confirmed = await ctx.runMutation(internal.delivery.prepare, {
        ...a,
        claim: prepared.claim,
        connectedAt: prepared.connectedAt,
      });
      if (!confirmed) return;
      prepared.data = confirmed.data;
      token = decrypt(confirmed.token);
      const req = deliveryRequest(prepared.data);
      dispatched = true;
      const result = await graph<{
        message_id?: string;
        id?: string;
        recipient_id?: string;
        recipient?: { id?: string; message_id?: string };
      }>(req.path, token, "POST", req.body);
      const id =
        result?.message_id || result?.id || result?.recipient?.message_id;
      if (typeof id !== "string" || !id) {
        outcome = "review";
        error =
          "Meta responded without a message ID. Verify the provider outcome.";
      } else {
        outcome = "sent";
        providerId = id;
        if (typeof result?.recipient_id === "string")
          recipientId = result.recipient_id;
        else if (typeof result?.recipient?.id === "string")
          recipientId = result.recipient.id;
      }
    } catch (e) {
      reauthorizationRequired =
        e instanceof MetaError && e.reauthorizationRequired;
      outcome =
        e instanceof MetaError &&
        !e.uncertain &&
        e.retryable &&
        a.attempt < 5 &&
        !prepared.data.liveComment
          ? "pending"
          : (e instanceof MetaError ? e.uncertain : dispatched)
            ? "review"
            : "failed";
      error = redactProviderError(
        e instanceof Error ? e.message : "Delivery failed.",
        token,
      );
    }
    // Persist outside the send try/catch. A failed commit after provider acceptance
    // must not be interpreted as a safe failure and must never repeat the send.
    await ctx.runMutation(internal.delivery.finish, {
      ...a,
      outcome,
      error,
      ...(providerId ? { providerId } : {}),
      ...(recipientId ? { recipientId } : {}),
      ...(reauthorizationRequired
        ? { reauthorizationRequired: true, connectedAt: prepared.connectedAt }
        : {}),
    });
  },
});
