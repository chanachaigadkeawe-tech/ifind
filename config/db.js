require('dotenv').config();
const fs = require('fs');
const mysql = require('mysql2/promise');

function sslOption() {
  if (process.env.DB_SSL !== '1') return undefined;
  if (process.env.DB_CA) {
    return { ca: fs.readFileSync(process.env.DB_CA, 'utf8') };
  }
  return { rejectUnauthorized: false }; // Aiven/คลาวด์: เข้ารหัสแล้ว แต่ไม่ตรวจใบรับรอง (ใส่ DB_CA เพื่อตรวจ)
}

function baseConfig(withDb = true) {
  const cfg = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    charset: 'utf8mb4',
    timezone: '+07:00',
    dateStrings: true,
    ssl: sslOption(),
  };
  if (withDb) cfg.database = process.env.DB_NAME || 'ifind';
  return cfg;
}

const pool = mysql.createPool({
  ...baseConfig(true),
  waitForConnections: true,
  connectionLimit: 10,
  multipleStatements: false,
});
// ให้ NOW()/CURRENT_TIMESTAMP ของฐานข้อมูลเป็นเวลาไทยทุกการเชื่อมต่อ
pool.pool.on('connection', (conn) => conn.query("SET time_zone = '+07:00'"));

module.exports = { pool, baseConfig };
