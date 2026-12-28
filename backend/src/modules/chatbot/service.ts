import { randomUUID } from 'node:crypto';
import type { ChatResponse } from '../../../../shared/types/chatbot';
import { FINE_PER_OVERDUE_DAY, MAX_RENEWALS_PER_LOAN } from '../../../../shared/services/rules/circulationRules';
import { localPlan, mergeFilters, normalize, type Filters, type Plan } from './intent';
import type { ChatRepository } from './repository';
import { searchBooks } from './search';
export { searchBooks } from './search';

interface Session {
  expires: number;
  filters?: Filters;
  displayed: string[];
  offset: number;
  busy: boolean;
}
export class ChatError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
type Interpret = (query: string, previous: Filters | undefined, signal?: AbortSignal) => Promise<Plan | null>;
const catalogAction = { label: 'Mở trang tra cứu', targetTab: 'catalog' as const };
const servicesAction = { label: 'Mở dịch vụ thư viện', targetTab: 'services' as const };

function howTo(query: string): string {
  const n = normalize(query);
  if (/gia han the/.test(n)) return 'Vào **Thẻ & Lịch sử mượn** → **Yêu cầu gia hạn thẻ** sau khi thẻ hết hạn. Thủ thư hoặc quản trị viên sẽ xử lý theo thời hạn trong quy định. Hãy trả sách quá hạn và thanh toán nợ phạt trước khi gửi.';
  if (/(dang ky|dang ki|lam|xin cap)( the| cap the)/.test(n)) return 'Nếu chưa có tài khoản, hãy **Đăng ký độc giả** và xác nhận email. Sau đó **Đăng nhập** → **Thẻ & Lịch sử mượn** → nhập ngày sinh và địa chỉ liên hệ → **Đăng ký thẻ độc giả**. Thư viện sẽ duyệt hồ sơ và gửi kết quả qua email. Bạn có thể chọn **Kiểm tra trạng thái** tại đây và sửa hồ sơ nếu bị từ chối.';
  if (/gia han/.test(n)) return 'Để gia hạn sách, đăng nhập tài khoản độc giả → mở **Thẻ & Lịch sử mượn** → tìm sách chưa trả → chọn **Gia hạn** nếu nút được bật. Hệ thống sẽ kiểm tra hạn thẻ, hạn trả và số lần gia hạn. Mình chỉ hướng dẫn, chưa thực hiện gia hạn cho bạn.';
  if (/dat truoc/.test(n)) return 'Đăng nhập tài khoản độc giả, tìm sách và mở **Chi tiết** để xem tùy chọn đặt trước. Bạn cũng có thể xem các yêu cầu của mình trong khu vực độc giả. Mình chưa tạo yêu cầu đặt trước; hãy kiểm tra và xác nhận trên màn hình chức năng.';
  if (/phong/.test(n)) return 'Mở **Dịch vụ** → phần đặt phòng học nhóm → chọn phòng, ngày và khung giờ → điền thông tin rồi gửi yêu cầu. Hãy kiểm tra lịch và trạng thái xác nhận trên trang dịch vụ; phòng hoạt động không đồng nghĩa mọi khung giờ đều trống. Mình chưa đặt phòng cho bạn.';
  if (/mat khau/.test(n)) return 'Nếu quên mật khẩu, hãy liên hệ bộ phận quản lí thư viện để được hỗ trợ. Nếu đang đăng nhập, bạn có thể dùng chức năng đổi mật khẩu của tài khoản. Không gửi mật khẩu trong khung chat.';
  if (/yeu cau sach|de xuat sach/.test(n)) return 'Mở **Dịch vụ** → phần yêu cầu tài liệu → điền tên tài liệu, tác giả và thông tin yêu cầu → kiểm tra rồi gửi. Mình chỉ hướng dẫn và chưa gửi yêu cầu thay bạn.';
  if (/lich su|dang muon|toi no|cua toi|tai khoan/.test(n)) return 'Đăng nhập tài khoản độc giả rồi mở **Thẻ & Lịch sử mượn** để xem thẻ, sách đang mượn, hạn trả và thông tin tiền phạt. Bản chatbot này chỉ tra cứu danh mục công khai và hướng dẫn; mình không đọc hồ sơ cá nhân trong chat.';
  return 'Bạn có thể tìm sách bằng tên, tác giả hoặc ngành học rồi mở **Chi tiết**. Để sử dụng các chức năng dành cho độc giả, chọn **Đăng nhập** và mở khu vực tài khoản. Đặt phòng và yêu cầu tài liệu nằm trong **Dịch vụ**; mượn sách thực hiện theo quy trình của thư viện.';
}

export function createChatService(repository: ChatRepository, options: {
  interpret?: Interpret; now?: () => number; ttlMs?: number; maxSessions?: number;
} = {}) {
  const sessions = new Map<string, Session>();
  const now = options.now ?? Date.now;
  const ttl = options.ttlMs ?? 30 * 60_000;
  const capacity = options.maxSessions ?? 500;
  const prune = () => {
    for (const [id, session] of sessions) if (!session.busy && session.expires <= now()) sessions.delete(id);
  };
  return {
    reset(id: string) { sessions.delete(id); },
    async ask(query: string, requestedId?: string, signal?: AbortSignal): Promise<ChatResponse> {
      prune();
      const existing = requestedId ? sessions.get(requestedId) : undefined;
      const sessionId = existing ? requestedId! : randomUUID();
      if (!existing && sessions.size >= capacity) {
        const oldest = [...sessions].find(([, session]) => !session.busy);
        if (oldest) sessions.delete(oldest[0]);
        else throw new ChatError(503, 'Chatbot đang bận. Bạn vui lòng thử lại sau.');
      }
      const session: Session = existing ?? { expires: now() + ttl, displayed: [], offset: 0, busy: false };
      if (session.busy) throw new ChatError(409, 'Vui lòng đợi câu trả lời hiện tại.');
      session.busy = true;
      sessions.set(sessionId, session);
      const reply: ChatResponse = {
        sessionId, sessionExpired: Boolean(requestedId && !existing), text: '', books: [], actions: [], sources: [], source: 'local',
      };
      try {
        const local = localPlan(query);
        let plan = local;
        const reuseSearch = local.more || (session.filters && local.followUp && !local.terms);
        if (plan.intent === 'BOOK_SEARCH' && !reuseSearch) {
          const aiPlan = await options.interpret?.(query, session.filters, signal);
          if (aiPlan) {
            plan = aiPlan.intent === 'BOOK_SEARCH' ? {
              ...aiPlan,
              // Keep explicit constraints recognized locally; expansion only affects search terms.
              major: local.major ?? aiPlan.major,
              author: local.author ?? aiPlan.author,
              category: local.category ?? aiPlan.category,
              language: local.language ?? aiPlan.language,
              available: local.available ?? aiPlan.available,
            } : aiPlan;
            reply.source = 'ai';
          }
        }
        signal?.throwIfAborted();
        if (plan.intent === 'REGULATIONS') {
          const p = await repository.getParams();
          reply.text = `**Quy định hiện hành trong hệ thống:**\n• Mượn tối đa **${p.SoSachMuonToiDa} quyển**, thời hạn **${p.SoNgayMuonToiDa} ngày**.\n• Độ tuổi lập thẻ: **${p.TuoiToiThieu}–${p.TuoiToiDa} tuổi**; thời hạn thẻ **${p.ThoiHanThe} tháng**.\n• Phạt trả trễ: **${(p.TienPhatMoiNgay ?? FINE_PER_OVERDUE_DAY).toLocaleString('vi-VN')}đ/ngày/sách** theo số ngày trễ.\n• Gia hạn tối đa **${MAX_RENEWALS_PER_LOAN} lần**, mỗi lần thêm **${p.SoNgayMuonToiDa} ngày**; sách chưa trả, chưa quá hạn, thẻ còn hiệu lực và không có độc giả khác đang chờ mượn.\n• Tiếp nhận sách xuất bản trong vòng **${p.KhoangCachNamXuatBan} năm**.\nĐiều kiện mượn cụ thể được hệ thống kiểm tra khi thực hiện giao dịch.`;
          reply.sources = ['Tham số hệ thống hiện hành', 'Quy tắc mượn trả dùng chung'];
        } else if (plan.intent === 'HOW_TO') {
          reply.text = howTo(query);
          reply.actions = [catalogAction, servicesAction];
          reply.sources = ['Hướng dẫn chức năng website'];
        } else if (plan.intent === 'LIBRARY_INFO') {
          const c = await repository.getConfig();
          reply.text = c ? `**Thông tin trên cổng thư viện:**\n${c.gioMoCuaChiTiet.map((day) => `• ${day.thu}: ${day.gio}`).join('\n')}\n• Địa chỉ: ${c.diaChi}.\n• Liên hệ: ${c.hotline} · ${c.email}.\nLịch phục vụ đặc biệt cần đối chiếu thông báo của thư viện.`
            : 'Thông tin giờ mở cửa và liên hệ chưa được cập nhật trong hệ thống. Bạn vui lòng kiểm tra trang giới thiệu hoặc liên hệ thư viện.';
          reply.sources = ['Cấu hình thông tin cổng thư viện'];
          reply.actions = [{ label: 'Xem giới thiệu', targetTab: 'about' }];
        } else if (plan.intent === 'GREETING') {
          reply.text = 'Chào bạn! Mình là **UIT LibBot**. Mình giúp tìm sách, giải thích quy định của hệ thống và hướng dẫn sử dụng thư viện. Bạn muốn tìm sách theo tên, tác giả hay ngành học?';
          reply.actions = [catalogAction];
        } else if (plan.intent === 'OUT_OF_SCOPE') {
          reply.text = 'Mình hỗ trợ tra cứu sách, quy định và hướng dẫn sử dụng thư viện. Bạn có thể hỏi “Tìm sách Python còn sẵn” hoặc “Được mượn tối đa bao nhiêu quyển?”.';
        } else if (plan.intent === 'BOOK_DETAIL') {
          const index = plan.bookIndex ?? (session.displayed.length === 1 ? 1 : null);
          const id = index ? session.displayed[index - 1] : undefined;
          if (!id) {
            reply.text = 'Bạn muốn hỏi cuốn nào? Hãy tìm sách trước, rồi cho mình biết tên sách hoặc vị trí 1–4 trong danh sách vừa hiển thị.';
          } else {
            const book = (await repository.listBooks()).find((item) => item.MaSach === id);
            if (!book) reply.text = 'Sách này không còn trong danh mục hiện tại. Bạn hãy tìm lại theo tên sách nhé.';
            else {
              reply.books = [book];
              reply.text = `**${book.TenSach}**\n• Tác giả: ${book.TacGiaList.join(', ') || 'Chưa cập nhật'}.\n• Tình trạng hiện tại: **${book.TinhTrang}**.\n• Kệ sách: **${book.MaKeSach || 'Chưa cập nhật'}**.\n• Ngôn ngữ: ${book.NgonNgu || 'Chưa cập nhật'}.\nBạn có thể mở chi tiết để xem thêm. Điều kiện mượn phụ thuộc hồ sơ và quy định thư viện.`;
              reply.sources = ['Danh mục sách hiện tại'];
            }
          }
        } else {
          if (plan.more && !session.filters) {
            reply.text = 'Bạn muốn xem thêm sách về chủ đề nào? Hãy nhập tên sách, tác giả hoặc ngành học trước nhé.';
          } else {
            const filters = mergeFilters(plan, session.filters);
            const matched = searchBooks(await repository.listBooks(), filters);
            const offset = plan.more ? session.offset + 4 : 0;
            reply.books = matched.slice(offset, offset + 4);
            reply.total = matched.length;
            reply.hasMore = offset + reply.books.length < matched.length;
            reply.actions = [catalogAction];
            reply.sources = ['Danh mục sách hiện tại'];
            reply.text = matched.length === 0
              ? 'Mình chưa tìm thấy sách khớp các điều kiện này. Bạn thử tên sách ngắn hơn, tên tác giả hoặc tìm lại theo ngành học nhé.'
              : reply.books.length === 0
                ? `Bạn đã xem hết **${matched.length} kết quả**. Hãy tìm chủ đề mới hoặc mở trang tra cứu.`
                : `Tìm thấy **${matched.length} tài liệu** phù hợp. Đang hiển thị kết quả **${offset + 1}–${offset + reply.books.length}**. Bạn có thể hỏi “${reply.books.length > 1 ? 'cuốn thứ hai' : 'cuốn này'} ở kệ nào?” hoặc bổ sung điều kiện tìm kiếm.`;
            if (filters.terms && (filters.alternatives.length ||
              (reply.source === 'ai' && normalize(filters.terms) !== normalize(local.terms)))) {
              const expansion = filters.alternatives.length
                ? ` Từ khóa tương đương: ${filters.alternatives.join('; ')}.` : '';
              reply.text += `\nMình tìm theo **${filters.terms}**.${expansion}`;
            }
            signal?.throwIfAborted();
            session.filters = filters;
            if (reply.books.length) {
              session.displayed = reply.books.map((book) => book.MaSach);
              session.offset = offset;
            } else if (!plan.more) { session.displayed = []; session.offset = 0; }
          }
        }
        signal?.throwIfAborted();
        session.expires = now() + ttl;
        return reply;
      } finally { session.busy = false; }
    },
  };
}
