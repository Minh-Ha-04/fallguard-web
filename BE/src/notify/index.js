// Điểm gửi thông báo chung. Hiện chỉ có kênh web (Socket.IO + âm báo/Notification trên trình duyệt, phát trong
// ingest/alertService) và ghi log. Sau này thêm kênh SMS (module 4G) / Telegram: viết 1 file trong thư mục này
// có hàm send(kind, data) rồi thêm vào mảng channels – không cần sửa chỗ khác.
const channels = [
    {
        name: 'log',
        send(kind, data) {
            if (kind === 'alert') {
                const who = data.wearer_name || 'chưa gán người đeo';
                console.log(`[notify] CẢNH BÁO ${data.alert_type.toUpperCase()} – thiết bị ${data.device_id} (${who})`);
            } else if (kind === 'remind') {
                console.log(`[notify] Nhắc lại: cảnh báo #${data.id} chưa xử lý`);
            } else if (kind === 'offline') {
                console.log(`[notify] Thiết bị ${data.device_id} mất kết nối`);
            }
        },
    },
];

export async function notify(kind, data) {
    for (const ch of channels) {
        try {
            await ch.send(kind, data);
        } catch (err) {
            console.error(`[notify] Kênh ${ch.name} lỗi:`, err.message);
        }
    }
}
