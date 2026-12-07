// Quản lý file firmware cho OTA (chỉ admin)
import { Router } from 'express';
import multer from 'multer';
import { requireRole } from '../middleware/auth.js';
import { listFirmware, saveFirmware, deleteFirmware, firmwareUrl } from '../services/firmwareStore.js';

const router = Router();
router.use(requireRole('admin'));

// Phân vùng OTA 1,875 MB → file lớn hơn thì không nạp được
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 0x1E0000 } });

router.get('/', async (req, res) => {
    const list = await listFirmware();
    res.json(list.map((f) => ({ ...f, url: firmwareUrl(f.file) })));
});

router.post('/', upload.single('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Chưa chọn file .bin' });
    }
    try {
        const entry = await saveFirmware(req.file.buffer, {
            version: req.body?.version, notes: req.body?.notes, uploadedBy: req.user.username,
        });
        return res.status(201).json({ ...entry, url: firmwareUrl(entry.file) });
    } catch (err) {
        return res.status(400).json({ error: err.message });
    }
});

router.delete('/:file', async (req, res) => {
    const ok = await deleteFirmware(req.params.file);
    res.status(ok ? 200 : 404).json(ok ? { ok: true } : { error: 'Không tìm thấy file' });
});

export default router;
