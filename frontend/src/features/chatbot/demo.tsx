import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { UitLibBotWidget } from './UitLibBotWidget';
import type { Sach } from '../../types/library';
import '../../index.css';

function ChatbotDemo() {
  const [book, setBook] = React.useState<Sach | null>(null);
  const [destination, setDestination] = React.useState('');
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 p-6 sm:p-12">
      <div className="max-w-2xl space-y-5">
        <p className="text-xs uppercase tracking-widest text-[#0054A6] font-bold">UIT LibBot · Demo đồ án</p>
        <h1 className="text-3xl font-bold">Trợ lý tra cứu thư viện</h1>
        <p>Mở khung chat ở góc dưới để tìm sách, hỏi quy định và thử hội thoại nhiều lượt.</p>
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
          Đây là môi trường demo độc lập sử dụng dữ liệu mẫu của dự án, không kết nối database thật.
          Các nút điều hướng ở trang này chỉ hiển thị đích đến; trên website chính chúng mở màn hình chức năng tương ứng.
        </p>
        <ol className="list-decimal list-inside text-sm space-y-2">
          <li>Tìm sách An toàn thông tin còn sẵn.</li>
          <li>Chỉ lấy sách tiếng Anh.</li>
          <li>Cuốn thứ hai ở kệ nào?</li>
          <li>Quy định mượn sách và phạt trễ hạn?</li>
          <li>Làm sao đặt phòng học nhóm?</li>
        </ol>
        {destination ? <p role="status" className="rounded-xl bg-blue-50 p-4">Đích điều hướng: {destination}</p> : null}
        {book ? <section aria-label="Chi tiết sách demo" className="p-5 bg-white border rounded-xl space-y-2">
          <h2 className="text-lg font-bold">{book.TenSach}</h2>
          <p>{book.TacGiaList.join(', ')}</p><p>{book.TinhTrang} · Kệ {book.MaKeSach || 'chưa cập nhật'}</p>
          <button className="text-[#0054A6] underline" onClick={() => setBook(null)}>Đóng chi tiết</button>
        </section> : null}
      </div>
      <UitLibBotWidget onInspectBook={setBook}
        onOpenKnowledgeMap={(selected) => setDestination(`Bản đồ tri thức: ${selected.MaSach}`)}
        onExecuteAction={(action) => setDestination(action.targetTab)} />
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><ChatbotDemo /></React.StrictMode>);
