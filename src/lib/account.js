// ログイン状態（端末のlocalStorageに名前とメールだけ覚える）
// ログイン = サーバーからアカウントの同期キーを受け取り、クラウド同期をそのキーで始めること。
import { api } from './api.js';
import { db, markSyncTx } from './db.js';
import { setSyncKey, syncNow, getSyncKey } from './sync.js';

const LS = 'vc_account';
const LS_GUEST = 'vc_guest';
const listeners = new Set();

function read() {
  try {
    return JSON.parse(localStorage.getItem(LS) || 'null');
  } catch {
    return null;
  }
}
let account = read();
// 同期キーが消えている（同期OFFにした等）ならログアウト扱い
if (account && !getSyncKey()) account = null;
// ログイン機能ができる前から同期キーで使っていた端末は、いきなりログイン画面にしない
try {
  if (!account && getSyncKey() && localStorage.getItem(LS_GUEST) === null) localStorage.setItem(LS_GUEST, '1');
} catch {}

function set(a) {
  account = a;
  try {
    if (a) localStorage.setItem(LS, JSON.stringify(a));
    else localStorage.removeItem(LS);
  } catch {}
  listeners.forEach((l) => l(account));
}

export function getAccount() {
  return account;
}
export function subscribeAccount(fn) {
  listeners.add(fn);
  fn(account);
  return () => listeners.delete(fn);
}

// ログイン機能ができる前からこの端末に服を入れていた人も、いきなりログイン画面にしない
export async function adoptExistingData() {
  if (account || isGuest()) return;
  if ((await db.items.count()) > 0) setGuest(true);
}

export function isGuest() {
  try {
    return localStorage.getItem(LS_GUEST) === '1';
  } catch {
    return false;
  }
}
export function setGuest(v) {
  try {
    if (v) localStorage.setItem(LS_GUEST, '1');
    else localStorage.removeItem(LS_GUEST);
  } catch {}
  listeners.forEach((l) => l(account));
}

async function enter(res) {
  await setSyncKey(res.syncKey);
  set({ email: res.email, name: res.name });
  setGuest(false);
}

export async function login(email, password) {
  await enter(await api('auth/login', { email, password }));
}
export async function signup(name, email, password) {
  await enter(await api('auth/signup', { name, email, password }));
}

// ログアウト: 未送信の変更を送ってから、この端末のクローゼットを消す（次に使う人に見えないように）
export async function logout() {
  await syncNow();
  const unsent =
    (await db.items.filter((x) => x._dirty === 1).count()) + (await db.outfits.filter((x) => x._dirty === 1).count()) + (await db.tombstones.count());
  if (unsent) throw new Error(`まだサーバーに送れていない変更が${unsent}件あります。通信できる所でもう一度ログアウトしてください`);
  await setSyncKey('');
  await db.transaction('rw', db.items, db.outfits, db.kv, db.tombstones, db.jobs, async () => {
    markSyncTx();
    await db.items.clear();
    await db.outfits.clear();
    await db.kv.where('key').anyOf(['profile', 'personPhoto']).delete();
    await db.jobs.clear();
  });
  await db.tombstones.clear();
  set(null);
}
