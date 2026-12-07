// Một kết nối MQTT duy nhất của backend tới HiveMQ. Phiên bền (clean: false + client id cố định): broker giữ
// tin QoS 1 (alert, event) trong lúc backend tắt và giao lại khi backend chạy lại.
import mqtt from 'mqtt';
import { config } from '../config.js';

let client = null;

export function topicOf(deviceId, kind) {
    return `${config.mqtt.root}/${deviceId}/${kind}`;
}

export function connectMqtt(onMessage) {
    const opts = {
        clientId: config.mqtt.clientId,
        clean: false,
        keepalive: 30,
        reconnectPeriod: 3000,
        connectTimeout: 10000,
        rejectUnauthorized: config.mqtt.rejectUnauthorized,
    };
    if (config.mqtt.username) {
        opts.username = config.mqtt.username;
        opts.password = config.mqtt.password;
    }
    client = mqtt.connect(config.mqtt.url, opts);
    client.on('connect', (ack) => {
        console.log(`[mqtt] Đã kết nối ${config.mqtt.url} (client ${config.mqtt.clientId}, phiên cũ: ${ack.sessionPresent})`);
        client.subscribe(`${config.mqtt.root}/+/+`, { qos: 1 }, (err) => {
            if (err) {
                console.error('[mqtt] Subscribe lỗi:', err.message);
            } else {
                console.log(`[mqtt] Đang nghe ${config.mqtt.root}/+/+`);
            }
        });
    });
    client.on('reconnect', () => console.log('[mqtt] Đang kết nối lại...'));
    client.on('error', (err) => console.error('[mqtt] Lỗi:', err.message));
    client.on('message', (topic, payload, packet) => {
        Promise.resolve(onMessage(topic, payload, packet)).catch((err) => {
            console.error(`[mqtt] Xử lý ${topic} lỗi:`, err.message);
        });
    });
    return client;
}

export function mqttConnected() {
    return Boolean(client && client.connected);
}

export function publishJson(topic, obj, opts = { qos: 1, retain: false }) {
    return new Promise((resolve, reject) => {
        if (!client || !client.connected) {
            reject(new Error('Backend chưa kết nối được broker MQTT'));
            return;
        }
        client.publish(topic, JSON.stringify(obj), opts, (err) => (err ? reject(err) : resolve()));
    });
}
