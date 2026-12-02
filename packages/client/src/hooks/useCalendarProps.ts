import {
  type CalendarStrings,
  type DateFormatting,
  DayOfWeek,
  defaultCalendarStrings,
} from '@fluentui/react-calendar-compat';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

function names(language: string, unit: 'month' | 'day', style: 'long' | 'short' | 'narrow') {
  const format = new Intl.DateTimeFormat(
    language,
    unit === 'month' ? { month: style } : { weekday: style },
  );
  // 2023-01-01 was a Sunday.
  return Array.from({ length: unit === 'month' ? 12 : 7 }, (_, index) =>
    format.format(unit === 'month' ? new Date(2023, index, 1) : new Date(2023, 0, 1 + index)),
  );
}

export function useCalendarProps() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? 'en-US';

  return useMemo(() => {
    const strings: CalendarStrings = {
      ...defaultCalendarStrings,
      months: names(language, 'month', 'long'),
      shortMonths: names(language, 'month', 'short'),
      days: names(language, 'day', 'long'),
      shortDays: names(language, 'day', 'narrow'),
      goToToday: t('calendar.goToToday'),
      prevMonthAriaLabel: t('calendar.prevMonth'),
      nextMonthAriaLabel: t('calendar.nextMonth'),
      prevYearAriaLabel: t('calendar.prevYear'),
      nextYearAriaLabel: t('calendar.nextYear'),
      prevYearRangeAriaLabel: t('calendar.prevYearRange'),
      nextYearRangeAriaLabel: t('calendar.nextYearRange'),
      closeButtonAriaLabel: t('common.close'),
      // Fluent fills in {0} itself.
      weekNumberFormatString: t('calendar.weekNumber'),
      selectedDateFormatString: t('calendar.selectedDate'),
      todayDateFormatString: t('calendar.today'),
      monthPickerHeaderAriaLabel: t('calendar.changeYear'),
      yearPickerHeaderAriaLabel: t('calendar.changeMonth'),
      dayMarkedAriaLabel: t('calendar.marked'),
    };
    const dateTimeFormatter: DateFormatting = {
      formatDay: (date) => date.getDate().toString(),
      formatMonth: (date) => strings.months[date.getMonth()],
      formatYear: (date) => date.getFullYear().toString(),
      formatMonthDayYear: (date) =>
        date.toLocaleDateString(language, { day: 'numeric', month: 'long', year: 'numeric' }),
      formatMonthYear: (date) =>
        date.toLocaleDateString(language, { month: 'long', year: 'numeric' }),
    };
    const firstDayOfWeek = language.startsWith('de') ? DayOfWeek.Monday : DayOfWeek.Sunday;
    return { strings, dateTimeFormatter, firstDayOfWeek };
  }, [t, language]);
}
