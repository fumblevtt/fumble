import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { DiceIcon, type DiceIconName } from './DiceIcon';
import { Panel, PanelHeader } from '@client/components/Explorer/Explorer';
import i18n from '@client/lib/i18n';
import { useRollModeStore } from '@client/stores/rollMode';
import type { Roll } from '@fumblevtt/sdk';
import { WebsocketEvents } from '@fumblevtt/shared';
import {
  Button,
  Caption1,
  CounterBadge,
  Field,
  Input,
  InteractionTag,
  InteractionTagPrimary,
  InteractionTagSecondary,
  makeStyles,
  SpinButton,
  Switch,
  TagGroup,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { ArrowResetRegular } from '@fluentui/react-icons';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRecentRolls } from '../stores/recentRolls';
import { addDie, DICE, type Die, parsePool, setModifier } from '../utils/formula';

const useStyles = makeStyles({
  body: {
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    minHeight: 0,
    overflowY: 'auto',
    padding: `0 ${tokens.spacingHorizontalS} ${tokens.spacingVerticalM} 20px`,
  },
  dice: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: tokens.spacingHorizontalS,
  },
  die: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '2px',
    height: '64px',
    minWidth: 0,
    paddingTop: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
  },
  dieIcon: { fontSize: '28px' },
  count: { position: 'absolute', top: '4px', right: '4px' },
  row: { display: 'flex', gap: tokens.spacingHorizontalS, alignItems: 'end' },
  grow: { flex: 1, minWidth: 0 },
  formulaInput: { minWidth: 0 },
  recent: { flexWrap: 'wrap', rowGap: tokens.spacingVerticalXS },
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

function useRoll() {
  const { socket } = useRoomSocket();
  return useMutation({
    mutationFn: ({ formula, label }: { formula: string; label: string }) =>
      new Promise<Roll>((resolve, reject) => {
        const { whisper } = useRollModeStore.getState();
        socket
          .timeout(10_000)
          .emit(WebsocketEvents.ROLL, { formula, label, whisper }, (timeout, result) => {
            if (timeout) reject(new Error(i18n.t('dice.timeout')));
            else if ('error' in result) reject(new Error(result.error));
            else resolve(result);
          });
      }),
  });
}

export function DicePanel() {
  const { t } = useTranslation();
  const classes = useStyles();
  const [formula, setFormula] = useState('');
  const [label, setLabel] = useState('');
  const whisper = useRollModeStore((state) => state.whisper);
  const setWhisper = useRollModeStore((state) => state.setWhisper);
  const recent = useRecentRolls((state) => state.formulas);
  const remember = useRecentRolls((state) => state.remember);
  const forget = useRecentRolls((state) => state.forget);
  const roll = useRoll();
  const pool = parsePool(formula);

  const rollFormula = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    roll.mutate(
      { formula: trimmed, label: label.trim() || trimmed },
      { onSuccess: () => remember(trimmed) },
    );
  };

  return (
    <Panel
      role="group"
      aria-label={t('dice.panelLabel')}
    >
      <PanelHeader title={t('dice.title')} />
      <div className={classes.body}>
        <div className={classes.dice}>
          {DICE.map((die) => {
            const count = pool?.dice[die] ?? 0;
            return (
              <Tooltip
                key={die}
                content={t('dice.addDie', { die })}
                relationship="description"
              >
                <Button
                  className={classes.die}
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
                  {count > 0 && (
                    <CounterBadge
                      className={classes.count}
                      count={count}
                      size="small"
                    />
                  )}
                </Button>
              </Tooltip>
            );
          })}
          <Field label={t('dice.modifier')}>
            <SpinButton
              value={pool?.modifier ?? 0}
              disabled={!pool}
              onChange={(_, data) => {
                const value = data.value ?? Number(data.displayValue);
                if (Number.isFinite(value)) setFormula(setModifier(formula, value));
              }}
            />
          </Field>
        </div>

        <form
          className={classes.row}
          onSubmit={(event) => {
            event.preventDefault();
            rollFormula(formula);
          }}
        >
          <Field
            className={classes.grow}
            label={t('dice.formula')}
          >
            <Input
              className={classes.formulaInput}
              value={formula}
              placeholder={t('dice.formulaPlaceholder')}
              onChange={(_, data) => setFormula(data.value)}
              contentAfter={
                formula || label ? (
                  <Tooltip
                    content={t('dice.reset')}
                    relationship="label"
                  >
                    <Button
                      appearance="transparent"
                      size="small"
                      icon={<ArrowResetRegular />}
                      onClick={() => {
                        setFormula('');
                        setLabel('');
                      }}
                    />
                  </Tooltip>
                ) : undefined
              }
            />
          </Field>
          <Button
            type="submit"
            appearance="primary"
            disabled={!formula.trim() || roll.isPending}
          >
            {t('dice.roll')}
          </Button>
        </form>

        <Field label={t('dice.for')}>
          <Input
            value={label}
            placeholder={t('dice.forPlaceholder')}
            onChange={(_, data) => setLabel(data.value)}
          />
        </Field>

        {recent.length > 0 && (
          <Field label={t('dice.again')}>
            <TagGroup
              className={classes.recent}
              size="small"
              disabled={roll.isPending}
              onDismiss={(_, data) => forget(String(data.value))}
            >
              {recent.map((previous) => (
                <InteractionTag
                  key={previous}
                  value={previous}
                >
                  <InteractionTagPrimary
                    hasSecondaryAction
                    onClick={() => rollFormula(previous)}
                  >
                    {previous}
                  </InteractionTagPrimary>
                  <InteractionTagSecondary aria-label={t('dice.forget', { formula: previous })} />
                </InteractionTag>
              ))}
            </TagGroup>
          </Field>
        )}

        <Switch
          label={whisper ? t('dice.toGm') : t('dice.toEveryone')}
          checked={whisper}
          onChange={(_, data) => setWhisper(data.checked)}
        />

        {roll.isError && <Caption1>{roll.error.message}</Caption1>}
      </div>
    </Panel>
  );
}
