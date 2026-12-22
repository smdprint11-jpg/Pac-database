#!/usr/bin/env node
/**
 * Server-side helper script to generate a PBKDF2-SHA256 hash compatible with
 * worker.js, functions/api/auth/login.ts, and server.ts, plus ready-to-run
 * `wrangler d1 execute` SQL to reset the super_admin password safely.
 *
 * Usage:
 *   NEW_ADMIN_PASSWORD='PasswordKuat123!' node scripts/reset-super-admin.mjs [username]
 *
 * Never commit real passwords to git or frontend code.
 */
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const ITERATIONS = 100000;

function createPbkdf2Hash(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
  return `pbkdf2$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function sqlEscape(str) {
  return String(str).replace(/'/g, "''");
}

async function main() {
  const username = String(process.argv[2] || 'admin').trim().toLowerCase();
  let password = String(process.env.NEW_ADMIN_PASSWORD || '');

  if (!password) {
    const rl = readline.createInterface({ input, output });
    try {
      password = await rl.question(`Masukkan password baru untuk super_admin (${username}): `);
    } finally {
      rl.close();
    }
  }

  if (!password || password.length < 8) {
    console.error('Error: Password baru minimal 8 karakter.');
    process.exit(1);
  }

  const passwordHash = createPbkdf2Hash(password);
  const nowIso = new Date().toISOString();

  // Safely updates matching super_admin object inside app_state_collections.data_json
  const sql = `UPDATE app_state_collections SET data_json = (SELECT json_group_array(CASE WHEN json_extract(value, '$.role') = 'super_admin' AND lower(trim(json_extract(value, '$.username'))) = '${sqlEscape(username)}' THEN json_set(json_remove(value, '$.password', '$.password_hash'), '$.passwordHash', '${sqlEscape(passwordHash)}', '$.isActive', json('true'), '$.passwordUpdatedAt', '${sqlEscape(nowIso)}') ELSE json(value) END) FROM json_each(data_json)), updated_at = datetime('now') WHERE collection_key = 'users';`;

  console.log('\n=== PBKDF2-SHA256 Hash Generated ===');
  console.log(`Username : ${username}`);
  console.log(`Hash     : ${passwordHash}`);
  console.log('\n1) Jalankan pada Cloudflare D1 (otomatis menjadi sumber utama di worker.js & functions/api):');
  console.log(`npx wrangler d1 execute WEB_MAIN_DB --remote --command "${sql}"`);
  console.log('\n2) (Opsional) Bersihkan cache KV lama agar sinkron penuh:');
  console.log('npx wrangler kv key delete --binding=SETTINGS_KV "col:users" --remote');
  console.log('npx wrangler kv key delete --binding=SETTINGS_KV "pac_state:users" --remote');
  console.log('\nCatatan: Login ulang akan otomatis menulis ulang KV dari D1.');
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
