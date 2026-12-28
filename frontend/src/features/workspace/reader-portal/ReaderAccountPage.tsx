import * as React from 'react';
import { KeyRound, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Card, CardBody, CardHeader } from '../../../components/ui/card';
import { FieldLabel, TextInput } from '../../../components/ui/input';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { authService, type PersonalProfile } from '../../../services/authService';
import { ChangePasswordModal } from '../ChangePasswordModal';

export function ReaderAccountPage() {
  const [profile, setProfile] = React.useState<PersonalProfile | null>(null);
  const [name, setName] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [passwordOpen, setPasswordOpen] = React.useState(false);

  React.useEffect(() => {
    authService.getPersonalProfile()
      .then((result) => {
        setProfile(result);
        setName(result.HoTen);
        setAddress(result.DiaChi || '');
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : 'Không tải được thông tin tài khoản.'))
      .finally(() => setLoading(false));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await authService.updatePersonalProfile({ HoTen: name.trim(), ...(profile?.MaDocGia ? { DiaChi: address.trim() } : {}) });
      setProfile((current) => current ? { ...current, HoTen: result.HoTen, DiaChi: address.trim() || null } : current);
      toast.success('Đã cập nhật thông tin cá nhân.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật thông tin cá nhân.');
    } finally {
      setSaving(false);
    }
  }

  return <div className="space-y-6">
    <WorkspacePageHeader eyebrow="Tài khoản" title="Thông tin cá nhân" description="Xem và cập nhật hồ sơ cá nhân. Bạn có thể đổi mật khẩu từ menu tài khoản trên thanh đầu trang." />
    <Card>
      <CardHeader title="Hồ sơ tài khoản" description="Tên hiển thị được cập nhật đồng bộ với tài khoản đăng nhập." />
      <CardBody>
        {loading ? <p className="text-sm text-slate-500">Đang tải hồ sơ...</p> : profile ? <form onSubmit={save} className="max-w-xl space-y-4">
          <div><FieldLabel htmlFor="reader-profile-name" required>Họ và tên</FieldLabel><TextInput id="reader-profile-name" className="mt-1" required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></div>
          <div><FieldLabel htmlFor="reader-profile-email">Email đăng nhập</FieldLabel><TextInput id="reader-profile-email" className="mt-1" type="email" value={profile.Email} readOnly /></div>
          {profile.MaDocGia && <div><FieldLabel htmlFor="reader-profile-address">Địa chỉ liên hệ</FieldLabel><TextInput id="reader-profile-address" className="mt-1" maxLength={300} value={address} onChange={(event) => setAddress(event.target.value)} /></div>}
          <div className="flex flex-wrap gap-2 pt-2">
            <Button type="submit" disabled={saving} className="gap-1.5"><Save className="h-4 w-4" />{saving ? 'Đang lưu...' : 'Lưu thông tin'}</Button>
            <Button type="button" variant="outline" onClick={() => setPasswordOpen(true)} className="gap-1.5"><KeyRound className="h-4 w-4" />Đổi mật khẩu</Button>
          </div>
        </form> : <p className="text-sm text-slate-500">Không tải được hồ sơ tài khoản.</p>}
      </CardBody>
    </Card>
    <ChangePasswordModal open={passwordOpen} username={profile?.Email || ''} onOpenChange={setPasswordOpen} />
  </div>;
}
