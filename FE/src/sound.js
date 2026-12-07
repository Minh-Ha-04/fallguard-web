// Âm báo bằng WebAudio + thông báo hệ điều hành (Notification API).
// Trình duyệt chỉ cho phát âm thanh sau khi người dùng đã bấm vào trang một lần (vd lúc đăng nhập).
let ctx = null;
let timer = null;

export function unlockAudio() {
    if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (ctx.state === 'suspended') {
        ctx.resume();
    }
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }
}

function beep() {
    if (!ctx) {
        return;
    }
    // 2 nốt cao – thấp, dễ phân biệt với tiếng khác trong phòng
    [[988, 0], [740, 0.25]].forEach(([f, at]) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        g.gain.value = 0.25;
        o.connect(g);
        g.connect(ctx.destination);
        o.start(ctx.currentTime + at);
        o.stop(ctx.currentTime + at + 0.22);
    });
}

export function startAlarmSound() {
    if (timer) {
        return;
    }
    beep();
    timer = setInterval(beep, 1200);
}

export function stopAlarmSound() {
    clearInterval(timer);
    timer = null;
}

export function systemNotify(title, body) {
    if ('Notification' in window && Notification.permission === 'granted') {
        try {
            new Notification(title, { body, requireInteraction: true, tag: title + body });
        } catch {
            // một số trình duyệt chỉ cho Notification qua service worker – bỏ qua
        }
    }
}
