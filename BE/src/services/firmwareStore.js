// Lưu file firmware (.bin) cho OTA trong data/firmware/, thông tin trong data/firmware/index.json
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

export const FIRMWARE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/firmware');
const INDEX = path.join(FIRMWARE_DIR, 'index.json');

async function readIndex() {
    try {
        return JSON.parse(await fs.readFile(INDEX, 'utf8'));
    } catch {
        return [];
    }
}

async function writeIndex(list) {
    await fs.mkdir(FIRMWARE_DIR, { recursive: true });
    await fs.writeFile(INDEX, JSON.stringify(list, null, 2));
}

// Ảnh firmware ESP-IDF: header 24 byte + header đoạn 8 byte, rồi esp_app_desc_t (magic 0xABCD5432,
// version ở byte 16..47 của cấu trúc). Đọc được thì biết phiên bản mà không cần người dùng nhập.
export function readAppVersion(buf) {
    if (buf.length < 112 || buf[0] !== 0xE9 || buf.readUInt32LE(32) !== 0xABCD5432) {
        return null;
    }
    return buf.subarray(48, 80).toString('utf8').replace(/\0.*$/s, '').trim() || null;
}

// ESP-IDF gắn SHA-256 của ảnh vào 32 byte cuối file (byte 23 của header = 1). Firmware so mã này với
// esp_partition_get_sha256() của phân vùng vừa ghi. Trả null nếu file không có mã gắn kèm (khi đó không kiểm).
export function readImageDigest(buf) {
    if (buf.length < 64 || buf[23] !== 1) {
        return null;
    }
    const digest = buf.subarray(buf.length - 32);
    const calc = crypto.createHash('sha256').update(buf.subarray(0, buf.length - 32)).digest();
    return calc.equals(digest) ? digest.toString('hex') : null;
}

export async function listFirmware() {
    return (await readIndex()).sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
}

export async function findFirmware(file) {
    return (await readIndex()).find((f) => f.file === file) || null;
}

export async function saveFirmware(buf, { version, notes, uploadedBy }) {
    const appVersion = readAppVersion(buf);
    if (!appVersion) {
        throw new Error('File không phải ảnh firmware ESP32 hợp lệ (cần build/fall_detector.bin)');
    }
    const ver = (version || appVersion).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 32);
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const file = `fall_detector_${ver}_${sha256.slice(0, 8)}.bin`;
    await fs.mkdir(FIRMWARE_DIR, { recursive: true });
    await fs.writeFile(path.join(FIRMWARE_DIR, file), buf);
    const list = (await readIndex()).filter((f) => f.file !== file);
    const entry = {
        file, version: ver, app_version: appVersion, sha256, image_sha256: readImageDigest(buf), size: buf.length,
        notes: notes || '', uploaded_by: uploadedBy, uploaded_at: new Date().toISOString(),
    };
    list.push(entry);
    await writeIndex(list);
    return entry;
}

export async function deleteFirmware(file) {
    const list = await readIndex();
    if (!list.some((f) => f.file === file)) {
        return false;
    }
    await fs.rm(path.join(FIRMWARE_DIR, path.basename(file)), { force: true });
    await writeIndex(list.filter((f) => f.file !== file));
    return true;
}

function signFirmware(file, exp) {
    return crypto.createHmac('sha256', config.ota.signSecret)
        .update(`${file}:${exp}`)
        .digest('hex')
        .slice(0, 16);
}

export function verifyFirmwareSignature(file, expRaw, sigRaw) {
    const exp = Number(expRaw);
    if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) {
        return false;
    }
    if (typeof sigRaw !== 'string' || sigRaw.length !== 16) {
        return false;
    }
    const expected = signFirmware(file, exp);
    try {
        return crypto.timingSafeEqual(Buffer.from(sigRaw, 'utf8'), Buffer.from(expected, 'utf8'));
    } catch {
        return false;
    }
}

export function firmwareUrl(file) {
    const base = `${config.publicUrl}/fw/${encodeURIComponent(file)}`;
    if (!config.ota.requireSigned) {
        return base;
    }
    const exp = Math.floor(Date.now() / 1000) + config.ota.urlTtlSec;
    return `${base}?exp=${exp}&sig=${signFirmware(file, exp)}`;
}
