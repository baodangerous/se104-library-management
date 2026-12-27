import { useEffect, useState } from 'react';
import { bookService } from '../../services/bookService';
import { FINE_PER_OVERDUE_DAY, MAX_RENEWALS_PER_LOAN } from '../../services/rules/circulationRules';
import { formatVnd } from '../../services/rules/dateUtils';
import type { ThamSo } from '../../types/library';

export function useLibraryPolicy() {
  const [params, setParams] = useState<ThamSo | null>();
  useEffect(() => {
    let active = true;
    bookService.getPublicParams()
      .then(data => {
        if (active) setParams([data.SoSachMuonToiDa, data.SoNgayMuonToiDa, data.ThoiHanThe]
          .every(value => Number(value) > 0) ? data : null);
      })
      .catch(() => { if (active) setParams(null); });
    return () => { active = false; };
  }, []);

  const status = params === undefined
    ? 'Đang tải quy định hiện hành…'
    : 'Chưa tải được quy định. Hãy thử lại sau hoặc liên hệ thủ thư.';
  const fine = formatVnd(params?.TienPhatMoiNgay ?? FINE_PER_OVERDUE_DAY);
  return {
    params,
    status,
    fine,
    renewals: MAX_RENEWALS_PER_LOAN,
    loans: params
      ? `Bạn được mượn tối đa ${params.SoSachMuonToiDa} quyển cùng lúc, mỗi lượt ${params.SoNgayMuonToiDa} ngày. Trong mục “Thẻ & Lịch sử mượn”, chọn “Gia hạn” bên cạnh cuốn sách. Mỗi lượt mượn được gia hạn tối đa ${MAX_RENEWALS_PER_LOAN} lần, mỗi lần thêm ${params.SoNgayMuonToiDa} ngày tính từ hạn trả cũ. Thẻ phải còn hiệu lực, sách chưa quá hạn và không có độc giả khác đang chờ mượn.`
      : status,
    card: 'Sau khi xác nhận email, bạn có thể đăng nhập. Vào “Thẻ & Lịch sử mượn”, điền ngày sinh và địa chỉ rồi gửi hồ sơ. Thủ thư hoặc quản trị viên sẽ xét duyệt và cấp thẻ.',
    renewal: 'Chọn “Yêu cầu gia hạn thẻ 6 tháng” trong mục “Thẻ & Lịch sử mượn”. Cả thẻ còn hạn và hết hạn đều cần quản trị viên duyệt. Sáu tháng được cộng từ ngày hết hạn nếu thẻ còn hạn, hoặc từ ngày duyệt nếu thẻ đã hết hạn.',
  };
}
