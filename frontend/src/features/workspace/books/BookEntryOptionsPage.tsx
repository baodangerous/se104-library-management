import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Card, CardBody, CardHeader } from '../../../components/ui/card';
import { FieldLabel, SelectInput, TextInput } from '../../../components/ui/input';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { bookService, type BookEntryOptionKind } from '../../../services/bookService';
import type { UserRole } from '../../../types/library';

const OPTION_TYPES: Array<{ kind: BookEntryOptionKind; label: string }> = [
  { kind: 'publisher', label: 'Nhà xuất bản' },
  { kind: 'language', label: 'Ngôn ngữ' },
  { kind: 'source', label: 'Nguồn tài liệu' },
  { kind: 'subject', label: 'Chủ đề' },
];

export function BookEntryOptionsPage({ role }: { role: UserRole }) {
  const [kind, setKind] = React.useState<BookEntryOptionKind>('publisher');
  const [value, setValue] = React.useState('');
  const [options, setOptions] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try { setOptions(await bookService.listEntryOptions(kind)); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Không thể tải danh mục gợi ý.'); }
    finally { setLoading(false); }
  }, [kind]);
  React.useEffect(() => { void load(); }, [load]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const clean = value.trim();
    if (!clean) return;
    try {
      setSaving(true);
      await bookService.addEntryOption(kind, clean);
      setValue('');
      toast.success('Đã thêm lựa chọn gợi ý.');
      await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Không thể thêm lựa chọn.'); }
    finally { setSaving(false); }
  }

  async function remove(option: string) {
    if (!window.confirm(`Xóa “${option}” khỏi danh sách gợi ý?`)) return;
    try {
      await bookService.removeEntryOption(kind, option);
      toast.success('Đã xóa lựa chọn gợi ý.');
      await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Không thể xóa lựa chọn.'); }
  }

  return (
    <div className="space-y-6">
      <WorkspacePageHeader eyebrow="Kho sách" title="Danh mục gợi ý nhập sách" description="Quản lý các lựa chọn gợi ý khi tiếp nhận sách. Thể loại được quản lý ở mục Quản lý thể loại; tác giả ở tab Tác giả." />
      <Card>
        <CardHeader title="Danh sách lựa chọn" description="Các lựa chọn đã thêm sẽ xuất hiện trong gợi ý ở form tiếp nhận sách." />
        <CardBody className="space-y-5">
          <form onSubmit={add} className="grid gap-3 sm:grid-cols-[220px_1fr_auto] sm:items-end">
            <div><FieldLabel htmlFor="book-option-kind">Loại danh mục</FieldLabel><SelectInput id="book-option-kind" value={kind} onChange={(event) => setKind(event.target.value as BookEntryOptionKind)}>{OPTION_TYPES.map((item) => <option key={item.kind} value={item.kind}>{item.label}</option>)}</SelectInput></div>
            <div><FieldLabel htmlFor="book-option-value">Giá trị</FieldLabel><TextInput id="book-option-value" value={value} onChange={(event) => setValue(event.target.value)} placeholder={`Nhập ${OPTION_TYPES.find((item) => item.kind === kind)?.label.toLocaleLowerCase()}`} maxLength={160} required /></div>
            <Button type="submit" disabled={saving}><Plus className="h-4 w-4" />{saving ? 'Đang thêm…' : 'Thêm gợi ý'}</Button>
          </form>
          {loading ? <p className="py-5 text-center text-sm text-slate-500">Đang tải danh sách…</p> : options.length === 0 ? <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">Chưa có lựa chọn. Thêm giá trị đầu tiên ở trên.</p> : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {options.map((option, index) => <div key={`${option}-${index}`} className="flex items-center justify-between gap-3 px-4 py-3"><span className="text-sm text-slate-800">{option}</span>{role === 'ADMIN' ? <Button type="button" variant="ghost" size="icon" aria-label={`Xóa ${option}`} onClick={() => void remove(option)}><Trash2 className="h-4 w-4 text-rose-600" /></Button> : null}</div>)}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
