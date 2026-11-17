import { contactEvents } from "./contact_events";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { Store, fail, uuid } from "./store";

export async function subscribeSequence(
  s: Store,
  workspace: string,
  contactId: string,
  sequenceId: string,
  remove: boolean,
) {
  const person = await s.get("contacts", contactId, workspace),
    sequence = await s.get("sequences", sequenceId, workspace);
  if (!person || !sequence)
    fail("Choose a contact and sequence in this workspace.", 404);
  const id = JSON.stringify([workspace, contactId, sequenceId]),
    old =
      (
        await s.indexed("sequence_memberships", "by_contact", {
          workspace,
          contact_id: contactId,
        })
      ).find((row) => row.sequence_id === sequenceId) || null;
  if (remove) {
    await contactEvents(s).unsubscribe(old);
    return;
  }
  if (old) return;
  if (!sequence.data.enabled)
    fail("Enable this sequence before subscribing contacts.", 409);
  const token = uuid(),
    started = Date.now(),
    steps = sequence.data.steps;
  await contactEvents(s).subscribe({
    id,
    workspace,
    contact_id: contactId,
    sequence_id: sequenceId,
    token,
    step: 0,
    started,
    status: "subscribed",
    steps,
  });
  const due = started + steps[0].delaySeconds * 1000;
  await (s.ctx as MutationCtx).scheduler.runAt(
    due,
    internal.triggers.sequenceStep,
    { workspace, membershipId: id, token, step: 0, due },
  );
}
