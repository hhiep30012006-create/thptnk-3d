# Bảng theo dõi trường Nguyễn Khuyến

## Chạy trên máy cá nhân

Mở PowerShell trong thư mục game và chạy các lệnh dưới đây khi máy chủ chưa chạy.

```powershell
$env:PORT='64373'
$env:GAMEOPS_LOCAL_PORT='64376'
node server.js
```

- [Vào trường](http://127.0.0.1:64373/) rồi nhấn H để xem mục tiêu chung của phòng. Mỗi lượt chơi hoàn tất cộng từ 0 đến 3 sao. Mốc 30 sao là mục tiêu thi đua, không thay đổi huy hiệu cá nhân hay mở khóa phần thưởng.
- [Bảng theo dõi trên máy này](http://127.0.0.1:64376/) cập nhật sau mỗi 5 giây. Chỉ bật cổng này trên máy cá nhân. Không chuyển tiếp cổng hay đặt đường dẫn này trong web công khai.
- Tổng sao làm mới lúc 0 giờ Việt Nam. Mọi bộ đếm lưu trong bộ nhớ của một tiến trình và về 0 nếu khởi động lại. Lượt vào trường bao gồm cả kết nối lại. Số sao và lượt câu cá do trình duyệt báo về, chỉ dùng để tham khảo.
- Các tệp máy chủ và trình duyệt cần được phát hành cùng nhau. Tải lại các tab cũ sau khi cập nhật để nhận mã phiên mới.

## Kết nối Strix GameOps

Bộ kết nối dùng [API nhận sự kiện của Strix GameOps](https://github.com/strixgameops/strix-gameops/blob/main/strix/strix-game-backend/sdk-api/controllers/analyticsEventsController.mjs). Cần có máy chủ GameOps và dự án riêng. Trong phần biến môi trường của máy chủ game, đặt các giá trị sau rồi khởi động lại.

| Biến | Nội dung |
| --- | --- |
| STRIX_GAMEOPS_URL | URL gốc của máy chủ GameOps, ví dụ `https://gameops.example.org`. HTTP chỉ dùng trên localhost. |
| STRIX_GAMEOPS_SECRET | Khóa API của dự án, chỉ lưu trong cấu hình riêng của máy chủ |
| STRIX_GAMEOPS_BUILD | Tên nhánh đã cấu hình bên GameOps |
| STRIX_GAMEOPS_ENVIRONMENT | Môi trường của dự án, mặc định là `production` |

Không đặt khóa trong thư mục assets, HTML, mã trình duyệt hoặc Git. Không đặt GAMEOPS_LOCAL_PORT trên Render.

Máy chủ gom số liệu mỗi 60 giây và gửi sự kiện `campusActivity` đến `/sdk/api/analytics/v1/sendEvent` với ba trường `customData` là `metric`, `kind`, `total`. Cộng trường total để thống kê lượt theo loại hoạt động. Các chỉ số gồm visits, rounds, stars, catches, rides và passengers. Hai mã device và session là mã ngẫu nhiên của tiến trình máy chủ. Không dùng chúng để tính số người chơi riêng biệt. Không chuyển tên, lớp, nội dung chat, vị trí, khóa phiên người chơi hoặc tệp báo cáo sang Strix.

Khi chưa cấu hình, bảng chỉ dùng số liệu nội bộ. Khi mất kết nối, game vẫn chạy. Gói chưa được xác nhận sẽ không tự gửi lại, nên số liệu trên Strix có thể thấp hơn bộ đếm nội bộ.

## Đọc báo cáo Strix AI có sẵn

Mở phần báo cáo trên bảng theo dõi và chọn tệp đã xuất, tối đa 4 MB. Trình duyệt chỉ đếm theo mức độ, không lưu tệp và không gửi báo cáo ra mạng. Định dạng hỗ trợ gồm CSV có cột severity và JSON chứa một mảng, hoặc một mảng trong findings, vulnerabilities hay reports. Mỗi mục cần có trường severity. Dữ liệu minh họa có dạng sau.

```json
[{"severity":"low"},{"severity":"medium"}]
```

Đây là bộ đọc tệp thủ công. Không có tác nhân quét tự động. Chưa nhập báo cáo không đồng nghĩa với việc game đã được đánh giá bảo mật.

## Kiểm tra

Chạy `node --test test/gameops.test.cjs` từ thư mục gốc. Các bài kiểm tra dùng dữ liệu mô phỏng và máy chủ tạm trên máy cá nhân.
