import { AppHeader } from '@client/components/AppHeader/AppHeader';
import { LANGUAGES } from '@client/lib/i18n';
import { DATE_FORMATS, TIME_FORMATS, useDateTimeFormatStore } from '@client/stores/dateTimeFormat';
import { type ThemePreference, useThemeStore } from '@client/stores/theme';
import { useNoteViewStore } from '@client/stores/drawer';
import {
  Dropdown,
  Field,
  makeStyles,
  Option,
  Radio,
  RadioGroup,
  Subtitle1,
  tokens,
} from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  page: {
    display: 'grid',
    gridTemplateRows: 'auto 1fr',
    height: '100dvh',
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
  },
  main: { overflowY: 'auto' },
  content: {
    boxSizing: 'border-box',
    maxWidth: '640px',
    margin: '0 auto',
    padding: `${tokens.spacingVerticalXXXL} 16px`,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXL,
  },
  title: { margin: 0 },
});

export function AccountSettings() {
  const { t, i18n } = useTranslation();
  const classes = useStyles();
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const { dateFormat, timeFormat, setFormat } = useDateTimeFormatStore();
  const embedSyntax = useNoteViewStore((state) => state.embedSyntax);
  const setEmbedSyntax = useNoteViewStore((state) => state.setEmbedSyntax);
  const language = LANGUAGES.find((candidate) => candidate === i18n.resolvedLanguage) ?? 'en-US';

  return (
    <div className={classes.page}>
      <AppHeader />

      <main className={classes.main}>
        <div className={classes.content}>
          <Subtitle1
            as="h1"
            className={classes.title}
          >
            {t('settings.title')}
          </Subtitle1>

          <Field label={t('settings.theme.label')}>
            <RadioGroup
              layout="horizontal"
              value={theme}
              onChange={(_, data) => setTheme(data.value as ThemePreference)}
            >
              <Radio
                value="system"
                label={t('settings.theme.system')}
              />
              <Radio
                value="light"
                label={t('settings.theme.light')}
              />
              <Radio
                value="dark"
                label={t('settings.theme.dark')}
              />
            </RadioGroup>
          </Field>

          <Field label={t('settings.language.label')}>
            <Dropdown
              value={t(`settings.language.${language}`)}
              selectedOptions={[language]}
              onOptionSelect={(_, data) => {
                const picked = LANGUAGES.find((candidate) => candidate === data.optionValue);
                if (picked) void i18n.changeLanguage(picked);
              }}
            >
              {LANGUAGES.map((option) => (
                <Option
                  key={option}
                  value={option}
                >
                  {t(`settings.language.${option}`)}
                </Option>
              ))}
            </Dropdown>
          </Field>

          <Field label={t('settings.dateFormat.label')}>
            <Dropdown
              value={dateFormat.toUpperCase()}
              selectedOptions={[dateFormat]}
              onOptionSelect={(_, data) => {
                const picked = DATE_FORMATS.find((candidate) => candidate === data.optionValue);
                if (picked) setFormat({ dateFormat: picked });
              }}
            >
              {DATE_FORMATS.map((option) => (
                <Option
                  key={option}
                  value={option}
                >
                  {option.toUpperCase()}
                </Option>
              ))}
            </Dropdown>
          </Field>

          <Field label={t('settings.timeFormat.label')}>
            <Dropdown
              value={t(`settings.timeFormat.${timeFormat}`)}
              selectedOptions={[timeFormat]}
              onOptionSelect={(_, data) => {
                const picked = TIME_FORMATS.find((candidate) => candidate === data.optionValue);
                if (picked) setFormat({ timeFormat: picked });
              }}
            >
              {TIME_FORMATS.map((option) => (
                <Option
                  key={option}
                  value={option}
                >
                  {t(`settings.timeFormat.${option}`)}
                </Option>
              ))}
            </Dropdown>
          </Field>

          <Field label={t('settings.embedSyntax.label')}>
            <RadioGroup
              value={embedSyntax}
              onChange={(_, data) =>
                setEmbedSyntax(data.value === 'markdown' ? 'markdown' : 'wiki')
              }
            >
              <Radio
                value="wiki"
                label={t('settings.embedSyntax.wiki')}
              />
              <Radio
                value="markdown"
                label={t('settings.embedSyntax.markdown')}
              />
            </RadioGroup>
          </Field>
        </div>
      </main>
    </div>
  );
}
