import { DoorOpen } from 'lucide-react';
import type { AuthUser } from '../../types/library';
import { RoomBookingPanel } from './RoomBookingPanel';

interface ServicesPageProps {
  user: AuthUser | null;
}

export function ServicesPage({ user }: ServicesPageProps) {
  return <div className="space-y-6">
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-[#0054A6]"><DoorOpen className="h-5 w-5" /></span>
      <div><h1 className="text-xl font-bold text-slate-900">Đặt phòng học nhóm</h1><p className="mt-1 text-sm text-slate-500">Xem lịch trống và gửi yêu cầu đặt phòng học nhóm.</p></div>
    </div>
    {user && (user.VaiTro !== 'READER' || (user.MaDocGia && user.hasActiveCard !== false))
      ? <RoomBookingPanel user={user} />
      : <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm">Đặt phòng cần thẻ độc giả còn hiệu lực.{' '}<a className="font-semibold text-blue-700 underline" href={user ? '#/staff/reader-portal' : '#/login'}>{user ? 'Xem thẻ độc giả' : 'Đăng nhập'}</a></p>}
  </div>;
}
