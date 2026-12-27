import * as React from 'react';
import { BookOpen, ExternalLink, FileText, Globe, KeyRound, ShieldCheck } from 'lucide-react';
import { useLibraryPolicy } from './useLibraryPolicy';

const UIT_EXTERNAL_MODULES = [
  {
    title: 'Kho số & Đề cương môn học UIT',
    desc: 'Truy cập giáo trình điện tử, luận văn và tài liệu theo môn học',
    url: 'https://ir.vnulib.edu.vn/',
  },
  {
    title: 'Mục lục OPAC & Tài nguyên mở',
    desc: 'Tra cứu Hệ thống Thư viện ĐHQG-HCM, Tủ sách suốt đời & Văn hóa Nhật Bản',
    url: 'https://thuvien.uit.edu.vn/page/csdl-nguon-mo',
  },
  {
    title: 'Văn bản Pháp luật & Quy định UIT',
    desc: 'Tra cứu các văn bản và hướng dẫn của thư viện',
    url: 'https://thuvien.uit.edu.vn/page/van-ban-uit',
  },
  {
    title: 'Khôi phục tài khoản OPAC (LDAP)',
    desc: 'Dành riêng cho tài khoản của hệ thống ĐHQG-HCM',
    url: 'https://ldap.vnulib.edu.vn/',
  },
];

export function ServicePoliciesAndTools() {
  const policy = useLibraryPolicy();
  const { params } = policy;
  const [roleType, setRoleType] = React.useState<'SV' | 'CBGV'>('SV');
  const [codeInput, setCodeInput] = React.useState('23520001');

  const cleanCode = codeInput.replace(/\s+/g, '');
  const account13 = cleanCode
    ? roleType === 'SV'
      ? `15000${cleanCode}`
      : `15000000${cleanCode}`
    : '—';

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <ShieldCheck className="h-5 w-5 text-[#0a2b86]" /> Quy định mượn và trả sách
        </h2>
        {params ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <RuleTile title="Hạn mức" value={params.SoSachMuonToiDa + ' quyển'} sub="Tổng số sách được mượn cùng lúc" />
            <RuleTile title="Thời hạn mượn" value={params.SoNgayMuonToiDa + ' ngày'} sub="Tính từ ngày mượn sách" />
            <RuleTile title="Gia hạn sách" value={'Tối đa ' + policy.renewals + ' lần'} sub={'Mỗi lần cộng ' + params.SoNgayMuonToiDa + ' ngày vào hạn trả'} />
            <RuleTile title="Phạt trả trễ" value={policy.fine + ' / ngày'} sub="Tính riêng cho từng quyển quá hạn" />
          </div>
        ) : <p role="status" className="mt-3 text-sm text-slate-600">{policy.status}</p>}
        <p className="mt-4 text-sm leading-6 text-slate-600">
          Xem hạn trả trong <strong>Thẻ &amp; Lịch sử mượn</strong>. Chọn <strong>Gia hạn</strong> khi thẻ còn hiệu lực và sách chưa quá hạn.
        </p>
      </section>

      <section className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-600 shadow-xs sm:p-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-2 text-base font-bold text-slate-900">Đăng ký thẻ độc giả</h2>
          <p>{policy.card}</p>
          {params && <p className="mt-2 font-medium text-[#0a2b86]">Thẻ mới có hiệu lực {params.ThoiHanThe} tháng kể từ ngày cấp.</p>}
        </div>
        <div>
          <h2 className="mb-2 text-base font-bold text-slate-900">Gia hạn thẻ</h2>
          <p>{policy.renewal}</p>
        </div>
      </section>

      {/* 13-digit Account Lookup Tool (M7, L3) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 text-[#0a2b86]">
          <KeyRound className="w-5 h-5" />
          <h2 className="text-base font-bold text-slate-900">
            Tra mã tham khảo cho OPAC và kho số ĐHQG-HCM
          </h2>
        </div>

        <div className="space-y-3">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setRoleType('SV');
                  setCodeInput('23520001');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border ${
                  roleType === 'SV'
                    ? 'bg-[#0a2b86] text-white border-[#0a2b86]'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                Sinh viên / Học viên UIT
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleType('CBGV');
                  setCodeInput('01234');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border ${
                  roleType === 'CBGV'
                    ? 'bg-[#0a2b86] text-white border-[#0a2b86]'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                Cán bộ / Giảng viên
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder={roleType === 'SV' ? 'Nhập MSSV (vd: 23520001)' : 'Nhập mã cán bộ'}
                className="flex-1 h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#1556d6]"
              />
              <div className="h-10 px-4 rounded-lg bg-[#f3f8ff] border border-[#1556d6]/30 flex items-center gap-2 text-xs">
                <span className="text-slate-500">Mã tham khảo</span>
                <span className="font-mono font-bold text-[#0a2b86]">{account13}</span>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Mã này dành cho dịch vụ bên ngoài. Để đăng nhập trang thư viện này, hãy dùng email đã xác nhận.
            </p>
          </div>

        </div>
      </section>

      {/* Digital Resources, Open Access & Legal Docs (M9, M10, M11) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 text-[#0a2b86]">
          <Globe className="w-5 h-5" />
          <h2 className="text-base font-bold text-slate-900">
            Tài nguyên và dịch vụ bên ngoài
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {UIT_EXTERNAL_MODULES.map((item) => (
            <a
              key={item.url}
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-[#1556d6]/50 transition-colors flex items-start justify-between gap-3 group"
            >
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 group-hover:text-[#1556d6] flex items-center gap-1.5">
                  {item.url.includes('van-ban') ? (
                    <FileText className="w-4 h-4 text-[#1556d6]" />
                  ) : (
                    <BookOpen className="w-4 h-4 text-[#1556d6]" />
                  )}
                  {item.title}
                </p>
                <p className="text-xs text-slate-600">{item.desc}</p>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-[#1556d6] shrink-0 mt-0.5" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}

function RuleTile({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <div className="p-4 rounded-xl border border-slate-200 bg-[#f3f8ff]/60 space-y-1.5">
      <p className="text-xs font-semibold text-slate-600">{title}</p>
      <p className="text-base font-bold text-[#0a2b86]">{value}</p>
      <p className="text-[11px] text-slate-500">{sub}</p>
    </div>
  );
}

