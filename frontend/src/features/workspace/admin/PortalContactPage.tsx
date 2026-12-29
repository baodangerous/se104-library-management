import * as React from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Card, CardBody, CardHeader } from '../../../components/ui/card';
import { Input, Label } from '../../../components/ui/input';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { portalService } from '../../../services/portalService';
import type { PortalAboutContent, PortalContactInfo, PortalDaySchedule } from '../../../types/portal';

const DAYS = [
  { value: 1, label: 'Thứ 2' }, { value: 2, label: 'Thứ 3' },
  { value: 3, label: 'Thứ 4' }, { value: 4, label: 'Thứ 5' },
  { value: 5, label: 'Thứ 6' }, { value: 6, label: 'Thứ 7' },
  { value: 0, label: 'Chủ nhật' },
];
const DEFAULT_SCHEDULE: PortalDaySchedule[] = DAYS.map(({ value }) => ({
  dayOfWeek: value,
  isOpen: value !== 0,
  startTime: value === 6 ? '08:00' : '07:30',
  endTime: value === 6 ? '16:00' : '18:00',
}));
const EMPTY_CONTACT: PortalContactInfo = {
  hotline: '', emailAddress: '', physicalAddress: '', weeklySchedule: DEFAULT_SCHEDULE,
  aboutPage: {
    eyebrow: 'Welcome to UIT',
    title: 'Thư viện UIT',
    description: 'Như thấu kính phóng đại giúp nhìn rõ từng chi tiết tri thức, Thư viện UIT kết nối sinh viên với không gian đọc hiện đại, phòng thảo luận nhóm tiện nghi và hệ thống học liệu chuyên sâu về Công nghệ Thông tin, Trí tuệ Nhân tạo, An toàn Thông tin và Thiết kế Vi mạch.',
    quote: 'Từ khuôn viên xanh UIT đến kho tàng tri thức mở - mỗi lần tra cứu là một góc nhìn mới.',
    bannerImageUrl: '/resources/library/welcome-uit-lens.jpg',
  },
};
type SpecialHours = { enabled: boolean; closed: boolean; startTime: string; endTime: string };

export function PortalContactPage() {
  const [form, setForm] = React.useState<PortalContactInfo>(EMPTY_CONTACT);
  const [commonDays, setCommonDays] = React.useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [commonStart, setCommonStart] = React.useState('07:30');
  const [commonEnd, setCommonEnd] = React.useState('18:00');
  const [specialEnabled, setSpecialEnabled] = React.useState(false);
  const [specialHours, setSpecialHours] = React.useState<Record<number, SpecialHours>>({});
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    void portalService.getPortalContactInfo()
      .then((contact) => {
        if (!active) return;
        const schedule = contact.weeklySchedule?.length === 7 ? contact.weeklySchedule : DEFAULT_SCHEDULE;
        const firstOpen = schedule.find((day) => day.isOpen) ?? DEFAULT_SCHEDULE[0];
        const matchingDays = schedule.filter((day) => day.isOpen && day.startTime === firstOpen.startTime && day.endTime === firstOpen.endTime).map((day) => day.dayOfWeek);
        const differences: Record<number, SpecialHours> = {};
        for (const day of schedule) {
          if (!matchingDays.includes(day.dayOfWeek)) {
            differences[day.dayOfWeek] = {
              enabled: true,
              closed: !day.isOpen,
              startTime: day.isOpen ? day.startTime : firstOpen.startTime,
              endTime: day.isOpen ? day.endTime : firstOpen.endTime,
            };
          }
        }
        setForm({ ...contact, weeklySchedule: schedule });
        setCommonDays(matchingDays);
        setCommonStart(firstOpen.startTime);
        setCommonEnd(firstOpen.endTime);
        setSpecialHours(differences);
        setSpecialEnabled(Object.keys(differences).length > 0);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : 'Không tải được thông tin website.'))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function buildSchedule(): PortalDaySchedule[] {
    return DAYS.map(({ value }) => {
      const special = specialHours[value];
      if (specialEnabled && special?.enabled) {
        return { dayOfWeek: value, isOpen: !special.closed, startTime: special.closed ? '' : special.startTime, endTime: special.closed ? '' : special.endTime };
      }
      return commonDays.includes(value)
        ? { dayOfWeek: value, isOpen: true, startTime: commonStart, endTime: commonEnd }
        : { dayOfWeek: value, isOpen: false, startTime: '', endTime: '' };
    });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const saved = await portalService.savePortalContactInfo({ ...form, weeklySchedule: buildSchedule() });
      setForm(saved);
      toast.success('Đã cập nhật nội dung website.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không lưu được thông tin website.');
    } finally {
      setSaving(false);
    }
  }

  function update<K extends keyof PortalContactInfo>(key: K, value: PortalContactInfo[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateAbout<K extends keyof PortalAboutContent>(key: K, value: PortalAboutContent[K]) {
    setForm((current) => ({ ...current, aboutPage: { ...current.aboutPage, [key]: value } }));
  }

  function toggleCommonDay(day: number) {
    setCommonDays((current) => current.includes(day) ? current.filter((value) => value !== day) : [...current, day]);
  }

  function setSpecial(day: number, patch: Partial<SpecialHours>) {
    setSpecialHours((current) => ({
      ...current,
      [day]: {
        ...(current[day] ?? { enabled: false, closed: false, startTime: commonStart, endTime: commonEnd }),
        ...patch,
      },
    }));
  }

  return (
    <div className="space-y-6">
      <WorkspacePageHeader
        eyebrow="Nội dung website"
        title="Thông tin website"
      />
      <Card>
        <CardHeader title="Nội dung trang Giới thiệu" />
        <CardBody>
          <form onSubmit={save} className="max-w-4xl space-y-6">
            <section className="space-y-4 rounded-xl border border-slate-200 p-4 sm:p-5">
              <h3 className="text-sm font-semibold text-slate-900">Banner giới thiệu</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="about-eyebrow">Nhãn phía trên tiêu đề</Label>
                  <Input id="about-eyebrow" maxLength={80} value={form.aboutPage.eyebrow} disabled={loading || saving} onChange={(event) => updateAbout('eyebrow', event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="about-title">Tiêu đề</Label>
                  <Input id="about-title" required maxLength={120} value={form.aboutPage.title} disabled={loading || saving} onChange={(event) => updateAbout('title', event.target.value)} />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="about-description">Nội dung giới thiệu</Label>
                  <textarea id="about-description" required maxLength={1200} rows={4} value={form.aboutPage.description} disabled={loading || saving} onChange={(event) => updateAbout('description', event.target.value)} className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#1556d6] focus:ring-2 focus:ring-[#1556d6]/15 disabled:bg-slate-50" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="about-quote">Câu trích dẫn</Label>
                  <Input id="about-quote" maxLength={500} value={form.aboutPage.quote} disabled={loading || saving} onChange={(event) => updateAbout('quote', event.target.value)} />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="about-banner-image">Đường dẫn ảnh banner</Label>
                  <Input id="about-banner-image" maxLength={1000} placeholder="/resources/library/banner.jpg hoặc https://..." value={form.aboutPage.bannerImageUrl} disabled={loading || saving} onChange={(event) => updateAbout('bannerImageUrl', event.target.value)} />
                </div>
              </div>
              {form.aboutPage.bannerImageUrl.trim() ? (
                <img src={form.aboutPage.bannerImageUrl} alt="Xem trước banner giới thiệu" className="max-h-56 w-full rounded-lg border border-slate-200 object-cover" />
              ) : null}
            </section>

            <section className="space-y-4 rounded-xl border border-slate-200 p-4 sm:p-5">
              <h3 className="text-sm font-semibold text-slate-900">Thông tin liên hệ và giờ phục vụ</h3>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="portal-hotline">Số điện thoại</Label>
                <Input id="portal-hotline" required maxLength={80} value={form.hotline} disabled={loading || saving} onChange={(event) => update('hotline', event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="portal-email">Email liên hệ</Label>
                <Input id="portal-email" type="email" required maxLength={254} value={form.emailAddress} disabled={loading || saving} onChange={(event) => update('emailAddress', event.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="portal-address">Địa chỉ</Label>
                <Input id="portal-address" required maxLength={300} value={form.physicalAddress} disabled={loading || saving} onChange={(event) => update('physicalAddress', event.target.value)} />
              </div>
            </div>

            <section className="space-y-4 rounded-xl border border-slate-200 p-4 sm:p-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Giờ phục vụ chung</h3>
                <p className="mt-1 text-xs text-slate-500">Chọn những ngày dùng cùng một khung giờ bắt đầu và kết thúc.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-[1fr_180px_180px] sm:items-end">
                <div className="space-y-2">
                  <Label>Ngày áp dụng</Label>
                  <div className="flex flex-wrap gap-2">
                    {DAYS.map((day) => <label key={day.value} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-700">
                      <input type="checkbox" checked={commonDays.includes(day.value)} onChange={() => toggleCommonDay(day.value)} disabled={loading || saving} />{day.label}
                    </label>)}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="common-start">Giờ bắt đầu</Label>
                  <Input id="common-start" type="time" required={commonDays.length > 0} value={commonStart} disabled={loading || saving || commonDays.length === 0} onChange={(event) => setCommonStart(event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="common-end">Giờ kết thúc</Label>
                  <Input id="common-end" type="time" required={commonDays.length > 0} value={commonEnd} disabled={loading || saving || commonDays.length === 0} onChange={(event) => setCommonEnd(event.target.value)} />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                  <input type="checkbox" checked={specialEnabled} onChange={(event) => setSpecialEnabled(event.target.checked)} disabled={loading || saving} />
                  Có ngày nào có thời gian đặc biệt không?
                </label>
                {specialEnabled ? <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {DAYS.map((day) => {
                    const special = specialHours[day.value] || { enabled: false, closed: false, startTime: commonStart, endTime: commonEnd };
                    return <div key={day.value} className="grid gap-3 p-3 sm:grid-cols-[140px_1fr_160px_160px] sm:items-center">
                      <label className="inline-flex items-center gap-2 text-sm text-slate-800"><input type="checkbox" checked={special.enabled} onChange={(event) => setSpecial(day.value, { enabled: event.target.checked })} disabled={loading || saving} />{day.label}</label>
                      {special.enabled ? <>
                        <label className="inline-flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={special.closed} onChange={(event) => setSpecial(day.value, { closed: event.target.checked })} disabled={loading || saving} />Nghỉ ngày này</label>
                        <Input aria-label={`${day.label} giờ bắt đầu riêng`} type="time" required={!special.closed} value={special.startTime} disabled={loading || saving || special.closed} onChange={(event) => setSpecial(day.value, { startTime: event.target.value })} />
                        <Input aria-label={`${day.label} giờ kết thúc riêng`} type="time" required={!special.closed} value={special.endTime} disabled={loading || saving || special.closed} onChange={(event) => setSpecial(day.value, { endTime: event.target.value })} />
                      </> : <p className="text-xs text-slate-400 sm:col-span-3">Dùng giờ chung hoặc nghỉ theo lựa chọn ở trên</p>}
                    </div>;
                  })}
                </div> : null}
              </div>
            </section>
            </section>

            <div className="flex justify-end border-t border-slate-100 pt-4">
              <Button type="submit" disabled={loading || saving} className="gap-2">
                <Save className="h-4 w-4" />{saving ? 'Đang lưu...' : 'Lưu thông tin'}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
