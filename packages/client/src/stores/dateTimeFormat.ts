import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const DATE_FORMATS = ['dd-mm-yyyy', 'yyyy-mm-dd', 'mm-dd-yyyy'] as const;
export const TIME_FORMATS = ['24h', '12h'] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];
export type TimeFormat = (typeof TIME_FORMATS)[number];

type DateTimeFormat = { dateFormat: DateFormat; timeFormat: TimeFormat };

export const useDateTimeFormatStore = create<
  DateTimeFormat & { setFormat: (format: Partial<DateTimeFormat>) => void }
>()(
  persist(
    (set) => ({
      dateFormat: 'yyyy-mm-dd',
      timeFormat: '24h',
      setFormat: (format) => set(format),
    }),
    { name: 'DATE_TIME_FORMAT' },
  ),
);

const pad = (value: number) => String(value).padStart(2, '0');

export function formatDate(at: number, dateFormat: DateFormat): string {
  const date = new Date(at);
  return dateFormat
    .replace('dd', pad(date.getDate()))
    .replace('mm', pad(date.getMonth() + 1))
    .replace('yyyy', String(date.getFullYear()));
}

export const formatTime = (at: number, timeFormat: TimeFormat, seconds = true): string =>
  new Date(at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds && { second: '2-digit' }),
    hour12: timeFormat === '12h',
  });
