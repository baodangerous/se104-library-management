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
      ? `Bạn được mượn tối đa ${params.SoSachMuonToiDa} quyển cùng lúc, mỗi lượt ${params.SoNgayMuonToiDa} ngày. Trong mục “Mượn trả sách”, chọn “Gia hạn” bên cạnh cuốn sách. Mỗi lượt mượn được gia hạn tối đa ${MAX_RENEWALS_PER_LOAN} lần, mỗi lần thêm ${params.SoNgayMuonToiDa} ngày tính từ hạn trả cũ. Thẻ phải còn hiệu lực, sách chưa quá hạn và không có độc giả khác đang chờ mượn.`
      : status,
    card: 'Sau khi xác nhận email, bạn có thể đăng nhập. Vào “Thẻ độc giả”, điền ngày sinh và địa chỉ rồi gửi hồ sơ. Thủ thư hoặc quản trị viên sẽ xét duyệt và cấp thẻ.',
    renewal: params
      ? `Khi thẻ đã hết hạn, chọn “Yêu cầu gia hạn thẻ” trong mục “Thẻ độc giả”. Thủ thư hoặc quản trị viên sẽ xử lý yêu cầu. Mỗi lần gia hạn cộng ${params.ThoiHanThe} tháng theo quy định; nhân viên thư viện có thể gia hạn thủ công bất cứ lúc nào.`
      : status,
  };
}
