import {
  Button,
  makeStyles,
  mergeClasses,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Select,
  Switch,
  tokens,
} from '@fluentui/react-components';
import { AddRegular, SubtractRegular } from '@fluentui/react-icons';
import { DICE_PICKS, type DiceTerm, MAX_DICE, maxPick } from '@fumblevtt/shared';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  advantageOf,
  changePick,
  formatTerm,
  withAdvantage,
  withCount,
  withPick,
} from '../utils/formula';

const useStyles = makeStyles({
  surface: {
    boxSizing: 'border-box',
    width: '280px',
    maxWidth: '100vw',
    maxHeight: '90vh',
    overflowY: 'auto',
    padding: tokens.spacingHorizontalM,
  },
  term: {
    display: 'flex',
    flexDirection: 'column',
    '& + &': {
      marginTop: tokens.spacingVerticalS,
      paddingTop: tokens.spacingVerticalM,
      borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    },
  },
  formula: {
    minWidth: 0,
    overflowWrap: 'anywhere',
    fontFamily: tokens.fontFamilyMonospace,
    fontWeight: tokens.fontWeightSemibold,
  },
  segments: {
    display: 'flex',
    padding: '2px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
  },
  segment: {
    flex: '1 1 auto',
    minWidth: 0,
    paddingInline: tokens.spacingHorizontalXS,
    fontWeight: tokens.fontWeightRegular,
  },
  selected: {
    backgroundColor: tokens.colorNeutralBackground1Selected,
    fontWeight: tokens.fontWeightSemibold,
  },
  line: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    minHeight: '32px',
    marginTop: tokens.spacingVerticalS,
  },
  first: { marginTop: 0, marginBottom: tokens.spacingVerticalXS },
  select: { flex: 1, minWidth: 0 },
  reroll: { width: '116px' },
  switch: { marginRight: 0 },
  stepper: { display: 'flex', alignItems: 'center', flexShrink: 0 },
  value: { minWidth: '3ch', textAlign: 'center', fontVariantNumeric: 'tabular-nums' },
});

function Segments<T extends string | null>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const classes = useStyles();
  return (
    <div
      className={classes.segments}
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <Button
          key={option.value}
          className={mergeClasses(classes.segment, option.value === value && classes.selected)}
          appearance="subtle"
          size="small"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}

function Stepper({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  return (
    <div
      className={classes.stepper}
      role="group"
      aria-label={label}
    >
      <Button
        appearance="subtle"
        size="small"
        icon={<SubtractRegular />}
        aria-label={t('dice.fewer')}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      />
      <span
        className={classes.value}
        role="status"
      >
        {value}
      </span>
      <Button
        appearance="subtle"
        size="small"
        icon={<AddRegular />}
        aria-label={t('dice.moreDice')}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      />
    </div>
  );
}

function TermRules({
  term,
  maxCount,
  onChange,
}: {
  term: DiceTerm;
  maxCount: number;
  onChange: (term: DiceTerm) => void;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const { count, sides, explode, reroll = 0, pick } = term;
  const advantage = advantageOf(term);
  return (
    <div
      className={classes.term}
      role="group"
      aria-label={`d${sides}`}
    >
      <div className={mergeClasses(classes.line, classes.first)}>
        <span className={classes.formula}>{formatTerm(term)}</span>
        <Stepper
          label={t('dice.count')}
          value={count}
          max={maxCount}
          onChange={(next) => onChange(withCount(term, next))}
        />
      </div>
      {advantage !== undefined && (
        <Segments
          label={t('dice.advantage')}
          value={advantage}
          options={[
            { value: null, label: t('dice.normal') },
            { value: 'kh', label: t('dice.advantage') },
            { value: 'kl', label: t('dice.disadvantage') },
          ]}
          onChange={(mode) => onChange(withAdvantage(term, mode))}
        />
      )}
      <div className={classes.line}>
        <Select
          className={classes.select}
          size="small"
          aria-label={t('dice.pick')}
          value={pick?.mode ?? ''}
          onChange={(_, data) =>
            onChange(changePick(term, DICE_PICKS.find((mode) => mode === data.value) ?? null))
          }
        >
          <option value="">{t('dice.pickAll')}</option>
          {DICE_PICKS.map((mode) => (
            <option
              key={mode}
              value={mode}
            >
              {t(`dice.pick.${mode}`)}
            </option>
          ))}
        </Select>
        {pick && (
          <Stepper
            label={t('dice.pickCount')}
            value={pick.count}
            max={maxPick(pick.mode, count)}
            onChange={(next) => onChange(withPick(term, pick.mode, next))}
          />
        )}
      </div>
      <label className={classes.line}>
        {t('dice.reroll')}
        <Select
          className={classes.reroll}
          size="small"
          value={reroll}
          onChange={(_, data) => onChange({ ...term, reroll: Number(data.value) })}
        >
          <option value={0}>{t('dice.rerollNever')}</option>
          {Array.from({ length: sides - 1 }, (_, index) => (
            <option
              key={index}
              value={index + 1}
            >
              {index ? `1–${index + 1}` : '1'}
            </option>
          ))}
        </Select>
      </label>
      <label className={classes.line}>
        {t('dice.explode', { sides })}
        <Switch
          indicator={{ className: classes.switch }}
          checked={explode}
          onChange={(_, data) => onChange({ ...term, explode: data.checked })}
        />
      </label>
    </div>
  );
}

export function RollRules({
  terms,
  onChange,
  children,
}: {
  terms: readonly DiceTerm[];
  onChange: (index: number, term: DiceTerm) => void;
  children: ReactElement;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const spare = MAX_DICE - terms.reduce((sum, term) => sum + term.count, 0);
  return (
    <Popover
      trapFocus
      positioning={{ position: 'after', align: 'top', fallbackPositions: ['below', 'above'] }}
    >
      <PopoverTrigger disableButtonEnhancement>{children}</PopoverTrigger>
      <PopoverSurface
        className={classes.surface}
        aria-label={t('dice.rules')}
      >
        {terms.map((term, index) => (
          <TermRules
            key={index}
            term={term}
            maxCount={term.count + spare}
            onChange={(next) => onChange(index, next)}
          />
        ))}
      </PopoverSurface>
    </Popover>
  );
}
