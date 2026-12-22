import { useRollModeStore } from '@client/stores/rollMode';
import {
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  AddFilled,
  DismissRegular,
  LockClosedRegular,
  OptionsRegular,
  PeopleRegular,
  SubtractFilled,
} from '@fluentui/react-icons';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SavedRoll } from '../stores/recentRolls';
import {
  addDie,
  DICE,
  diceInPool,
  type Die,
  formulaError,
  parsePool,
  poolStats,
  setModifier,
  setTerm,
} from '../utils/formula';
import { DiceIcon, type DiceIconName } from './DiceIcon';
import { RollRules } from './RollRules';
import { TOUCH, TOUCH_TARGET } from './touch';

const GAP = '6px';
const MAX_MODIFIER_CHARS = 8;

const useStyles = makeStyles({
  form: {
    containerType: 'inline-size',
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    gap: GAP,
    padding: `0 ${tokens.spacingHorizontalS} 10px 12px`,
  },
  editing: {
    margin: 0,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontSize: tokens.fontSizeBase200,
    overflowWrap: 'anywhere',
  },
  field: {
    display: 'flex',
    alignItems: 'center',
    minHeight: '30px',
    boxSizing: 'border-box',
    padding: '2px 2px 2px 8px',
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderBottomColor: tokens.colorNeutralStrokeAccessible,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    ':focus-within': { borderBottomColor: tokens.colorCompoundBrandStroke },
    [TOUCH]: { minHeight: TOUCH_TARGET },
  },
  invalid: {
    ':not(:focus-within)': shorthands.borderColor(tokens.colorStatusDangerBorder2),
    ':not(:focus-within) + p': { color: tokens.colorStatusDangerForeground1 },
  },
  grow: {
    display: 'grid',
    flex: 1,
    minWidth: 0,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    '::after': {
      content: 'attr(data-value) " "',
      gridArea: '1 / 1',
      visibility: 'hidden',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
    },
    [TOUCH]: { fontSize: '16px', lineHeight: '22px' },
  },
  formula: {
    gridArea: '1 / 1',
    width: '100%',
    minWidth: 0,
    padding: 0,
    border: 'none',
    outline: 'none',
    background: 'none',
    color: 'inherit',
    font: 'inherit',
    overflowWrap: 'anywhere',
    resize: 'none',
    overflow: 'hidden',
    '::placeholder': { color: tokens.colorNeutralForeground3, fontFamily: tokens.fontFamilyBase },
  },
  clear: {
    minWidth: '24px',
    [TOUCH]: { minWidth: TOUCH_TARGET, maxWidth: 'none', height: '38px' },
  },
  hint: {
    margin: 0,
    marginTop: '-3px',
    fontSize: '11px',
    lineHeight: '14px',
    color: tokens.colorNeutralForeground3,
  },
  dice: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: '4px',
    '@container (min-width: 260px)': { gridTemplateColumns: 'repeat(8, minmax(0, 1fr))' },
    [TOUCH]: {
      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
      '@container (min-width: 480px)': { gridTemplateColumns: 'repeat(8, minmax(0, 1fr))' },
    },
  },
  die: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '1px',
    minWidth: 0,
    maxWidth: 'none',
    height: '38px',
    padding: 0,
    overflow: 'visible',
    border: 'none',
    backgroundColor: tokens.colorNeutralBackground3,
    fontSize: '10px',
    fontWeight: tokens.fontWeightRegular,
    lineHeight: '12px',
    [TOUCH]: { height: '52px', fontSize: tokens.fontSizeBase200 },
  },
  active: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
  },
  dieIcon: { fontSize: '18px', [TOUCH]: { fontSize: '24px' } },
  count: {
    position: 'absolute',
    top: '-3px',
    right: '-3px',
    minWidth: '14px',
    boxSizing: 'border-box',
    padding: '1px 3px',
    borderRadius: '7px',
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    fontSize: '10px',
    lineHeight: '12px',
  },
  row: {
    display: 'grid',
    gridTemplateColumns: 'minmax(68px, min-content) minmax(0, 1fr)',
    gap: GAP,
    [TOUCH]: {
      gridTemplateColumns: 'minmax(0, 1fr)',
      '@container (min-width: 220px)': {
        gridTemplateColumns: 'minmax(132px, min-content) minmax(0, 1fr)',
      },
    },
  },
  nameRow: { display: 'flex', gap: GAP },
  name: {
    flex: 1,
    minWidth: 0,
    height: '28px',
    boxSizing: 'border-box',
    padding: 0,
    border: 'none',
    borderBottom: `1px solid ${tokens.colorNeutralStroke1}`,
    outline: 'none',
    background: 'none',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: '13px',
    ':focus': { borderBottomColor: tokens.colorCompoundBrandStroke },
    '::placeholder': { color: tokens.colorNeutralForeground3 },
    [TOUCH]: { height: TOUCH_TARGET, fontSize: '16px' },
  },
  audience: {
    minWidth: '28px',
    height: '28px',
    padding: 0,
    [TOUCH]: { minWidth: TOUCH_TARGET, maxWidth: 'none', height: TOUCH_TARGET },
  },
  secret: {
    backgroundColor: tokens.colorPalettePurpleBackground2,
    color: tokens.colorPalettePurpleForeground2,
    '& .fui-Button__icon': { color: 'inherit !important' },
    ':hover': {
      backgroundColor: tokens.colorPalettePurpleBackground2,
      color: tokens.colorPalettePurpleForeground2,
    },
    ':hover:active': {
      backgroundColor: tokens.colorPalettePurpleBackground2,
      color: tokens.colorPalettePurpleForeground2,
    },
  },
  modifier: {
    display: 'grid',
    gridTemplateColumns: '20px minmax(min-content, 1fr) 20px',
    height: '32px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    [TOUCH]: {
      gridTemplateColumns: `${TOUCH_TARGET} minmax(min-content, 1fr) ${TOUCH_TARGET}`,
      height: TOUCH_TARGET,
    },
  },
  step: {
    minWidth: 0,
    maxWidth: 'none',
    width: '100%',
    height: '100%',
    padding: 0,
    ':not(:disabled)': { color: tokens.colorNeutralForeground1 },
    '& .fui-Button__icon': { width: '14px', height: '14px', fontSize: '14px' },
  },
  modifierValue: {
    minWidth: 0,
    width: '100%',
    padding: 0,
    border: 'none',
    background: 'none',
    color: 'inherit',
    fontFamily: 'inherit',
    textAlign: 'center',
    fontSize: '12px',
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: 'tabular-nums',
  },
  button: {
    minWidth: 0,
    maxWidth: 'none',
    height: '32px',
    padding: 0,
    fontSize: '13px',
    whiteSpace: 'nowrap',
    [TOUCH]: { height: TOUCH_TARGET },
  },
  small: { fontSize: '12px' },
});

const ICON: Record<Die, DiceIconName> = {
  4: 'd4',
  6: 'd6',
  8: 'd8',
  10: 'd10',
  12: 'd12',
  20: 'd20',
  100: 'd10',
};

const formatNumber = (value: number) =>
  Number.isFinite(value) ? String(value) : value < 0 ? '-∞' : '∞';

const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? String(value) : '±0');

export function RollForm({
  initial,
  editing,
  onRoll,
  onSave,
  onCancel,
}: {
  initial: SavedRoll;
  editing: SavedRoll | null;
  onRoll: (roll: SavedRoll) => void;
  onSave: (roll: SavedRoll) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const hintId = useId();
  const [formula, setFormula] = useState(initial.formula);
  const [label, setLabel] = useState(initial.label);
  const [modifierDraft, setModifierDraft] = useState<string | null>(null);
  const whisper = useRollModeStore((state) => state.whisper);
  const setWhisper = useRollModeStore((state) => state.setWhisper);
  const pool = parsePool(formula);
  const error = formulaError(formula);
  const stats = poolStats(pool);
  const modifier = pool?.modifier ?? 0;
  const terms = pool?.terms ?? [];
  const ready = pool !== null && formula.trim() !== '';
  const roll = { formula: formula.trim(), label: label.trim() };

  const hint = error
    ? t(`dice.error.${error}`)
    : stats
      ? t(stats.average === null ? 'dice.range' : 'dice.stats', {
          min: formatNumber(stats.min),
          max: formatNumber(stats.max),
          average: stats.average,
        })
      : t('dice.formulaPlaceholder');

  return (
    <form
      className={classes.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        if (editing) onSave(roll);
        else onRoll(roll);
      }}
    >
      {editing && (
        <p className={classes.editing}>
          {t('dice.editing', { name: editing.label || editing.formula })}
        </p>
      )}
      <div className={mergeClasses(classes.field, error !== null && classes.invalid)}>
        <div
          className={classes.grow}
          data-value={formula}
        >
          <textarea
            className={classes.formula}
            aria-label={t('dice.formula')}
            aria-describedby={hintId}
            aria-invalid={error !== null}
            rows={1}
            spellCheck={false}
            autoFocus={initial.formula !== ''}
            value={formula}
            placeholder={t('dice.formulaHint')}
            onChange={(event) => setFormula(event.currentTarget.value.replace(/\s*\n\s*/g, ' '))}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
          />
        </div>
        {(formula || label) && (
          <Tooltip
            content={t('dice.reset')}
            relationship="label"
          >
            <Button
              className={classes.clear}
              appearance="transparent"
              size="small"
              icon={<DismissRegular />}
              onClick={() => {
                setFormula('');
                setLabel('');
              }}
            />
          </Tooltip>
        )}
      </div>
      <p
        id={hintId}
        className={classes.hint}
      >
        {hint}
      </p>

      <div className={classes.dice}>
        {DICE.map((die) => {
          const count = diceInPool(pool, die);
          return (
            <Button
              key={die}
              title={t('dice.addDie', { die })}
              className={mergeClasses(classes.die, count > 0 && classes.active)}
              aria-label={count ? t('dice.dieInPool', { die, count }) : `d${die}`}
              onClick={() => setFormula(addDie(formula, die, 1))}
              onContextMenu={(event) => {
                event.preventDefault();
                setFormula(addDie(formula, die, -1));
              }}
            >
              <DiceIcon
                name={ICON[die]}
                className={classes.dieIcon}
              />
              d{die}
              {count > 0 && <span className={classes.count}>{count}</span>}
            </Button>
          );
        })}
        <RollRules
          terms={terms}
          onChange={(index, term) => setFormula(setTerm(formula, index, term))}
        >
          <Button
            className={mergeClasses(
              classes.die,
              terms.some((term) => term.explode || term.reroll || term.pick) && classes.active,
            )}
            disabled={!terms.length}
          >
            <OptionsRegular className={classes.dieIcon} />
            {t('dice.rules')}
          </Button>
        </RollRules>
      </div>

      <div className={classes.nameRow}>
        <input
          className={classes.name}
          aria-label={t('dice.for')}
          value={label}
          placeholder={t('dice.for')}
          onChange={(event) => setLabel(event.currentTarget.value)}
        />
        <Tooltip
          content={t(whisper ? 'dice.seenByGm' : 'dice.seenByAll')}
          positioning="after"
          relationship="label"
        >
          <Button
            className={mergeClasses(classes.audience, whisper && classes.secret)}
            appearance="subtle"
            icon={whisper ? <LockClosedRegular /> : <PeopleRegular />}
            onClick={() => setWhisper(!whisper)}
          />
        </Tooltip>
      </div>

      <div className={classes.row}>
        <div
          className={classes.modifier}
          role="group"
          aria-label={t('dice.modifier')}
        >
          <Button
            className={classes.step}
            appearance="transparent"
            icon={<SubtractFilled />}
            aria-label={t('dice.decrease')}
            disabled={!pool}
            onClick={() => setFormula(setModifier(formula, modifier - 1))}
          />
          <input
            className={classes.modifierValue}
            aria-label={t('dice.modifier')}
            inputMode="numeric"
            size={4}
            style={{
              minWidth: `${Math.min(signed(modifier).length + 1, MAX_MODIFIER_CHARS)}ch`,
            }}
            disabled={!pool}
            value={modifierDraft ?? signed(modifier)}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              const { value } = event.currentTarget;
              setModifierDraft(value);
              if (/^[+-]?\d{1,4}$/.test(value.trim())) {
                setFormula(setModifier(formula, Number(value)));
              }
            }}
            onBlur={() => setModifierDraft(null)}
            onKeyDown={(event) => {
              const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
              if (!step) return;
              event.preventDefault();
              setModifierDraft(null);
              setFormula(setModifier(formula, modifier + step));
            }}
          />
          <Button
            className={classes.step}
            appearance="transparent"
            icon={<AddFilled />}
            aria-label={t('dice.increase')}
            disabled={!pool}
            onClick={() => setFormula(setModifier(formula, modifier + 1))}
          />
        </div>
        <Button
          className={mergeClasses(
            classes.button,
            whisper && classes.small,
            whisper && ready && classes.secret,
          )}
          type={editing ? 'button' : 'submit'}
          appearance="primary"
          disabled={!ready}
          onClick={editing ? () => onRoll(roll) : undefined}
        >
          {t(whisper ? 'dice.rollToGm' : 'dice.roll')}
        </Button>
      </div>
      {editing && (
        <div className={classes.row}>
          <Button
            className={mergeClasses(classes.button, classes.small)}
            onClick={onCancel}
          >
            {t('common.cancel')}
          </Button>
          <Button
            className={classes.button}
            type="submit"
            disabled={!ready}
          >
            {t('common.save')}
          </Button>
        </div>
      )}
    </form>
  );
}
