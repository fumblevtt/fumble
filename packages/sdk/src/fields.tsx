import {
  type ComponentProps,
  type JSX,
  type MouseEventHandler,
  type ReactNode,
  useState,
} from 'react';
import { DiceIcon } from './DiceIcon';
import { wholeNumber } from './values';

/** The fields carry no styles: a module styles them by element or `className`. */
export type FieldProps<T> = {
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** The accessible name, for a field without a visible `<label>`. */
  label?: string;
  className?: string;
};

/**
 * The text being typed, shown until the field loses focus. The host applies changes a moment later,
 * and a field that shows the old value until then loses its caret position.
 */
function useDraft(value: string | number) {
  const [draft, setDraft] = useState<string | null>(null);
  return { shown: draft ?? value, setDraft, endDraft: () => setDraft(null) };
}

export function TextInput({
  value,
  onChange,
  disabled,
  label,
  className,
  placeholder,
}: FieldProps<string> & { placeholder?: string }): JSX.Element {
  const { shown, setDraft, endDraft } = useDraft(value);
  return (
    <input
      type="text"
      className={className}
      value={shown}
      disabled={disabled}
      aria-label={label}
      placeholder={placeholder}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
        onChange(event.currentTarget.value);
      }}
      onBlur={endDraft}
    />
  );
}

export function TextArea({
  value,
  onChange,
  disabled,
  label,
  className,
}: FieldProps<string>): JSX.Element {
  const { shown, setDraft, endDraft } = useDraft(value);
  return (
    <textarea
      className={className}
      value={shown}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
        onChange(event.currentTarget.value);
      }}
      onBlur={endDraft}
    />
  );
}

/** Reports whole numbers between `min` and `max`; an emptied field counts as 0. */
export function NumberInput({
  value,
  onChange,
  disabled,
  label,
  className,
  min = 0,
  max,
}: FieldProps<number> & { min?: number; max: number }): JSX.Element {
  const { shown, setDraft, endDraft } = useDraft(value);
  return (
    <input
      type="number"
      inputMode="numeric"
      className={className}
      min={min}
      max={max}
      value={shown}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
        onChange(wholeNumber(event.currentTarget.value, min, max));
      }}
      onBlur={endDraft}
    />
  );
}

export function CheckBox({
  value,
  onChange,
  disabled,
  label,
  className,
}: FieldProps<boolean>): JSX.Element {
  return (
    <input
      type="checkbox"
      className={className}
      checked={value}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => onChange(event.currentTarget.checked)}
    />
  );
}

/** A button showing dice; `label` is its accessible name and tooltip. */
export function RollButton({
  label,
  onClick,
  disabled,
  className,
}: {
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  className?: string;
}): JSX.Element {
  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <DiceIcon />
    </button>
  );
}

const showModal = (dialog: HTMLDialogElement | null) => {
  if (dialog && !dialog.open) dialog.showModal();
};

/** A native modal dialog, open while it is rendered. Escape calls `onClose`. */
export function ModalDialog({
  onClose,
  children,
  ...props
}: Omit<ComponentProps<'dialog'>, 'ref' | 'open' | 'onClose'> & {
  onClose: () => void;
  children: ReactNode;
}): JSX.Element {
  return (
    <dialog
      {...props}
      ref={showModal}
      onClose={onClose}
    >
      {children}
    </dialog>
  );
}
