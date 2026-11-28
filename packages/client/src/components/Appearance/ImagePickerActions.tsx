import { Button, makeStyles, tokens, Tooltip } from '@fluentui/react-components';
import { DeleteRegular, ImageAddRegular } from '@fluentui/react-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  actions: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  input: { display: 'none' },
});

export function ImagePickerActions({
  hasImage,
  disabled = false,
  onPick,
  onRemove,
}: {
  hasImage: boolean;
  disabled?: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <div className={classes.actions}>
      <Button
        size="small"
        icon={<ImageAddRegular />}
        disabled={disabled}
        onClick={() => fileInput.current?.click()}
      >
        {hasImage ? t('image.change') : t('image.upload')}
      </Button>
      {hasImage && (
        <Tooltip
          content={t('image.remove')}
          relationship="label"
        >
          <Button
            size="small"
            appearance="subtle"
            icon={<DeleteRegular />}
            disabled={disabled}
            onClick={onRemove}
          />
        </Tooltip>
      )}
      <input
        ref={fileInput}
        className={classes.input}
        type="file"
        accept="image/*"
        disabled={disabled}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) onPick(file);
        }}
      />
    </div>
  );
}
