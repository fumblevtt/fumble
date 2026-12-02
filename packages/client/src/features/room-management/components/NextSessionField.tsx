import { formatDaysAway, getNextGameInfo } from '@client/utils/nextGame';
import { useCalendarProps } from '@client/hooks/useCalendarProps';
import { Calendar } from '@fluentui/react-calendar-compat';
import {
  Body1,
  Button,
  Caption1,
  makeStyles,
  mergeClasses,
  Subtitle2,
  tokens,
} from '@fluentui/react-components';
import { CalendarCancel20Regular } from '@fluentui/react-icons';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const WEEK_DAYS = 7;
const QUICK_WEEKS = [1, 2, 4] as const;

const useStyles = makeStyles({
  // The calendar, and beside it what was picked; stacked where there is no room for both.
  root: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalL,
    minWidth: 0,
  },
  calendar: {
    flex: '0 0 auto',
    padding: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusLarge,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  // Fluent's calendar always selects a day, today when given none: with no session, none shows.
  empty: {
    '& .fui-CalendarDayGrid__daySingleSelected > .fui-CalendarDayGrid__dayButton': {
      backgroundColor: 'transparent',
      border: '1px solid transparent',
    },
  },
  summary: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: tokens.spacingVerticalS,
    flex: '1 1 160px',
    minWidth: 0,
  },
  date: { display: 'block' },
  muted: { display: 'block', color: tokens.colorNeutralForeground3 },
  quick: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS },
  clear: { marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})` },
});

const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/**
 * The room's next session: a date picked from a calendar, or a week or a few later than the
 * session already planned, for weekly and fortnightly tables. null: none planned.
 */
export function NextSessionField({
  value,
  onChange,
}: {
  value: Date | null;
  onChange: (date: Date | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const classes = useStyles();
  const calendarProps = useCalendarProps();
  const [today] = useState(() => new Date());
  const info = value ? getNextGameInfo(value, i18n.resolvedLanguage, today) : null;
  // Counted from the session already planned, else from today.
  const base = value && value >= today ? value : today;

  const calendarRef = useRef<HTMLDivElement>(null);
  // Nor is a day announced as picked. After every render: the calendar sets it on each.
  useLayoutEffect(() => {
    if (value) return;
    for (const cell of calendarRef.current?.querySelectorAll('[aria-selected="true"]') ?? []) {
      cell.setAttribute('aria-selected', 'false');
    }
  });

  const quickLabel = t(base === today ? 'schedule.quickFromToday' : 'schedule.quickFromSession');

  return (
    <div className={classes.root}>
      <div
        ref={calendarRef}
        className={mergeClasses(classes.calendar, !value && classes.empty)}
      >
        <Calendar
          // Without a value the calendar keeps its own last pick: cleared, it starts over.
          key={value ? 'picked' : 'none'}
          {...calendarProps}
          minDate={today}
          value={value ?? undefined}
          onSelectDate={onChange}
          isMonthPickerVisible={false}
          showGoToToday={false}
          highlightSelectedMonth
        />
      </div>
      <div
        className={classes.summary}
        aria-live="polite"
      >
        {info ? (
          <div>
            <Subtitle2 className={classes.date}>{info.longLabel}</Subtitle2>
            <Body1 className={classes.muted}>
              {formatDaysAway(info.daysAway, i18n.resolvedLanguage)}
            </Body1>
          </div>
        ) : (
          <Body1 className={classes.muted}>{t('schedule.none')}</Body1>
        )}
        <Caption1 className={classes.muted}>{quickLabel}</Caption1>
        <div
          className={classes.quick}
          role="group"
          aria-label={quickLabel}
        >
          {QUICK_WEEKS.map((weeks) => (
            <Button
              key={weeks}
              size="small"
              onClick={() => onChange(addDays(base, weeks * WEEK_DAYS))}
            >
              {t('schedule.weeksLater', { count: weeks })}
            </Button>
          ))}
        </div>
        {info && (
          <Button
            className={classes.clear}
            appearance="subtle"
            size="small"
            icon={<CalendarCancel20Regular />}
            onClick={() => onChange(null)}
          >
            {t('schedule.clear')}
          </Button>
        )}
      </div>
    </div>
  );
}
