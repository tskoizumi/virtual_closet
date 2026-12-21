// アカウント（メールアドレス＋パスワード）
// アカウントごとに「同期キー」を1つ持ち、ログインすると端末にそのキーが渡されて、クラウド同期でクローゼットが届く。
// 同期キーはパスワードから作った鍵で暗号化して保存するので、DBを見てもパスワードなしではクローゼットを開けない。
import { HttpError, json } from './gemini.js';

const ITER = 100000; // Workers の PBKDF2 の上限
const enc = new TextEncoder();

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    email TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    salt TEXT NOT NULL,
    pw_hash TEXT NOT NULL,
    key_iv TEXT NOT NULL,
    key_enc TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS login_fails (
    email TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    until INTEGER NOT NULL
  )`,
];
let ready = false;
async function ensure(db) {
  if (ready) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  ready = true;
}

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  // 512bit 取り出して、前半を照合用ハッシュ、後半を同期キーの暗号化用の鍵に使う
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, 512));
  const aes = await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { hash: b64(bits.slice(0, 32)), aes };
}

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newSyncKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('').match(/.{4}/g).join('-');
}

export function checkEmail(email) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new HttpError(400, 'メールアドレスの形式が正しくありません');
  return email;
}
function checkPassword(pw) {
  pw = String(pw || '');
  if (pw.length < 8) throw new HttpError(400, 'パスワードは8文字以上にしてください');
  if (pw.length > 200) throw new HttpError(400, 'パスワードが長すぎます');
  return pw;
}

export async function signup(db, { email, name, password }) {
  await ensure(db);
  email = checkEmail(email);
  password = checkPassword(password);
  name = String(name || '').trim().slice(0, 40);
  if (!name) throw new HttpError(400, '名前を入れてください');
  const exists = await db.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
  if (exists) throw new HttpError(409, 'このメールアドレスはもう登録されています（ログインしてください）');

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const { hash, aes } = await derive(password, salt);
  const syncKey = newSyncKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyEnc = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, enc.encode(syncKey));
  await db
    .prepare('INSERT INTO users (email, name, salt, pw_hash, key_iv, key_enc, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(email, name, b64(salt), hash, b64(iv), b64(keyEnc), Date.now())
    .run();
  return { email, name, syncKey };
}

export async function login(db, { email, password }) {
  await ensure(db);
  email = checkEmail(email);
  password = String(password || '');
  const now = Date.now();
  const fail = await db.prepare('SELECT count, until FROM login_fails WHERE email = ?').bind(email).first();
  if (fail && fail.count >= 5 && fail.until > now) {
    throw new HttpError(429, `ログインの失敗が続いたので、${Math.ceil((fail.until - now) / 60000)}分ほど待ってから試してください`);
  }
  const u = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  const { hash, aes } = await derive(password, u ? unb64(u.salt) : crypto.getRandomValues(new Uint8Array(16)));
  if (!u || !sameString(hash, u.pw_hash)) {
    const count = fail && fail.until > now ? fail.count + 1 : 1;
    await db
      .prepare('INSERT INTO login_fails (email, count, until) VALUES (?, ?, ?) ON CONFLICT (email) DO UPDATE SET count = excluded.count, until = excluded.until')
      .bind(email, count, now + 15 * 60000)
      .run();
    throw new HttpError(401, 'メールアドレスかパスワードが違います');
  }
  await db.prepare('DELETE FROM login_fails WHERE email = ?').bind(email).run();
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(u.key_iv) }, aes, unb64(u.key_enc));
  return { email, name: u.name, syncKey: new TextDecoder().decode(plain) };
}

// 認証APIの共通ラッパー
export function authHandler(fn) {
  return async (ctx) => {
    try {
      const db = ctx.env.DB;
      if (!db) throw new HttpError(503, 'サーバーにD1データベース(DB)がバインドされていません');
      let body;
      try {
        body = await ctx.request.json();
      } catch {
        throw new HttpError(400, 'リクエストがJSONではありません');
      }
      return json(await fn(db, body));
    } catch (e) {
      return json({ error: e.message || String(e) }, e instanceof HttpError ? e.status : 500);
    }
  };
}
