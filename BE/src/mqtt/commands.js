// Lệnh backend → thiết bị trên topic <root>/<device_id>/cmd (QoS 1)
import { publishJson, topicOf } from './client.js';

export const COMMANDS = ['siren_off', 'siren_test', 'reboot', 'ota', 'collect_start', 'collect_stop', 'fsm_set'];

export function sendCommand(deviceId, op, args = {}) {
    if (!COMMANDS.includes(op)) {
        throw new Error(`Lệnh không hỗ trợ: ${op}`);
    }
    return publishJson(topicOf(deviceId, 'cmd'), { op, ...args });
}
