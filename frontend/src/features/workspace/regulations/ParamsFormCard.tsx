import * as React from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Card, CardBody, CardHeader } from '../../../components/ui/card';
import { ModalDialog } from '../../../components/ui/dialog';
import { Input, Label } from '../../../components/ui/input';
import type { ThamSo } from '../../../types/library';

type ParamKey = keyof Omit<ThamSo, 'MaThamSo'>;

const PARAM_FIELDS: Array<{ key: ParamKey; label: string; unit: string; min: number; step?: number }> = [
  { key: 'TuoiToiThieu', label: 'Tuổi tối thiểu', unit: 'tuổi', min: 1 },
  { key: 'TuoiToiDa', label: 'Tuổi tối đa', unit: 'tuổi', min: 2 },
  { key: 'ThoiHanThe', label: 'Thời hạn thẻ độc giả', unit: 'tháng', min: 1 },
  { key: 'KhoangCachNamXuatBan', label: 'Khoảng cách năm xuất bản tối đa', unit: 'năm', min: 1 },
  { key: 'SoSachMuonToiDa', label: 'Số sách mượn tối đa', unit: 'quyển', min: 1 },
  { key: 'SoNgayMuonToiDa', label: 'Số ngày mượn tối đa', unit: 'ngày', min: 1 },
  { key: 'TienPhatMoiNgay', label: 'Mức phạt quá hạn mỗi ngày', unit: 'VNĐ/ngày', min: 0, step: 500 },
];

interface ParamsFormCardProps {
  params: ThamSo | null;
  saving: boolean;
  onSaveField: (key: ParamKey, value: number, applyToExistingCards?: boolean) => Promise<boolean>;
}

export function ParamsFormCard({ params, saving, onSaveField }: ParamsFormCardProps) {
  const [editingKey, setEditingKey] = React.useState<ParamKey | null>(null);
  const [draft, setDraft] = React.useState('');
  const [pendingSave, setPendingSave] = React.useState<{ key: ParamKey; value: number } | null>(null);
  const [applyCardTermToExisting, setApplyCardTermToExisting] = React.useState(false);

  function beginEdit(key: ParamKey, value: number) {
    setEditingKey(key);
    setDraft(String(value));
  }

  function requestSave(key: ParamKey) {
    const value = Number(draft);
    if (draft === '' || !Number.isFinite(value)) return;
    setApplyCardTermToExisting(false);
    setPendingSave({ key, value });
  }

  async function confirmSave() {
    if (!pendingSave) return;
    if (await onSaveField(pendingSave.key, pendingSave.value, applyCardTermToExisting)) {
      setEditingKey(null);
      setPendingSave(null);
    }
  }

  return (
    <Card>
      <CardHeader title="Tham số hoạt động thư viện" />
      <CardBody>
        {params ? (
          <div className="divide-y divide-slate-100">
            {PARAM_FIELDS.map((field) => {
              const currentValue = Number(params[field.key] ?? 1000);
              const isEditing = editingKey === field.key;
              const inputId = `regulation-${field.key}`;
              return (
                <div key={field.key} className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,0.65fr)_auto] sm:items-center">
                  <Label htmlFor={inputId} className="mb-0 text-sm font-semibold text-slate-800 sm:text-base">
                    {field.label}
                  </Label>
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <Input
                        id={inputId}
                        type="number"
                        min={field.min}
                        step={field.step ?? 1}
                        value={draft}
                        disabled={saving}
                        autoFocus
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            requestSave(field.key);
                          }
                          if (event.key === 'Escape') setEditingKey(null);
                        }}
                      />
                      <span className="shrink-0 text-xs text-slate-500">{field.unit}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 sm:justify-self-start">
                      <span className="flex h-9 min-w-36 items-center rounded-lg border border-slate-300 bg-slate-50 px-3 text-left text-sm font-bold tabular-nums text-[#0a3975]">
                        {currentValue.toLocaleString('vi-VN')}
                      </span>
                      <span className="shrink-0 text-xs text-slate-500">{field.unit}</span>
                    </div>
                  )}
                  <div className="flex justify-end gap-1">
                    {isEditing ? (
                      <>
                        <Button size="sm" onClick={() => requestSave(field.key)} disabled={saving || draft === ''} className="gap-1">
                          <Check className="h-4 w-4" /> Lưu
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Hủy chỉnh sửa" onClick={() => setEditingKey(null)} disabled={saving}>
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => beginEdit(field.key, currentValue)} disabled={saving} className="gap-1.5">
                        <Pencil className="h-3.5 w-3.5" /> Chỉnh sửa
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </CardBody>
      <ModalDialog
        open={Boolean(pendingSave)}
        onOpenChange={(open) => !open && !saving && setPendingSave(null)}
        title="Xác nhận thay đổi quy định"
        description={pendingSave ? `${PARAM_FIELDS.find((field) => field.key === pendingSave.key)?.label}: ${Number(params?.[pendingSave.key] ?? 1000).toLocaleString('vi-VN')} → ${pendingSave.value.toLocaleString('vi-VN')} ${PARAM_FIELDS.find((field) => field.key === pendingSave.key)?.unit}. Thay đổi sẽ được ghi nhận trong lịch sử cấu hình.` : ''}
      >
        {pendingSave?.key === 'ThoiHanThe' && pendingSave.value !== Number(params?.ThoiHanThe) && (
          <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={applyCardTermToExisting}
              onChange={(event) => setApplyCardTermToExisting(event.target.checked)}
              disabled={saving}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0a3975]"
            />
            <span>
              <span className="block font-semibold text-slate-900">Áp dụng cho thẻ cũ</span>
              <span className="mt-0.5 block text-xs text-slate-500">Tính lại ngày hết hạn của các thẻ đang dùng theo thời hạn mới, tính từ ngày lập thẻ.</span>
            </span>
          </label>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setPendingSave(null)} disabled={saving}>Hủy</Button>
          <Button onClick={() => void confirmSave()} disabled={saving}>
            {saving ? 'Đang lưu...' : 'Xác nhận và lưu'}
          </Button>
        </div>
      </ModalDialog>
    </Card>
  );
}
