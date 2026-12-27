import { isValidIsoDate } from './dateUtils';

export function vietnamTime(now = Date.now()) {
  return new Date(now + 7 * 3600000).toISOString().slice(0, 16);
}

export function slotKey(slot: string) {
  return slot.replace(/[–—]/g, '-').replace(/\s/g, '');
}

export function slotUnavailable(day: string, slot: string, now = vietnamTime()) {
  if (!isValidIsoDate(day)) return 'Ngày đặt phòng không hợp lệ';
  const [start, end] = slotKey(slot).split('-');
  const weekday = new Date(day + 'T00:00:00Z').getUTCDay();
  if (weekday === 0) return 'Thư viện nghỉ Chủ nhật';
  if (!start || !end || end <= start || end > (weekday === 6 ? '16:00' : '18:00')
      || start < (weekday === 6 ? '08:00' : '07:30')) return 'Ngoài giờ phục vụ';
  if (day + 'T' + start <= now) return 'Khung giờ đã bắt đầu';
  return '';
}
