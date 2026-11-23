# Nguồn mã và phạm vi tích hợp

Ứng dụng được nhập từ phamtuPT/ttnm-office-agent tại commit `1248e7c8efe04dcd8ec7159448f7e6d25505312d` ngày 23/11/2026. Giấy phép Apache-2.0 được giữ trong LICENSE. Các commit có tiền tố import ghi nhận việc nhập lại mã nguồn.

Nguồn [ttnm-office-agent](https://github.com/phamtuPT/ttnm-office-agent/tree/1248e7c8efe04dcd8ec7159448f7e6d25505312d).

Phần backend, frontend và dịch vụ hỗ trợ được nhập để công cụ Office có thể chạy qua luồng ứng dụng và kiểm thử tích hợp. Phần hoàn thiện của Thức gồm hồ sơ tác vụ, HTA, GOMS/KLM, bộ xuất tệp mẫu, sửa lỗi bảo toàn metadata khi sắp xếp Excel, kiểm thử tính toàn vẹn và báo cáo bàn giao trong docs/thuc. Phần thu số đo baseline người dùng được hoãn theo yêu cầu để ưu tiên code.

Các số liệu trong docs/EVAL.md và trạng thái trong docs/PHAN_CONG.md được kế thừa từ repo nguồn. Kết quả chạy lại tại repo này được ghi riêng trong docs/thuc/VALIDATION.md với lệnh, môi trường và giới hạn của lượt kiểm tra.
