import * as React from 'react';
import { Clock } from 'lucide-react';
import type { PortalDaySchedule } from '../../types/portal';
import { cn } from '../../lib/utils';

interface LibraryStatus {
  isOpen: boolean;
  timeStr: string;
  dayLabel: string;
  statusText: string;
  countdownText: string;
}

const DAY_NAMES = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const DEFAULT_SCHEDULE: PortalDaySchedule[] = [
  ...[1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, isOpen: true, startTime: '07:30', endTime: '18:00' })),
  { dayOfWeek: 6, isOpen: true, startTime: '08:00', endTime: '16:00' },
  { dayOfWeek: 0, isOpen: false, startTime: '', endTime: '' },
];

function getVietnamNow(): Date {
  const now = new Date();
  const vnString = now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' });
  return new Date(vnString);
}

function formatDuration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h <= 0) return `${m} phút`;
  return m > 0 ? `${h}g ${m}p` : `${h} giờ`;
}

function toMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function computeLibraryStatus(now: Date, schedule: PortalDaySchedule[]): LibraryStatus {
  const day = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  const pad = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  const today = schedule.find((item) => item.dayOfWeek === day);
  if (today?.isOpen) {
    const open = toMinutes(today.startTime);
    const close = toMinutes(today.endTime);
    if (mins >= open && mins < close) {
      return { isOpen: true, timeStr, dayLabel: DAY_NAMES[day], statusText: 'Đang mở cửa', countdownText: `Đóng sau ${formatDuration(close - mins)}` };
    }
    if (mins < open) {
      return { isOpen: false, timeStr, dayLabel: DAY_NAMES[day], statusText: 'Chưa mở cửa', countdownText: `Mở sau ${formatDuration(open - mins)} (${today.startTime})` };
    }
  }

  for (let offset = 1; offset <= 7; offset += 1) {
    const nextDay = (day + offset) % 7;
    const next = schedule.find((item) => item.dayOfWeek === nextDay && item.isOpen);
    if (!next) continue;
    const label = offset === 1 ? 'ngày mai' : DAY_NAMES[nextDay];
    const closedToday = today?.isOpen ? 'Đã đóng cửa' : `Nghỉ ${DAY_NAMES[day]}`;
    return { isOpen: false, timeStr, dayLabel: DAY_NAMES[day], statusText: closedToday, countdownText: `Mở lại ${label} lúc ${next.startTime}` };
  }
  return { isOpen: false, timeStr, dayLabel: DAY_NAMES[day], statusText: 'Đã đóng cửa', countdownText: 'Chưa có lịch mở cửa' };
}

function formatSchedule(schedule: PortalDaySchedule[]): string {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const labels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const byDay = new Map(schedule.map((item) => [item.dayOfWeek, item]));
  const describe = (day: number) => {
    const item = byDay.get(day);
    return item?.isOpen ? `${item.startTime}–${item.endTime}` : 'Nghỉ';
  };
  const groups: string[] = [];
  for (let index = 0; index < order.length;) {
    const start = index;
    const value = describe(order[index]);
    while (index + 1 < order.length && describe(order[index + 1]) === value) index += 1;
    groups.push(`${labels[order[start]]}${index === start ? '' : `–${labels[order[index]]}`}: ${value}`);
    index += 1;
  }
  return groups.join(' | ');
}

export function LiveLibraryHours({ variant = 'footer', schedule }: { variant?: 'footer' | 'card'; schedule?: PortalDaySchedule[] }) {
  const activeSchedule = schedule?.length === 7 ? schedule : DEFAULT_SCHEDULE;
  const [status, setStatus] = React.useState<LibraryStatus>(() => computeLibraryStatus(getVietnamNow(), activeSchedule));

  React.useEffect(() => {
    const timer = window.setInterval(() => setStatus(computeLibraryStatus(getVietnamNow(), activeSchedule)), 1000);
    return () => window.clearInterval(timer);
  }, [activeSchedule]);

  if (variant === 'card') {
    return (
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#1556d6]/20 bg-gradient-to-r from-[#082d62] via-[#0a3975] to-[#1556d6] p-4 text-white shadow-sm sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
            <span className={cn('h-3 w-3 rounded-full', status.isOpen ? 'animate-pulse bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.9)]' : 'bg-amber-300')} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold sm:text-base">{status.statusText}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-blue-100">{status.countdownText}</p>
            <p className="mt-1 text-[10px] font-medium uppercase tracking-wider text-white/65">{status.dayLabel} · giờ Việt Nam</p>
          </div>
        </div>
        <div className="shrink-0 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-center backdrop-blur-sm sm:px-4">
          <span className="block text-[9px] font-semibold uppercase tracking-[0.14em] text-blue-100">Giờ hiện tại</span>
          <span className="mt-0.5 block font-mono text-lg font-bold tabular-nums sm:text-xl">{status.timeStr}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <p className="flex items-start gap-2 text-slate-300">
        <Clock className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <span>{formatSchedule(activeSchedule)}</span>
      </p>
      <div className="inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-800/90 border border-slate-700 text-[11px]">
        <span className={cn('w-2 h-2 rounded-full shrink-0', status.isOpen ? 'bg-[#5be0a3] animate-pulse' : 'bg-amber-400')} />
        <span className={status.isOpen ? 'font-bold text-[#5be0a3]' : 'font-bold text-amber-300'}>{status.statusText}</span>
        <span className="text-slate-400">·</span>
        <span className="text-slate-300">{status.countdownText}</span>
        <span className="font-mono text-sky-300 font-bold">{status.timeStr}</span>
      </div>
    </div>
  );
}
