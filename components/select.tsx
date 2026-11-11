"use client";

import * as SelectPrimitive from "@radix-ui/react-select";
import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Icon } from "./icons";

// Encode every value so an empty folder/selection remains a selectable item.
const encode = (value: string | number) => `value:${value}`;

type SelectProps = Omit<
  ComponentProps<typeof SelectPrimitive.Trigger>,
  "value" | "defaultValue" | "onChange"
> & {
  value?: string | number;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  name?: string;
  required?: boolean;
  placeholder?: string;
};

export default function Select({
  value,
  defaultValue,
  onValueChange,
  name,
  required,
  disabled,
  children,
  className = "",
  placeholder = "Choose an option",
  ...triggerProps
}: SelectProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [container, setContainer] = useState<HTMLElement>();
  const [selection, setSelection] = useState(defaultValue ?? "");
  const selectedValue = value ?? selection;
  function changeOpen(next: boolean) {
    // Native dialogs occupy the top layer; their menus must live inside it.
    if (next) setContainer(trigger.current?.closest("dialog") ?? undefined);
    setOpen(next);
  }
  return (
    <SelectPrimitive.Root
      open={open}
      value={encode(selectedValue)}
      onValueChange={(next) => {
        const decoded = next.slice("value:".length);
        setSelection(decoded);
        onValueChange?.(decoded);
      }}
      disabled={disabled}
      required={required}
      onOpenChange={changeOpen}
    >
      <SelectPrimitive.Trigger
        {...triggerProps}
        ref={trigger}
        className={`app-select ${className}`}
        style={{
          ...triggerProps.style,
          // Keep the trigger tappable while the menu blocks outside controls.
          pointerEvents: open ? "auto" : triggerProps.style?.pointerEvents,
        }}
        onPointerDown={(event) => {
          triggerProps.onPointerDown?.(event);
          // Toggle once on click for both mouse and touch. Radix otherwise
          // opens on mouse pointerdown and on the compatibility touch click.
          event.preventDefault();
        }}
        onClick={(event) => {
          triggerProps.onClick?.(event);
          if (event.defaultPrevented) return;
          event.preventDefault();
          event.currentTarget.focus();
          changeOpen(!open);
        }}
      >
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon className="app-select-chevron">
          <Icon name="down" size={16} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      {name && (
        <input
          type="hidden"
          name={name}
          value={selectedValue}
          disabled={disabled}
        />
      )}
      <SelectPrimitive.Portal container={container}>
        <SelectPrimitive.Content
          className="app-select-menu"
          position="popper"
          sideOffset={8}
          collisionPadding={12}
          onPointerDownOutside={(event) => {
            // Let the trigger's click close the menu; dismissing it here
            // would let that same click immediately open it again.
            if (
              trigger.current?.contains(
                event.detail.originalEvent.target as Node,
              )
            )
              event.preventDefault();
          }}
          onEscapeKeyDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <SelectPrimitive.ScrollUpButton className="app-select-scroll app-select-scroll-up">
            <Icon name="down" size={14} />
          </SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport className="app-select-viewport">
            {children}
          </SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className="app-select-scroll">
            <Icon name="down" size={14} />
          </SelectPrimitive.ScrollDownButton>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export function SelectItem({
  value,
  children,
  icon,
  ...props
}: Omit<ComponentProps<typeof SelectPrimitive.Item>, "value"> & {
  value: string | number;
  icon?: ReactNode;
}) {
  return (
    <SelectPrimitive.Item
      {...props}
      value={encode(value)}
      data-value={String(value)}
      className="app-select-item"
    >
      {icon && <span className="app-select-item-icon">{icon}</span>}
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="app-select-check">
        <Icon name="check" size={16} />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

export function SelectGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <SelectPrimitive.Group>
      <SelectPrimitive.Label className="app-select-label">
        {label}
      </SelectPrimitive.Label>
      {children}
    </SelectPrimitive.Group>
  );
}
