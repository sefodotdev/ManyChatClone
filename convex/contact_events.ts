import type { WithoutSystemFields } from "convex/server";
import type { Doc } from "./_generated/dataModel";
import { Store, clean, type Row } from "./store";
import { emitContactChange } from "./trigger_runtime";

// One explicit contact-event context per business transaction. Database writes
// in Store and migration/merge code remain persistence-only.
const contexts = new WeakMap<Store, ContactEvents>();
export function contactEvents(store: Store): ContactEvents {
  let context = contexts.get(store);
  if (!context) {
    context = new ContactEvents(store);
    contexts.set(store, context);
  }
  return context;
}
class ContactEvents {
  chain: string[] = [];
  origin?: string;
  constructor(private store: Store) {}
  async create(value: WithoutSystemFields<Doc<"contacts">>) {
    await this.store.insert("contacts", value);
    await emitContactChange(this.store, "contacts", null, value, this);
  }
  async change(row: Row, patch: Partial<WithoutSystemFields<Doc<"contacts">>>) {
    const before = await this.store.get("contacts", row.id, row.workspace);
    if (!before) throw new Error("Contact no longer exists.");
    await this.store.patch(before, patch);
    await emitContactChange(
      this.store,
      "contacts",
      before,
      { ...before, ...clean(patch) },
      this,
    );
  }
  async applyTag(value: WithoutSystemFields<Doc<"contact_tags">>) {
    const before = await this.store.get(
      "contact_tags",
      value.id,
      value.workspace,
    );
    await this.store.put("contact_tags", value);
    await emitContactChange(this.store, "contact_tags", before, value, this);
  }
  async removeTag(row: Doc<"contact_tags"> | null) {
    await this.store.remove(row);
    if (row)
      await emitContactChange(this.store, "contact_tags", row, null, this);
  }
  async subscribe(value: WithoutSystemFields<Doc<"sequence_memberships">>) {
    await this.store.insert("sequence_memberships", value);
    await emitContactChange(
      this.store,
      "sequence_memberships",
      null,
      value,
      this,
    );
  }
  async unsubscribe(row: Doc<"sequence_memberships"> | null) {
    await this.store.remove(row);
    if (row)
      await emitContactChange(
        this.store,
        "sequence_memberships",
        row,
        null,
        this,
      );
  }
}
