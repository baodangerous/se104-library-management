# UIT LibBot — chatbot tra cứu và hướng dẫn

## Phạm vi

Chatbot dùng cho khách và độc giả: tìm sách, lọc ngành/ngôn ngữ/tình trạng, hỏi chi tiết sách vừa hiển thị, xem thêm, hỏi quy định và hướng dẫn thao tác. Không đọc hồ sơ cá nhân, không gia hạn, đặt trước, đặt phòng hay ghi dữ liệu nghiệp vụ trong chat.

Chatbot dùng Gemini Developer API (`generateContent`). Gemini chỉ diễn giải câu hỏi thành ý định và bộ lọc có cấu trúc. Sách, số lượng, thông tin kệ và quy định được render từ dữ liệu backend. Các câu hỏi quy định/hướng dẫn rõ ràng được trả theo mẫu, không cần gọi AI.

## Tìm kiếm mở rộng cho demo

Gemini được hướng dẫn sửa lỗi chính tả rõ ràng trong tên/chủ đề tìm kiếm và trả tối đa 4 cụm từ tương đương (đồng nghĩa, viết tắt thông dụng hoặc bản dịch Việt–Anh). Ví dụ, “lập trinh pyhton” thành “lập trình Python”, kèm “Python programming”; “bảo mật mạng” có thể mở rộng thành “an ninh mạng”, “network security”. Đây là ví dụ mong đợi; cách diễn giải thực tế phụ thuộc model.

Backend kiểm tra schema, độ dài và số lượng cụm từ, loại trùng/chuỗi không có chữ hoặc số. Mỗi cụm phải khớp đủ các từ; không tìm riêng lẻ “network” hoặc “security” khi cụm tìm kiếm là “network security”. Xếp hạng ưu tiên từ khóa chính trước từ mở rộng; trong mỗi nhóm ưu tiên mã sách, tiêu đề, rồi chủ đề và các trường mô tả. Tìm không phân biệt dấu/hoa thường, phân biệt từ đầy đủ như C, C++ và C#.

Bộ lọc ngành, tác giả, thể loại, ngôn ngữ và tình trạng vẫn áp dụng cho mọi kết quả. Backend giữ các điều kiện nhận diện rõ từ câu hỏi khi Gemini đưa bộ lọc mâu thuẫn. Không tự bỏ bộ lọc khi không tìm thấy. Tên riêng, tác giả, mã sách và tên sách cụ thể không được yêu cầu mở rộng tùy ý.

Khung chat hiển thị từ khóa đã chuẩn hóa và các cụm mở rộng để người dùng kiểm tra cách hiểu. “Xem thêm” và lượt lọc tiếp đơn giản như “Chỉ lấy tiếng Anh” giữ lại cụm từ trước đó, không gọi Gemini lại. Đổi chủ đề hoặc làm mới hội thoại sẽ bỏ ngữ cảnh tìm kiếm cũ.

Không cần embeddings, vector database hay dependency mới. Khi Gemini không khả dụng hoặc trả schema sai, tìm theo quy tắc/từ khóa vẫn hoạt động; truy vấn mới ở chế độ này chưa tự sửa lỗi chính tả hay tạo từ đồng nghĩa. Bộ lọc của phiên trước có thể vẫn chứa các cụm do Gemini đã tạo.

## Chạy demo độc lập — không cần database hoặc API key

Yêu cầu Node.js 22.12+ và npm. Tại thư mục gốc:

```sh
npm ci
npm run dev:chatbot
```

Mở `http://127.0.0.1:3100/chatbot-demo.html`.

Demo chạy Express và Vite trong cùng tiến trình, dùng dữ liệu seed của dự án trong bộ nhớ. Giao diện có nhãn dữ liệu mẫu rõ ràng. Nút chi tiết mở bản xem demo; nút điều hướng hiển thị đích đến. Demo chỉ có API chatbot, không mô phỏng toàn bộ backend thư viện.

Không dùng dữ liệu mẫu làm phương án dự phòng trong production. Khi truy vấn database thật lỗi, chatbot trả lỗi để thử lại.

Trong môi trường chỉ có pnpm như máy Codex, có thể chạy `pnpm --package=npm dlx npm ci`, sau đó `node --import tsx backend/chatbotDemo.ts`. Dự án vẫn dùng npm workspaces và package-lock.json.

## Bật Gemini

Tạo `backend/.env`, chỉ trên máy chạy backend:

```dotenv
GEMINI_API_KEY=<API key của dự án Google AI Studio>
GEMINI_MODEL=gemini-3.5-flash-lite
CHATBOT_AI_ENABLED=true
CHATBOT_TIMEOUT_MS=8000
```

Không đặt key trong biến `VITE_*`, frontend hoặc tin nhắn chat. Restart server sau khi đổi cấu hình. Đặt `CHATBOT_AI_ENABLED=false` để kiểm tra chế độ dự phòng.

Tạo key tại [Google AI Studio](https://aistudio.google.com/api-keys). Model mặc định là `gemini-3.5-flash-lite`; có thể đổi `GEMINI_MODEL` sang model hỗ trợ structured output mà dự án của bạn được phép sử dụng. Chỉ cần điền `GEMINI_API_KEY` nếu dùng model mặc định.

Gemini có free tier theo model và hạn mức của dự án; không đồng nghĩa sử dụng không giới hạn. Xem [bảng giá/hạn mức](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) trước khi bật billing. Khi thiếu key, API trả lỗi (kể cả 429 hết hạn mức), bị chặn nội dung, phản hồi không đúng schema hoặc quá timeout, chatbot dùng bộ xử lí theo quy tắc và không tự gọi lại liên tục.

`source: "ai"` nghĩa là lượt hiện tại được Gemini diễn giải; nội dung dữ liệu vẫn do backend cung cấp. `source: "local"` là xử lí tại backend, có thể dùng lại bộ lọc/từ mở rộng của lượt trước. Không phải bằng chứng key bị lỗi vì các câu quy định/hướng dẫn và lượt xem thêm/lọc tiếp đơn giản vốn không gọi AI.

Key được gửi qua header `x-goog-api-key` từ backend đến Google, không đưa vào URL. Request chỉ chứa câu hỏi và bộ lọc trước đó; không gửi toàn bộ danh mục, JWT hoặc hồ sơ độc giả. Không gửi mật khẩu/thông tin nhạy cảm trong chat. Dữ liệu trên free tier được xử lí theo điều khoản Google được dẫn ở trang giá.

Tham chiếu: [Gemini generateContent API](https://ai.google.dev/api/generate-content).

## Tích hợp website thật

Chatbot đã gắn vào `PublicPortalShell` và `WorkspaceApp`, dùng `/api/v1/chatbot/ask` của backend chính. Không cần gắn thêm widget.

1. Cấu hình `DATABASE_URL`, `JWT_SECRET`, CORS và Vite proxy theo `backend/.env.example` và `frontend/.env.example`.
2. Database phải có migration và dữ liệu danh mục/tham số/cấu hình portal của dự án.
3. Chạy `npm run dev:backend` và `npm run dev:frontend` ở hai terminal.
4. Với frontend/backend khác origin, cấu hình `VITE_API_BASE_URL` và `CORS_ORIGINS`.

Phần chatbot dùng truy vấn async riêng, chỉ SELECT trường công khai. Tình trạng sách được tính từ chi tiết mượn chưa có phiếu trả, phù hợp cách danh mục hiện tại hoạt động. Không truy vấn tên người đang mượn, mã độc giả hay hạn trả của người khác.

Quy định lấy từ `THAMSO`, phí phạt và số lần gia hạn lấy từ hàm nghiệp vụ dùng chung. Giờ mở cửa/liên hệ lấy từ `PORTAL_META`, key `config`; thiếu cấu hình thì thông báo chưa cập nhật, không tự điền số liệu mẫu.

Sau khi đồng bộ cấu trúc backend/src và API v1, build backend/frontend và kiểm tra kiểu chatbot đều thành công. Kết nối database và Gemini thật vẫn cần cấu hình môi trường triển khai.

## API

`POST /api/v1/chatbot/ask`

```json
{ "query": "Tìm sách ATTT còn sẵn", "sessionId": "UUID-tu-response-truoc-neu-co" }
```

Ở lượt đầu chỉ gửi `query`. Giới hạn 1–600 ký tự, chỉ nhận các trường khai báo; `context` do client tự gửi bị từ chối.

Response (hợp đồng riêng `X-API-Contract: chatbot`, giữ nguyên trường `Sach` trên thẻ sách):

```ts
{
  sessionId: string;
  sessionExpired: boolean;
  text: string;
  books: Sach[];
  actions: ChatAction[];
  sources: string[];
  source: 'ai' | 'local';
  total?: number;
  hasMore?: boolean;
}
```

`DELETE /api/v1/chatbot/sessions/:id`: làm mới ngữ cảnh. Không sửa dữ liệu thư viện. UUID là mã phiên công khai ngẫu nhiên, không phải chứng thực quyền truy cập hồ sơ.

HTTP 400: đầu vào sai; 409: đang xử lí một câu hỏi khác trong cùng phiên; 429: quá giới hạn; 503: dữ liệu hoặc dịch vụ tra cứu tạm thời không sẵn sàng.

Phiên lưu trong RAM, tối đa 500 phiên, hết hạn sau 30 phút không hoạt động và mất khi restart. Phiên chỉ chứa bộ lọc và ID sách vừa hiển thị, không lưu toàn văn hội thoại. Frontend giữ tin nhắn trong bộ nhớ tab. Mỗi trang tối đa 4 thẻ sách.

## Kiểm thử

```sh
npm run check:chatbot
npm run test:chatbot
npx playwright install chromium
npm run test:chatbot:e2e
npm run build:frontend
```

Test unit/API kiểm tra lọc nhiều điều kiện, tiếng Việt không dấu, tham chiếu sách, phân trang, quy định thay đổi, phiên hết hạn/reset, request đồng thời, hủy request, lỗi Gemini và validation HTTP. Gemini được mô phỏng trong test để không tiêu tốn hạn mức API.

Test tìm kiếm mở rộng kiểm tra sửa chính tả với Gemini mô phỏng, đồng nghĩa Việt–Anh, xếp hạng, khớp đủ cụm từ, giữ bộ lọc, giới hạn schema, phân trang, đổi chủ đề và dự phòng. Test giao diện bổ sung dùng adapter/service thật trong test runner với phản hồi Gemini mô phỏng để kiểm tra dòng từ khóa và thẻ sách; không xác nhận độ chính xác của model thực tế.

Playwright tự mở server demo ở cổng 3101, tắt AI và chạy desktop/mobile. Test bao gồm tìm sách, xem chi tiết, điều hướng, quy định, không có kết quả, thử lại và bỏ phản hồi cũ sau reset. Test tích hợp cổng công khai/khu độc giả dùng API thư viện mô phỏng nhưng gọi API chatbot thật.

## Kịch bản bảo vệ đồ án

1. “Tìm sách An toàn thông tin còn sẵn”.
2. “Chỉ lấy sách tiếng Anh”.
3. “Cuốn thứ hai ở kệ nào?”.
4. “Quy định mượn sách và phạt trễ hạn?”.
5. “Làm sao đặt phòng học nhóm?”.
6. Làm mới hội thoại, hỏi “Cuốn thứ hai” để bot hỏi lại.
7. Tắt AI để chứng minh tra cứu và quy định vẫn hoạt động.
8. Bật Gemini, thử “Tìm sách lập trinh pyhton” hoặc “Tìm sách bảo mật mạng tiếng Anh”. Đối chiếu dòng từ khóa và kết quả với danh mục hiện tại; hỏi tiếp “Chỉ lấy sách còn sẵn”.

## Giới hạn và hướng mở rộng

- Không phải chatbot hỏi đáp kiến thức tổng quát; không tự đánh giá điều kiện mượn cá nhân.
- Gemini có thể sửa lỗi và mở rộng từ khóa chưa đúng ý. Schema kiểm tra cấu trúc, không chứng minh các từ là đồng nghĩa. Việc truy xuất vẫn là so khớp từ, chưa phải tìm kiếm ngữ nghĩa/vector; có thể bỏ sót sách không chứa các cụm đã chọn.
- Để phù hợp quy mô đồ án, mỗi yêu cầu tìm sách đọc danh mục công khai tại server rồi lọc/xếp hạng trong RAM. Frontend không tải toàn bộ danh mục cho mỗi tin nhắn. Danh mục lớn cần chuyển lọc/phân trang về SQL và bổ sung chỉ mục.
- Phiên và rate limit trong RAM phù hợp một server; nhiều instance cần kho phiên/rate limit dùng chung.
- Không cam kết trạng thái sách còn nguyên sau khi chat; mở chi tiết và quy trình mượn phải kiểm tra lại.
- Cần cấu hình key/model và database thật để kiểm tra nhà cung cấp Gemini cùng dữ liệu triển khai thực tế. Demo/test không xác nhận kết nối những dịch vụ chưa được cấu hình.

## Bản đồ mã nguồn

- `backend/src/modules/chatbot/chatbot.routes.ts`: nối vào backend chính.
- `backend/src/modules/chatbot/router.ts`: HTTP validation và lỗi.
- `backend/src/modules/chatbot/service.ts`: điều phối, phiên, câu trả lời từ dữ liệu.
- `backend/src/modules/chatbot/intent.ts`: ý định và bộ lọc dự phòng.
- `backend/src/modules/chatbot/gemini.ts`: adapter Gemini Developer API.
- `backend/src/modules/chatbot/search.ts`: lọc, so khớp cụm từ và xếp hạng sách.
- `backend/src/modules/chatbot/repository.ts`: truy vấn công khai PostgreSQL.
- `backend/chatbotDemo.ts`: server demo độc lập.
- `frontend/src/features/chatbot/`: giao diện, API client và hook hội thoại.
- `shared/types/chatbot.ts`: hợp đồng frontend/backend.
- `tests/unit/chatbot/`, `tests/e2e/chatbot.spec.ts`: kiểm thử.
