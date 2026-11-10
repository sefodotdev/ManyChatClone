import { Fragment } from "react";
import { variableTextParts } from "@/lib/message-variables";

export default function VariableText({ text }: { text: string }) {
  return variableTextParts(text).map((part) =>
    part.type === "text" ? (
      <Fragment key={part.start}>{part.text}</Fragment>
    ) : (
      <span
        key={part.start}
        className="variable-chip"
        data-variable-token={part.text}
        contentEditable={false}
        dir="ltr"
        title={part.text}
        aria-label={`${part.label} variable`}
        translate="no"
      >
        {part.label}
      </span>
    ),
  );
}
