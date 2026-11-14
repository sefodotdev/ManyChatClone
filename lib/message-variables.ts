export const messageVariables = [
  { key: "first_name", label: "First Name" },
  { key: "last_name", label: "Last Name" },
  { key: "full_name", label: "Full Name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "last_text_input", label: "Last Text Input" },
  { key: "subscribed", label: "Subscribed" },
  { key: "subscription_status", label: "Subscription Status" },
  { key: "contact_id", label: "Contact Id" },
  { key: "locale", label: "Locale" },
  { key: "timezone", label: "Timezone" },
] as const;
export type VariableKey = (typeof messageVariables)[number]["key"];
export type VariableValues = Partial<Record<VariableKey, string>>;
export function renderVariables(
  text: string,
  values: VariableValues,
  fallback = "there",
) {
  return text.replace(
    /\{\{\s*([a-z_]+)\s*\}\}/gu,
    (_, key: VariableKey) =>
      values[key]?.trim() || (key === "first_name" ? fallback : ""),
  );
}
export function unknownVariables(text: string) {
  return [...text.matchAll(/\{\{([^{}]+)\}\}/gu)]
    .map((match) => match[1].trim())
    .filter((key) => !messageVariables.some((v) => v.key === key));
}
export function nameVariables(name?: string): VariableValues {
  const parts = name?.trim().split(/\s+/u) || [];
  return {
    first_name: parts[0] || "",
    last_name: parts.slice(1).join(" "),
    full_name: name?.trim() || "",
  };
}

export type VariableTextPart =
  | { type: "text"; text: string; start: number; end: number }
  | {
      type: "variable";
      text: string;
      key: VariableKey;
      label: string;
      start: number;
      end: number;
    };

// Keep original tokens intact for saving, copying and delivery. Only known
// variables become chips; unfinished/unknown placeholders remain editable text.
export function variableTextParts(text: string): VariableTextPart[] {
  const parts: VariableTextPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gu)) {
    const variable = messageVariables.find((v) => v.key === match[1]);
    if (!variable) continue;
    const start = match.index;
    if (start > cursor)
      parts.push({
        type: "text",
        text: text.slice(cursor, start),
        start: cursor,
        end: start,
      });
    parts.push({
      type: "variable",
      text: match[0],
      ...variable,
      start,
      end: start + match[0].length,
    });
    cursor = start + match[0].length;
  }
  if (cursor < text.length)
    parts.push({
      type: "text",
      text: text.slice(cursor),
      start: cursor,
      end: text.length,
    });
  return parts;
}

export function limitVariableText(text: string, maxLength: number) {
  let end = maxLength;
  for (const part of variableTextParts(text)) {
    if (part.type === "variable" && part.start < end && part.end > end) {
      end = part.start;
      break;
    }
  }
  return text.slice(0, end);
}
