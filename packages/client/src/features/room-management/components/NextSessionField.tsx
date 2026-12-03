import { formatDaysAway, getNextGameInfo } from '@client/utils/nextGame';
import { useCalendarProps } from '@client/hooks/useCalendarProps';
import { Calendar } from '@fluentui/react-calendar-compat';
import {
  Body1,
  Button,
  makeStyles,
  mergeClasses,
  Subtitle2,
  tokens,
} from '@fluentui/react-components';
import { CalendarCancel20Regular } from '@fluentui/react-icons';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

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
  clear: { marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})` },
});

/** The room's next session, picked from a calendar. null: none planned. */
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

  const calendarRef = useRef<HTMLDivElement>(null);
  // Nor is a day announced as picked. After every render: the calendar sets it on each.
  useLayoutEffect(() => {
    if (value) return;
    for (const cell of calendarRef.current?.querySelectorAll('[aria-selected="true"]') ?? []) {
      cell.setAttribute('aria-selected', 'false');
    }
  });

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
          showGoToToday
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
