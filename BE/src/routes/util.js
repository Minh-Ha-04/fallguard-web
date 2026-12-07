// Tiện ích chung cho route: kiểm tra dữ liệu (zod) và phân trang
import { z } from 'zod';

export function parseBody(schema, req, res) {
    const r = schema.safeParse(req.body ?? {});
    if (!r.success) {
        res.status(400).json({ error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
        return null;
    }
    return r.data;
}

export function pageOf(req) {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 20));
    return { page, pageSize, offset: (page - 1) * pageSize };
}

export const idParam = z.coerce.number().int().positive();
