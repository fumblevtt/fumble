import { IconAction } from '@client/components/IconAction';
import type { ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { Button, makeStyles, mergeClasses, tokens, Tooltip } from '@fluentui/react-components';
import { LockClosedRegular, MoreHorizontalRegular } from '@fluentui/react-icons';
import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { RecentRoll, SavedRoll } from '../stores/recentRolls';
import { TOUCH, TOUCH_TARGET } from './touch';

const shown = {
  backgroundColor: tokens.colorNeutralBackground1Hover,
  '& [data-roll-actions]': { display: 'flex' },
  '& [data-roll-formula]': { display: 'none' },
};

const useStyles = makeStyles({
  item: { '@media (hover: hover)': { ':hover': shown }, ':has(:focus-visible)': shown },
  row: {
    display: 'flex',
    alignItems: 'center',
    height: '24px',
    paddingLeft: '18px',
    paddingRight: tokens.spacingHorizontalXS,
    fontSize: '13px',
    [TOUCH]: { height: TOUCH_TARGET },
  },
  shown,
  selected: { backgroundColor: tokens.colorBrandBackground2 },
  main: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    flex: '1 1 auto',
    minWidth: 0,
    height: '100%',
    padding: 0,
    border: 'none',
    background: 'none',
    color: 'inherit',
    font: 'inherit',
    textAlign: 'left',
    cursor: 'pointer',
    ':focus-visible': { outline: `1px solid ${tokens.colorBrandStroke1}` },
  },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  total: {
    flexShrink: 0,
    minWidth: '20px',
    textAlign: 'right',
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: 'tabular-nums',
  },
  formula: {
    flexShrink: 100000,
    minWidth: 0,
    paddingLeft: tokens.spacingHorizontalSNudge,
    paddingRight: tokens.spacingHorizontalXS,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: '11px',
    color: tokens.colorNeutralForeground3,
  },
  wideOnly: { '@container (max-width: 220px)': { display: 'none' } },
  actions: {
    display: 'none',
    flexShrink: 0,
    '& button': { minWidth: '22px', width: '22px', height: '22px', padding: 0 },
    [TOUCH]: {
      display: 'flex',
      '& button': { width: TOUCH_TARGET, maxWidth: 'none', height: TOUCH_TARGET },
      '& button:not(:last-child)': { display: 'none' },
    },
  },
  open: { backgroundColor: tokens.colorNeutralBackground3, paddingBottom: '8px' },
  strong: { fontWeight: tokens.fontWeightSemibold },
  lock: { flexShrink: 0 },
  details: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    paddingLeft: '18px',
    paddingRight: tokens.spacingHorizontalS,
  },
  text: { display: 'flex', flexDirection: 'column', flex: 1, gap: '3px', minWidth: 0 },
  cardFormula: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: '11px',
    lineHeight: '14px',
    color: tokens.colorNeutralForeground3,
    overflowWrap: 'anywhere',
  },
  faces: { display: 'flex', flexWrap: 'wrap', gap: '2px', maxHeight: '90px', overflowY: 'auto' },
  face: {
    minWidth: '16px',
    boxSizing: 'border-box',
    padding: '0 3px',
    borderRadius: tokens.borderRadiusSmall,
    backgroundColor: tokens.colorNeutralBackground1,
    fontSize: '11px',
    lineHeight: '16px',
    textAlign: 'center',
    fontVariantNumeric: 'tabular-nums',
  },
  dropped: { opacity: 0.6, textDecorationLine: 'line-through' },
  exploded: {
    color: tokens.colorPaletteMarigoldForeground2,
    backgroundColor: tokens.colorPaletteMarigoldBackground1,
  },
  cardTotal: {
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
    fontWeight: tokens.fontWeightBold,
    fontVariantNumeric: 'tabular-nums',
  },
  checked: {
    backgroundColor: tokens.colorSubtleBackgroundSelected,
    color: tokens.colorNeutralForeground2BrandSelected,
  },
});

export function RollRow({
  roll,
  selected = false,
  menuOpen,
  label,
  quickAction,
  onClick,
  onMenu,
  total,
  expanded,
  children,
}: {
  roll: SavedRoll;
  selected?: boolean;
  menuOpen: boolean;
  label: string;
  quickAction: { label: string; icon: ReactElement; onClick: () => void };
  onClick: () => void;
  onMenu: (position: ContextMenuPosition) => void;
  total?: number | null;
  expanded?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const name = roll.label || roll.formula;
  return (
    <li
      className={mergeClasses(
        classes.item,
        expanded && classes.open,
        selected && classes.selected,
        menuOpen && classes.shown,
      )}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      <div className={classes.row}>
        <button
          type="button"
          className={classes.main}
          aria-label={label}
          aria-expanded={expanded}
          title={roll.label ? `${roll.label}: ${roll.formula}` : roll.formula}
          onClick={onClick}
        >
          {total !== undefined && !expanded && (
            <span className={classes.total}>{total ?? '–'}</span>
          )}
          <span className={mergeClasses(classes.name, expanded && classes.strong)}>{name}</span>
        </button>
        {roll.label && !expanded && (
          <code
            data-roll-formula=""
            className={mergeClasses(classes.formula, total !== undefined && classes.wideOnly)}
          >
            {roll.formula}
          </code>
        )}
        <span
          className={classes.actions}
          data-roll-actions=""
        >
          <IconAction {...quickAction} />
          <Tooltip
            content={t('dice.more', { name })}
            relationship="label"
          >
            <Button
              className={mergeClasses(menuOpen && classes.checked)}
              appearance="subtle"
              size="small"
              icon={<MoreHorizontalRegular />}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={(event) => {
                const { left, bottom } = event.currentTarget.getBoundingClientRect();
                onMenu({ x: left, y: bottom });
              }}
            />
          </Tooltip>
        </span>
      </div>
      {children}
    </li>
  );
}

export function RollDetails({ roll, newest }: { roll: RecentRoll; newest: boolean }) {
  const { t } = useTranslation();
  const classes = useStyles();
  return (
    <div
      className={classes.details}
      role={newest ? 'status' : undefined}
      aria-label={newest ? t('dice.lastRoll') : undefined}
    >
      <div className={classes.text}>
        {roll.label && <code className={classes.cardFormula}>{roll.formula}</code>}
        {roll.dice && (
          <span className={classes.faces}>
            {roll.dice.map((value, index) => (
              <span
                key={index}
                className={mergeClasses(
                  classes.face,
                  roll.exploded?.includes(index) && classes.exploded,
                  roll.dropped?.includes(index) && classes.dropped,
                )}
              >
                {value}
              </span>
            ))}
          </span>
        )}
      </div>
      {roll.whisper && (
        <LockClosedRegular
          className={classes.lock}
          aria-label={t('dice.seenByGm')}
        />
      )}
      <span className={classes.cardTotal}>{roll.total ?? '–'}</span>
    </div>
  );
}
