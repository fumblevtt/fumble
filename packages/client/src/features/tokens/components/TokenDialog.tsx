import { WheelSlider } from '@client/components/WheelSlider';
import type { TokenTemplate } from '@fumblevtt/shared';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  makeStyles,
  Text,
  tokens,
} from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  surface: { maxWidth: '720px' },
  content: {
    display: 'grid',
    gridTemplateColumns: '240px 1fr',
    gap: tokens.spacingHorizontalXXL,
    alignItems: 'start',
    '@media (max-width: 640px)': { gridTemplateColumns: '1fr', justifyItems: 'center' },
  },
  fields: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    width: '100%',
    minWidth: 0,
  },
  dimensions: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: tokens.spacingHorizontalM },
  hint: { color: tokens.colorNeutralForeground3 },
});

export function TokenDialog({
  title,
  portrait,
  hint,
  busy,
  canSave,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  portrait: ReactNode;
  hint: string;
  busy: boolean;
  canSave: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const classes = useStyles();
  const { t } = useTranslation();

  return (
    <Dialog
      open
      onOpenChange={(_, data) => {
        if (!data.open && !busy) onClose();
      }}
    >
      <DialogSurface className={classes.surface}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <DialogBody>
            <DialogTitle>{title}</DialogTitle>
            <DialogContent className={classes.content}>
              {portrait}
              <div className={classes.fields}>
                {children}
                <Text
                  size={200}
                  className={classes.hint}
                >
                  {hint}
                </Text>
              </div>
            </DialogContent>
            <DialogActions>
              <Button
                disabled={busy}
                onClick={onClose}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                appearance="primary"
                disabled={busy || !canSave}
              >
                {t('common.save')}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}

export function TokenShapeFields({
  token,
  disabled,
  onChange,
}: {
  token: TokenTemplate;
  disabled: boolean;
  onChange: (token: TokenTemplate) => void;
}) {
  const classes = useStyles();
  const { t } = useTranslation();

  return (
    <>
      <Field label={t('tokens.editor.ringWidth', { width: token.ringWidth })}>
        <WheelSlider
          disabled={disabled}
          min={0}
          max={32}
          value={token.ringWidth}
          onChange={(ringWidth) => onChange({ ...token, ringWidth })}
        />
      </Field>
      <div className={classes.dimensions}>
        {(['width', 'height'] as const).map((field) => (
          <Field
            key={field}
            label={t(`tokens.editor.${field}`)}
          >
            <Input
              type="number"
              required
              min={0.25}
              max={20}
              step={0.25}
              value={String(token[field])}
              disabled={disabled}
              onChange={(_, data) => onChange({ ...token, [field]: Number(data.value) })}
            />
          </Field>
        ))}
      </div>
    </>
  );
}
