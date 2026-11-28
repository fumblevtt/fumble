import type { ModuleSource } from '@client/api/modules';
import { Field, Input } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

export const moduleSource = (text: string): ModuleSource =>
  /^https?:\/\//i.test(text.trim()) ? { url: text.trim() } : { folder: text.trim() };

export function ModuleSourceField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const { t } = useTranslation();
  return (
    <Field
      label={t('modules.source.label')}
      hint={t('modules.source.hint')}
      validationState={error ? 'error' : 'none'}
      validationMessage={error}
    >
      <Input
        value={value}
        placeholder="https://github.com/owner/repo"
        onChange={(_, data) => onChange(data.value)}
      />
    </Field>
  );
}
