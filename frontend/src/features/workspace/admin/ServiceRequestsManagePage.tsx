import * as React from "react";
import { CheckCircle2, DoorOpen, Plus, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Card, CardBody, CardHeader } from "../../../components/ui/card";
import { WorkspacePageHeader } from "../../../components/ui/workspace-header";
import { formatDateVn } from "../../../services/rules/dateUtils";
import { serviceRequestService } from "../../../services/serviceRequestService";
import type { LichDatPhong } from "../../../types/portal";
import type { PhongHop } from "../../../types/portal";
import { Button } from "../../../components/ui/button";
import { FieldLabel, SelectInput, TextInput } from "../../../components/ui/input";
import { portalService } from "../../../services/portalService";
import { SEED_CAUHINHCONG } from "@se104/library-shared/database/seedPortalData";
import { slotKey, slotUnavailable, vietnamTime } from "@se104/library-shared/services/rules/roomSlots";
import type { RoomBookingInput } from "../../../services/serviceRequestService";
import { readerService } from "../../../services/readerService";
import type { DocGia } from "../../../types/library";

export function ServiceRequestsManagePage() {
  const [bookings, setBookings] = React.useState<LichDatPhong[]>([]);
  const [rooms, setRooms] = React.useState<PhongHop[]>([]);
  const [readers, setReaders] = React.useState<DocGia[]>([]);
  const [loading, setLoading] = React.useState(true);
  const slots = portalService.getConfig().khungGioDatPhong?.length
    ? portalService.getConfig().khungGioDatPhong
    : SEED_CAUHINHCONG.khungGioDatPhong;
  const [date, setDate] = React.useState(() => vietnamTime().slice(0, 10));
  const [roomId, setRoomId] = React.useState("");
  const [slot, setSlot] = React.useState(slots[0] ?? "");
  const [readerId, setReaderId] = React.useState("");
  const [purpose, setPurpose] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  const loadData = React.useCallback(() => {
    setLoading(true);
    Promise.all([serviceRequestService.listRoomBookings(), serviceRequestService.listRooms(), readerService.list()])
      .then(([bks, roomRows, readerRows]) => {
        setBookings(bks);
        setRooms(roomRows);
        setReaders(readerRows);
        setRoomId((current) => current || roomRows.find((room) => room.TrangThai === "Sẵn sàng")?.MaPhong || "");
        setReaderId((current) => current || readerRows[0]?.MaDocGia || "");
      })
      .catch((err) =>
        toast.error(
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách yêu cầu.",
        ),
      )
      .finally(() => setLoading(false));
  }, []);

  const bookedSlots = React.useMemo(() => new Set(bookings
    .filter((booking) => booking.MaPhong === roomId && booking.NgayDat === date && ["Chờ duyệt", "Đã xác nhận"].includes(booking.TrangThai))
    .map((booking) => slotKey(booking.KhungGio))), [bookings, date, roomId]);
  const selectedReader = readers.find((reader) => reader.MaDocGia === readerId);

  async function createBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedReader) {
      toast.error("Vui lòng chọn người đặt từ danh sách thẻ độc giả.");
      return;
    }
    const input: RoomBookingInput = {
      MaPhong: roomId,
      NguoiDat: selectedReader.HoTen,
      MaSoSV: selectedReader.MaDocGia,
      Email: selectedReader.Email,
      NgayDat: date, KhungGio: slot, MucDich: purpose.trim(),
    };
    setCreating(true);
    try {
      const created = await serviceRequestService.createStaffRoomBooking(input);
      toast.success(`Đã tạo và xác nhận lịch ${created.MaDatPhong}.`);
      setPurpose("");
      loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tạo lịch đặt phòng.");
    } finally {
      setCreating(false);
    }
  }

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleBookingStatus(
    maDatPhong: string,
    status: LichDatPhong["TrangThai"],
  ) {
    try {
      await serviceRequestService.updateRoomBookingStatus(maDatPhong, status);
      toast.success(`Đã cập nhật lịch đặt phòng ${maDatPhong} → ${status}.`);
      loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể cập nhật lịch phòng.",
      );
    }
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Đang tải dữ liệu yêu cầu &amp; đặt phòng từ máy chủ...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <WorkspacePageHeader
        eyebrow="Dịch vụ Bạn đọc"
        title="Quản lý đặt phòng học nhóm"
        description="Xem và xử lý yêu cầu đặt phòng học nhóm của độc giả."
      />

      <Card>
        <CardHeader
          title="Tạo đặt phòng tại quầy"
          description="Quản trị viên hoặc thủ thư có thể tạo lịch cho mình hoặc người dùng. Lịch sẽ được xác nhận ngay sau khi lưu."
          action={<Plus className="w-4 h-4 text-[#0054A6]" />}
        />
        <CardBody>
          <form onSubmit={createBooking} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div>
              <FieldLabel htmlFor="staff-booking-room" required>Phòng</FieldLabel>
              <SelectInput id="staff-booking-room" required value={roomId} onChange={(event) => setRoomId(event.target.value)}>
                <option value="">Chọn phòng</option>
                {rooms.map((room) => <option key={room.MaPhong} value={room.MaPhong} disabled={room.TrangThai !== "Sẵn sàng"}>{room.TenPhong} · {room.TrangThai}</option>)}
              </SelectInput>
            </div>
            <div>
              <FieldLabel htmlFor="staff-booking-date" required>Ngày sử dụng</FieldLabel>
              <TextInput id="staff-booking-date" type="date" min={vietnamTime().slice(0, 10)} required value={date} onChange={(event) => setDate(event.target.value)} />
            </div>
            <div>
              <FieldLabel htmlFor="staff-booking-slot" required>Khung giờ</FieldLabel>
              <SelectInput id="staff-booking-slot" required value={slot} onChange={(event) => setSlot(event.target.value)}>
                {!slots.length && <option value="">Chưa cấu hình khung giờ</option>}
                {slots.map((time) => {
                  const reason = bookedSlots.has(slotKey(time)) ? "Đã có lịch" : slotUnavailable(date, time, vietnamTime()) ? "Đã qua giờ" : "";
                  return <option key={time} value={time} disabled={Boolean(reason)}>{time}{reason ? ` (${reason})` : ""}</option>;
                })}
              </SelectInput>
            </div>
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="staff-booking-reader" required>Người đặt · thẻ độc giả</FieldLabel>
              <SelectInput id="staff-booking-reader" required value={readerId} onChange={(event) => setReaderId(event.target.value)} disabled={!readers.length}>
                <option value="">{readers.length ? "Chọn thẻ độc giả" : "Chưa có thẻ độc giả"}</option>
                {readers.map((reader) => (
                  <option key={reader.MaDocGia} value={reader.MaDocGia}>
                    {reader.HoTen} · {reader.MaDocGia} · {reader.Email || "Chưa có email"}
                  </option>
                ))}
              </SelectInput>
            </div>
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="staff-booking-purpose">Mục đích</FieldLabel>
              <TextInput id="staff-booking-purpose" value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="Thảo luận nhóm, làm đồ án..." />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={creating || !roomId || !slot || !selectedReader} className="gap-2">
                <CheckCircle2 className="h-4 w-4" />
                {creating ? "Đang tạo..." : "Tạo và xác nhận"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      {/* Room Bookings Table */}
      <Card>
        <CardHeader
          title={`Lịch đặt phòng học nhóm (${bookings.length})`}
          description="Kiểm tra thẻ sinh viên tại quầy tầng 2 trước khi bàn giao phòng hoặc hủy lịch."
          action={<DoorOpen className="w-4 h-4 text-[#0054A6]" />}
        />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Mã đặt</th>
                  <th className="px-4 py-2.5 font-semibold">Phòng</th>
                  <th className="px-4 py-2.5 font-semibold">Người đặt</th>
                  <th className="px-4 py-2.5 font-semibold">
                    Ngày &amp; Khung giờ
                  </th>
                  <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
                  <th className="px-4 py-2.5 font-semibold text-right">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings.map((b) => (
                  <tr key={b.MaDatPhong} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono font-semibold">
                      {b.MaDatPhong}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {b.TenPhong}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {b.NguoiDat}{" "}
                      <span className="text-slate-400">({b.MaSoSV})</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {formatDateVn(b.NgayDat)} · {b.KhungGio}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          b.TrangThai === "Đã xác nhận"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : b.TrangThai === "Chờ duyệt"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {b.TrangThai}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      {b.TrangThai === "Chờ duyệt" ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleBookingStatus(b.MaDatPhong, "Đã xác nhận")
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Duyệt phòng
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleBookingStatus(b.MaDatPhong, "Đã hủy")
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Từ chối
                          </button>
                        </>
                      ) : b.TrangThai === "Đã xác nhận" ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleBookingStatus(b.MaDatPhong, "Đã hủy")
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-semibold cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Hủy lịch
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
