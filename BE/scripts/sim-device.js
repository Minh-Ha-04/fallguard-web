// Giả lập 1 thiết bị: gửi status / telemetry / alert / event theo đúng định dạng firmware và nhận lệnh cmd.
// Dùng để thử backend + web khi không có phần cứng.
//   npm run sim                 → thiết bị "sim-01"
//   npm run sim -- sim-02       → thiết bị khác
// Gõ lệnh rồi Enter:  f = ngã (nghi ngờ → cảnh báo sau thời gian xác nhận, mặc định 4 s)   s = SOS   c = nghi ngờ rồi huỷ
//                     w / i / r = đi / đứng yên / chạy          x = mất kết nối đột ngột (LWT)   q = thoát
// Thu thập dữ liệu (lệnh collect_start từ web): sinh dữ liệu 100 Hz giả theo hoạt động hiện tại, topic raw.
import readline from 'node:readline';
import mqtt from 'mqtt';
import { config } from '../src/config.js';

const id = process.argv[2] || 'sim-01';
const root = config.mqtt.root;
const t = (k) => `${root}/${id}/${k}`;
const FW = 'sim-1.0.0';
const LABELS = ['Walk', 'Run', 'Idle', 'Trans', 'Fall'];

let activity = 'Idle';       // hoạt động hiện tại
let fsm = 'NORMAL';
let seen = 0;
let confirmMs = 4000;        // thời gian xác nhận ngã (lệnh fsm_set), 0 = báo ngay
let phaseN = 8;              // số lần của pha xác nhận đang chạy
let siren = 0;
let alarms = 0;
let posture = 'standing';
let seq = 0;
const startMs = Date.now();
let rec = null;              // phiên thu thập đang chạy: { id, idx, timer, stopAt }

const simUser = process.env.MQTT_SIM_USERNAME || config.mqtt.username;
const simPass = process.env.MQTT_SIM_PASSWORD || config.mqtt.password;
const client = mqtt.connect(config.mqtt.url, {
    clientId: `fallguard-sim-${id}-${Math.random().toString(16).slice(2, 8)}`,
    keepalive: 10,
    rejectUnauthorized: config.mqtt.rejectUnauthorized,
    ...(simUser ? { username: simUser, password: simPass } : {}),
    will: { topic: t('status'), payload: '{"online":false}', qos: 1, retain: true },
});

function pub(kind, obj, qos = 1, retain = false) {
    client.publish(t(kind), JSON.stringify(obj), { qos, retain });
}

function probs(label) {
    const p = [0.02, 0.02, 0.02, 0.02, 0.02];
    p[LABELS.indexOf(label)] = 0.92;
    return p;
}

function telemetry() {
    seq += 1;
    const label = activity;
    const tilt = posture === 'lying' ? 80 + Math.random() * 5 : 5 + Math.random() * 5;
    const ay = posture === 'lying' ? -0.15 : -0.98;
    const az = posture === 'lying' ? -0.98 : -0.19;
    const jitter = () => (Math.random() - 0.5) * (label === 'Walk' ? 0.3 : label === 'Run' ? 0.8 : 0.02);
    pub('telemetry', {
        seq, up_ms: Date.now() - startMs, epoch: Math.floor(Date.now() / 1000), src: 'sim', label,
        p: probs(label), tilt: Number(tilt.toFixed(1)), posture,
        acc: [jitter(), ay + jitter(), az + jitter()], gyr: [jitter() * 50, jitter() * 50, jitter() * 50],
        acc_raw: [jitter(), ay, az], fsm, seen, n_confirm: fsm === 'CONFIRMING' ? phaseN : confirmMs / 500, confirm_ms: confirmMs, alarms, lat_ms: 6.5, rssi: -55, siren,
        t_ms: Date.now(), dropped: 0, missed: 0, imu_err: 0, rec: rec ? rec.id : 0,
    }, 0);
}

// 1 mẫu 6 trục int16 (giống firmware: ±8 g → 4096 LSB/g, ±500 °/s → 65,5 LSB/(°/s))
function rawSample(i) {
    const tt = i / 100;
    const amp = { Walk: 0.35, Run: 1.0, Idle: 0.02, Trans: 0.2, Fall: 1.5 }[activity] ?? 0.05;
    const f = activity === 'Run' ? 2.8 : 1.8;
    const noise = () => (Math.random() - 0.5) * 0.04;
    const lying = posture === 'lying';
    const a = [
        amp * 0.3 * Math.sin(2 * Math.PI * f * tt) + noise(),
        (lying ? -0.15 : -0.98) + amp * Math.sin(2 * Math.PI * f * 2 * tt) + noise(),
        (lying ? -0.98 : -0.19) + amp * 0.5 * Math.cos(2 * Math.PI * f * tt) + noise(),
    ];
    const g = [
        amp * 60 * Math.sin(2 * Math.PI * f * tt + 1) + noise() * 100,
        amp * 30 * Math.sin(2 * Math.PI * f * tt) + noise() * 100,
        amp * 80 * Math.cos(2 * Math.PI * f * tt) + noise() * 100,
    ];
    return [...a.map((v) => Math.round(v * 4096)), ...g.map((v) => Math.round(v * 65.5))];
}

function collectStart(id, maxS) {
    collectStop(false);
    console.log(`→ Bắt đầu thu thập dữ liệu, phiên #${id}`);
    rec = { id, idx: 0, stopAt: Date.now() + (maxS || 600) * 1000 };
    rec.timer = setInterval(() => {
        if (Date.now() >= rec.stopAt) {
            collectStop(true);
            return;
        }
        const d = [];
        const i0 = rec.idx;
        for (let k = 0; k < 25; k++) {
            d.push(...rawSample(rec.idx));
            rec.idx += 1;
        }
        pub('raw', { id: rec.id, i0, d }, 0);
    }, 250);
}

function collectStop(sendEnd) {
    if (!rec) {
        return;
    }
    clearInterval(rec.timer);
    if (sendEnd) {
        pub('raw', { id: rec.id, end: 1, samples: rec.idx }, 0);
        console.log(`→ Kết thúc thu thập, phiên #${rec.id}: ${rec.idx} mẫu`);
    }
    rec = null;
}

function fallAlarm() {
    fsm = 'NORMAL';
    seen = 0;
    alarms += 1;
    siren = alarms;
    pub('alert', { n: alarms, type: 'fall', conf: 0.93, tilt: 82.4, epoch: Math.floor(Date.now() / 1000), up_ms: Date.now() - startMs });
    console.log(`→ CẢNH BÁO NGÃ #${alarms} (còi đang kêu)`);
}

// Ngã: pha xác nhận dài confirmMs (giống firmware); confirmMs = 0 → báo ngay, không có nghi ngờ
function fall() {
    activity = 'Fall';
    posture = 'lying';
    setTimeout(() => { activity = 'Idle'; }, 1000);
    const n = confirmMs / 500;
    if (n === 0) {
        console.log('→ Ngã: báo ngay (thời gian xác nhận = 0)');
        fallAlarm();
        return;
    }
    console.log(`→ Ngã: đang xác nhận (CONFIRMING ${confirmMs / 1000} s)...`);
    fsm = 'CONFIRMING';
    phaseN = n;
    let k = 0;
    const timer = setInterval(() => {
        k += 1;
        seen = k;
        if (k >= n) {
            clearInterval(timer);
            fallAlarm();
        }
    }, 500);
}

function cancel() {
    console.log('→ Nghi ngờ ngã rồi đứng dậy đi lại (FSM huỷ)');
    fsm = 'CONFIRMING';
    activity = 'Fall';
    setTimeout(() => {
        activity = 'Walk';
        fsm = 'NORMAL';
    }, 1500);
}

function sos() {
    alarms += 1;
    siren = alarms;
    pub('alert', { n: alarms, type: 'sos', tilt: 8.0, epoch: Math.floor(Date.now() / 1000), up_ms: Date.now() - startMs });
    console.log(`→ SOS #${alarms} (còi đang kêu)`);
}

client.on('connect', () => {
    console.log(`Thiết bị giả lập ${id} đã nối ${config.mqtt.url}, topic ${root}/${id}/...`);
    client.subscribe(t('cmd'), { qos: 1 });
    pub('status', { online: true, id, net: 'sim', op: 'simulator', ip: '127.0.0.1', rssi: -55, fw: FW,
        source: 'sim', model: 'small_g', ai_ok: 1 }, 1, true);
    pub('event', { type: 'boot', fw: FW });
});

client.on('message', (topic, buf) => {
    let m;
    try {
        m = JSON.parse(buf.toString());
    } catch {
        return;
    }
    console.log('← Lệnh:', m);
    if (m.op === 'siren_off' && siren) {
        const n = siren;
        siren = 0;
        pub('event', { type: 'siren_off', by: m.by || 'web', n });
    } else if (m.op === 'siren_test') {
        console.log('   (kêu thử 1 s)');
    } else if (m.op === 'fsm_set') {
        confirmMs = Math.min(30000, Math.max(0, Math.round(Number(m.confirm_ms) / 500) * 500 || 0));
        console.log(`   thời gian xác nhận ngã = ${confirmMs / 1000} s${confirmMs === 0 ? ' (báo ngay)' : ''}`);
    } else if (m.op === 'reboot') {
        pub('event', { type: 'boot', fw: FW, reason: 'reboot' });
    } else if (m.op === 'collect_start') {
        collectStart(Number(m.id), Number(m.max_s));
    } else if (m.op === 'collect_stop') {
        collectStop(true);
    } else if (m.op === 'ota') {
        setTimeout(() => pub('event', { type: 'ota_ok', fw: m.version || 'sim-ota' }), 3000);
    }
});

setInterval(() => client.connected && telemetry(), 500);
setInterval(() => client.connected && pub('status', { online: true, id, net: 'sim', op: 'simulator', ip: '127.0.0.1',
    rssi: -55, fw: FW, source: 'sim', model: 'small_g', ai_ok: 1, uptime_s: Math.floor((Date.now() - startMs) / 1000) }, 1, true), 60000);

const rl = readline.createInterface({ input: process.stdin });
console.log('Lệnh: f = ngã, s = SOS, c = nghi ngờ rồi huỷ, w/i/r = đi/đứng yên/chạy, b = bấm nút tắt còi, x = mất kết nối, q = thoát');
rl.on('line', (line) => {
    const k = line.trim().toLowerCase();
    if (k === 'f') fall();
    else if (k === 's') sos();
    else if (k === 'c') cancel();
    else if (k === 'w') { activity = 'Walk'; posture = 'standing'; }
    else if (k === 'i') { activity = 'Idle'; }
    else if (k === 'r') { activity = 'Run'; posture = 'standing'; }
    else if (k === 'b' && siren) { const n = siren; siren = 0; pub('event', { type: 'siren_off', by: 'device', n }); }
    else if (k === 'x') { console.log('Ngắt đột ngột → broker sẽ gửi LWT offline'); client.stream.destroy(); process.exit(0); }
    else if (k === 'q') {
        pub('status', { online: false }, 1, true);
        client.end(false, () => process.exit(0));
    }
});
