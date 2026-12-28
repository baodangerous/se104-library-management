import * as React from 'react';
import { ChevronDown, ChevronsUpDown, HelpCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLibraryPolicy } from './useLibraryPolicy';

interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export function PortalFaqSection({ showDigitalResources = true }: { showDigitalResources?: boolean }) {
  const policy = useLibraryPolicy();
  const items: FaqItem[] = [
    {
      id: 'login', category: 'Tài khoản', question: 'Tôi đăng nhập bằng gì nếu chưa có thẻ?',
      answer: 'Dùng email và mật khẩu đã đăng ký. Nếu được quản trị viên mời, hãy mở liên kết trong email để tự đặt mật khẩu. Nếu quên mật khẩu, chọn “Quên mật khẩu?” trên trang đăng nhập.',
    },
    {
      id: 'card', category: 'Thẻ độc giả', question: 'Đăng ký tài khoản xong, tôi đã có thể mượn sách chưa?',
      answer: 'Bạn cần thẻ còn hiệu lực để mượn sách. ' + policy.card,
    },
    {
      id: 'loans', category: 'Mượn và trả sách', question: 'Tôi được mượn bao nhiêu quyển và gia hạn thế nào?',
      answer: policy.loans,
    },
    {
      id: 'fine', category: 'Trả trễ', question: 'Tiền phạt trả trễ được tính thế nào?',
      answer: 'Mỗi quyển trả trễ bị tính ' + policy.fine + ' cho mỗi ngày quá hạn. Bạn có thể xem hạn trả và công nợ trong mục “Mượn trả sách”.',
    },
    {
      id: 'reserve', category: 'Đặt trước', question: 'Tôi có thể giữ chỗ một cuốn sách bằng cách nào?',
      answer: 'Tìm sách trong mục “Tra cứu”, mở chi tiết và đăng nhập nếu cần. Khi có thẻ còn hiệu lực, chọn “Đặt trước sách”. Xem trạng thái hoặc hủy yêu cầu trong “Mượn trả sách”.',
    },
    {
      id: 'renew', category: 'Thẻ độc giả', question: 'Tôi có thể gia hạn thẻ đã hết hạn không?',
      answer: policy.renewal,
    },
    {
      id: 'lost', category: 'Thẻ độc giả', question: 'Tôi cần làm gì khi mất thẻ vật lý?',
      answer: 'Trong mục “Thẻ độc giả”, chọn “Báo mất thẻ vật lý”. Khi bạn xác nhận, thẻ và mã QR sẽ bị khóa ngay. Mang giấy tờ tùy thân đến quầy để xác minh và nhận thẻ mới.',
    },
    {
      id: 'room', category: 'Phòng học nhóm', question: 'Làm sao để đặt phòng học nhóm?',
      answer: 'Đăng nhập bằng tài khoản có thẻ còn hiệu lực. Chọn “Dịch vụ” → “Đặt phòng họp nhóm”, chọn phòng, ngày và khung giờ rồi gửi yêu cầu. Theo dõi kết quả ở phần lịch đặt phòng.',
    },
    {
      id: 'hours', category: 'Giờ phục vụ', question: 'Làm sao biết thư viện có đang mở cửa?',
      answer: 'Cuộn xuống cuối trang để xem lịch phục vụ và trạng thái mở cửa. Bạn cũng có thể hỏi UIT LibBot về giờ mở cửa trước khi đến thư viện.',
    },
    {
      id: 'resources', category: 'Học liệu số', question: 'Tôi tìm kho số và nguồn học liệu mở ở đâu?',
      answer: 'Mở “Giới thiệu” trên cổng thông tin để xem các nguồn học liệu và cơ sở dữ liệu liên kết. Một số cổng có thể yêu cầu tài khoản riêng.',
    },
  ].filter((item) => showDigitalResources || item.id !== 'resources');
  const [openIds, setOpenIds] = React.useState<Set<string>>(() => new Set());

  const toggleItem = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allExpanded = openIds.size === items.length;
  const toggleAllItems = () => {
    setOpenIds(allExpanded ? new Set() : new Set(items.map((i) => i.id)));
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0054A6] to-[#1556d6] text-white flex items-center justify-center shrink-0 shadow-xs">
            <HelpCircle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#0a1f4d]">
              Câu hỏi thường gặp (FAQ)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Nhấp vào từng câu hỏi bên dưới để xem hướng dẫn chi tiết từ Thư viện UIT.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleAllItems}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0054A6] transition-colors cursor-pointer shrink-0"
        >
          <ChevronsUpDown className="w-3.5 h-3.5" />
          {allExpanded ? 'Ẩn tất cả câu trả lời' : 'Mở tất cả câu trả lời'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
        {items.map((item) => {
          const isOpen = openIds.has(item.id);
          return (
            <div
              key={item.id}
              className={cn(
                'rounded-xl border transition-all overflow-hidden',
                isOpen
                  ? 'border-[#0054A6]/40 bg-[#f7faff] shadow-2xs'
                  : 'border-slate-200 bg-white hover:border-[#0054A6]/35 hover:bg-slate-50/50'
              )}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleItem(item.id)}
                className="w-full text-left px-4 py-3.5 flex items-start justify-between gap-3 cursor-pointer"
              >
                <div className="space-y-1 min-w-0">
                  <span className="inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#0054A6]/10 text-[#0054A6]">
                    {item.category}
                  </span>
                  <p className="text-sm font-semibold text-slate-900 leading-snug">
                    {item.question}
                  </p>
                </div>
                <ChevronDown
                  className={cn(
                    'w-4 h-4 text-slate-400 shrink-0 mt-1 transition-transform duration-200',
                    isOpen && 'rotate-180 text-[#0054A6]'
                  )}
                />
              </button>
              <div
                aria-hidden={!isOpen}
                className={cn(
                  'grid transition-all duration-200 ease-in-out',
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                )}
              >
                <div className="overflow-hidden">
                  <div className="px-4 pb-4 text-xs sm:text-[13px] text-slate-600 leading-relaxed border-t border-slate-100/80 pt-2.5">
                    {item.answer}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

