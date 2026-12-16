# Derstu Studio · Onyx Lime

Ứng dụng dựng video tiếng Việt chạy trên máy cá nhân. Thư mục này chứa React, Vite, mã nguồn engine Remotion, Three.js, bộ đọc và ghi dự án, kiểm thử và [dự án mẫu 8 giây](samples/DerstuTimeline.derstu). Có thể chuyển riêng thư mục sang máy khác.

## Khởi động

Cài Node.js 22.18 trở lên kèm npm, Python 3, FFmpeg có cả ffprobe và Google Chrome. Mở Terminal tại thư mục chứa package.json của Studio, chạy lần lượt

```sh
npm ci
npm run build
npm start
```

Mở [Derstu Studio](http://127.0.0.1:4317). Nếu cổng bận, dùng địa chỉ Vite in trong Terminal. Lần sau chỉ cần chạy `npm start` tại đây. Khi phát triển, chạy `npm run dev` sau bước cài đặt. Cả hai cách đều khởi động máy chủ xử lý tệp. Mở trực tiếp index.html hoặc chỉ chép dist sẽ thiếu máy chủ này.

Lần cài đặt đầu cần mạng để tải các gói npm theo package-lock.json. Đã thử trên macOS với Chrome, Node 26 và Python 3.9. Có thể đặt biến môi trường `DERSTU_CHROME` trỏ tới tệp thực thi Chrome. Máy ít bộ nhớ có thể đặt `WORKERS=1` khi chạy máy chủ hoặc render.

**Chỉ mở dự án từ nguồn tin cậy.** Gói có mã JavaScript chạy khi xem trước và xuất. Hãy giữ máy chủ ở địa chỉ loopback. Không công khai máy chủ lên mạng. Mỗi máy chủ chỉ giữ một dự án tạm thời. Lưu dự án trước khi mở gói khác, tải lại trang hoặc dừng máy chủ. Bản tải xuống là bản để dùng tiếp.

## Dựng video

1. Thả tệp .derstu vào trang mở hoặc chọn **Mở dự án mẫu**.
2. Chọn cảnh bên trái hay clip trên timeline. Kéo thân clip để di chuyển và hai mép để cắt. Dùng **Tách** tại vạch phát để tạo hai clip. Kéo đường phân cách giữa các bảng để đổi kích thước. Nhấp đúp để đặt lại. Trên điện thoại, chọn **Thư viện** hoặc **Thuộc tính** để mở bảng tương ứng. Cuộn thanh công cụ theo chiều ngang để xem thêm lệnh.
3. Dùng **Thêm chữ**, sửa nội dung, phông, kích thước, màu, vị trí và thời lượng trong bảng thuộc tính. Có thể kéo chữ trực tiếp trên hình. Chọn hàng **Phụ đề** và chọn câu cần sửa để nhập lại lời và mốc thời gian tính bằng giây. Các trường ký hiệu f tính bằng khung hình.
4. Dùng **Nhập tư liệu** để chèn ảnh, video hoặc âm thanh. Chọn vai trò trong **Âm thanh** khi nhập nhạc, hiệu ứng hoặc giọng nói. Bấm biểu tượng mắt, loa hay thùng rác trên từng hàng để ẩn, tắt tiếng hay xóa. **Tắt nhạc** chỉ tác động lên các đoạn mang vai trò nhạc.
5. **Lưu .derstu** tải một bản dự án có thể mở lại. Tệp nguồn, kể cả tư liệu đã bỏ khỏi timeline, có thể vẫn nằm trong gói. Kiểm tra nội dung trước khi chia sẻ.
6. **Xuất MP4** cho phép đặt tên, chọn chất lượng và xuất cả timeline hoặc khoảng đã đánh dấu bằng **Đặt đầu** và **Đặt cuối**. Độ phân giải và tốc độ khung hình theo dự án. Xuất video không lưu thay đổi vào bản dự án.

| Phím | Thao tác |
| --- | --- |
| Space | Phát hoặc dừng khi đang ở bàn dựng |
| ← / → | Lùi hoặc tiến một khung hình. Giữ Shift để nhảy một giây |
| T / S | Thêm chữ / tách clip |
| Delete / Shift + Delete | Xóa mục / xóa khoảng và dồn các lớp |
| Ctrl hoặc ⌘ + D | Nhân đôi |
| Ctrl hoặc ⌘ + Z / Shift + Z | Hoàn tác / làm lại |
| Ctrl hoặc ⌘ + S / E | Lưu dự án / mở hộp thoại xuất |

## Render trực tiếp và tạo gói

Khi người dùng muốn xuất ngay, agent có thể chạy trực tiếp từ thư mục này, chọn tên đích mới. Lệnh dùng các chỉnh sửa và khoảng xuất đã lưu trong dự án.

```sh
npm run render -- samples/DerstuTimeline.derstu --file out/demo.mp4
ffprobe -v error -show_entries stream=codec_name,width,height,duration,nb_frames out/demo.mp4
```

Ví dụ khởi tạo, đóng gói và kiểm tra một dự án mới

```sh
node engine/cli.mjs create MyFilm --root projects --width 1080 --height 1920 --fps 30 --seconds 10
node engine/cli.mjs pack projects/myfilm --file out/MyFilm.derstu
node engine/cli.mjs validate out/MyFilm.derstu
node engine/cli.mjs unpack out/MyFilm.derstu --root projects/reopened
```

## Quy ước .derstu

Tệp là ZIP. Các tệp sau nằm ngay ở gốc, không lồng thêm thư mục tên dự án. Studio ghi phiên bản 1.1.0, đọc được 1.0.0 và chuyển đổi dự án V4 cũ tương thích trong thư mục tạm. Gói tối đa 10.000 tệp và 512 MiB sau giải nén. Mỗi lần nhập một tệp tư liệu tối đa 256 MiB.

| Đường dẫn | Nội dung |
| --- | --- |
| derstu.json | ID, phiên bản, kích thước, fps, tổng số khung hình và đường dẫn bắt buộc |
| timeline.json, settings.json | Cảnh, lớp, nguồn âm thanh, tư liệu và cấu hình render |
| src/index.tsx, src/composition.tsx | Điểm vào và cách dựng khung hình |
| src/scenes/&lt;id&gt;/scene.json, index.tsx | Tên, ID và mã React của từng cảnh |
| src/characters, cameras, environments, vfx, shared | Mã nhân vật, máy quay, bối cảnh, hiệu ứng và kiểu dùng chung trong src |
| assets/, audio/ | Tư liệu và các đường tiếng tách riêng theo vai trò |
| editor/properties.json, editor/overrides.json | Thuộc tính có thể chỉnh và trạng thái đã lưu |
| captions/captions.json | Lời, thời gian và kiểu phụ đề |
| package.json, package-lock.json, tsconfig.json | Cấu hình lấy từ mẫu của engine |

Dùng lệnh create để nhận cấu trúc đủ tệp và mã mẫu. Chỉ những đối tượng được khai báo thành lớp và gắn với mã cảnh mới chỉnh riêng được. Không thể tách tùy ý nhạc hay nhân vật từ video đã trộn. Với bản V4 cũ, việc phục hồi các đường tiếng phụ thuộc vào dữ liệu nguồn và có thể cần Python có NumPy, SciPy qua biến STUDIO_PYTHON. Khi không thể đối chiếu, Studio giữ bản phối gốc. Ảnh thu nhỏ lấy từ canvas hoặc tư liệu gốc của cảnh. Cảnh tùy biến không đọc được ảnh đại diện sẽ hiện số thứ tự.

## Kiểm thử

```sh
npm test
npm run build
npm run test:editor
```

Kiểm thử trình duyệt mở máy chủ riêng ở cổng ngẫu nhiên, dùng Chrome, thử chỉnh hình và tiếng, lưu rồi mở lại, xuất MP4, kiểm tra số khung hình, điểm ảnh và tín hiệu âm thanh.
