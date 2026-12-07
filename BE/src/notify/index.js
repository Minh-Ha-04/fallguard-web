// Điểm gửi thông báo chung: ghi log + ntfy.sh (khi cấu hình NTFY_TOPIC).
// Thêm kênh mới (SMS 4G, Email...): viết 1 file trong thư mục này có hàm send(kind, data) rồi thêm vào channels.
import { ntfyChannel } from './ntfy.js';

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
    ntfyChannel,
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
