// Kết nối MySQL dùng chung (mysql2/promise)
import mysql from 'mysql2/promise';
import { config } from '../config.js';

export const pool = mysql.createPool({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    ...(config.db.ssl ? { ssl: config.db.ssl } : {}),
    waitForConnections: true,
    connectionLimit: 10,
    decimalNumbers: true,      // DECIMAL (confidence) trả về số, không phải chuỗi
});

export async function query(sql, params = []) {
    const [rows] = await pool.query(sql, params);
    return rows;
}
