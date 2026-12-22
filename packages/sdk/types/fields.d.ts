import { type ComponentProps, type JSX, type MouseEventHandler, type ReactNode } from 'react';
/** The fields carry no styles: a module styles them by element or `className`. */
export type FieldProps<T> = {
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** The accessible name, for a field without a visible `<label>`. */
  label?: string;
  className?: string;
};
export declare function TextInput({
  value,
  onChange,
  disabled,
  label,
  className,
  placeholder,
}: FieldProps<string> & {
  placeholder?: string;
}): JSX.Element;
export declare function TextArea({
  value,
  onChange,
  disabled,
  label,
  className,
}: FieldProps<string>): JSX.Element;
/** Reports whole numbers between `min` and `max`; an emptied field counts as 0. */
export declare function NumberInput({
  value,
  onChange,
  disabled,
  label,
  className,
  min,
  max,
}: FieldProps<number> & {
  min?: number;
  max: number;
}): JSX.Element;
export declare function CheckBox({
  value,
  onChange,
  disabled,
  label,
  className,
}: FieldProps<boolean>): JSX.Element;
/** A button showing dice; `label` is its accessible name and tooltip. */
export declare function RollButton({
  label,
  onClick,
  disabled,
  className,
}: {
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  className?: string;
}): JSX.Element;
/** A native modal dialog, open while it is rendered. Escape calls `onClose`. */
export declare function ModalDialog({
  onClose,
  children,
  ...props
}: Omit<ComponentProps<'dialog'>, 'ref' | 'open' | 'onClose'> & {
  onClose: () => void;
  children: ReactNode;
}): JSX.Element;
