import Dexie from 'dexie';
import { dayKey } from './day.js';

// データはまず端末のブラウザ内(IndexedDB)に保存される。
// クラウド同期をONにすると、変更が sync.js 経由でサーバーのD1にも反映される。
export const db = new Dexie('virtual_closet');
db.version(1).stores({
  items: 'id, category, createdAt, lastWornAt, wearCount',
  outfits: 'id, createdAt',
  kv: 'key',
});
// 処理待ちの登録キュー（リロードしても続きから再開するため）
db.version(2).stores({
  jobs: 'id, createdAt',
});
// クラウド同期用: 削除の記録（サーバーに送ったら消す）
db.version(3).stores({
  tombstones: 'key',
});

// ---- 同期のための変更追跡 ----
// 端末での作成・更新には updatedAt と _dirty=1（未送信）を付け、削除は tombstones に記録する。
// サーバーから取り込む書き込みは markSyncTx() したトランザクション内で行い、追跡しない。
export const SYNC_TABLES = ['items', 'outfits', 'kv'];
export const SYNC_KV_KEYS = ['profile', 'personPhoto'];
export const changes = new EventTarget();

export function markSyncTx() {
  if (Dexie.currentTransaction) Dexie.currentTransaction.__sync = true;
}
function isSyncTx(tx) {
  for (let t = tx; t; t = t.parent) if (t.__sync) return true;
  return false;
}
function tracked(table, key) {
  return table !== 'kv' || SYNC_KV_KEYS.includes(key);
}
function notify(tx) {
  if (tx.__notify) return;
  tx.__notify = true;
  tx.on('complete', () => changes.dispatchEvent(new Event('change')));
}
for (const name of SYNC_TABLES) {
  const table = db.table(name);
  table.hook('creating', function (pk, obj, tx) {
    if (isSyncTx(tx) || !tracked(name, pk ?? obj.id ?? obj.key)) return;
    obj.updatedAt = Date.now();
    obj._dirty = 1;
    notify(tx);
  });
  table.hook('updating', function (mods, pk, obj, tx) {
    if (isSyncTx(tx) || !tracked(name, pk)) return;
    notify(tx);
    return { updatedAt: Date.now(), _dirty: 1 };
  });
  table.hook('deleting', function (pk, obj, tx) {
    if (isSyncTx(tx) || !tracked(name, pk)) return;
    const at = Date.now();
    tx.on('complete', () => {
      db.tombstones
        .put({ key: `${name}:${pk}`, collection: name, id: pk, updatedAt: at })
        .then(() => changes.dispatchEvent(new Event('change')))
        .catch(() => {});
    });
  });
}

export function newId() {
  return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-2);
}

export async function getKV(key, fallback = null) {
  const row = await db.kv.get(key);
  return row ? row.value : fallback;
}
export async function setKV(key, value) {
  await db.kv.put({ key, value });
}

export const DEFAULT_PROFILE = {
  persona: 'balance',
  styleNotes: '',
  city: '東京',
  photoMode: 'ai', // ai: AIで商品写真化＋透過 / cutout: 背景切り抜きのみ / none: そのまま
  recentDays: 3,
  modelGender: 'auto', // 商品写真のモデル: auto / mens / womens
};

export async function getProfile() {
  return { ...DEFAULT_PROFILE, ...(await getKV('profile', {})) };
}

export async function markWorn(itemIds, when = Date.now()) {
  const prev = {};
  await db.transaction('rw', db.items, async () => {
    for (const id of itemIds) {
      const it = await db.items.get(id);
      if (!it) continue;
      // 同じ日にもう記録した服は数えない（コーデで決めたあと、服のページでも押すと2回になっていた）
      if (it.lastWornAt && dayKey(it.lastWornAt) === dayKey(when)) continue;
      prev[id] = it.lastWornAt || null;
      await db.items.update(id, { wearCount: (it.wearCount || 0) + 1, lastWornAt: when });
    }
  });
  return prev; // 実際に数えた服と、取り消すときに戻す前の最終着用日
}

// instead: 先に決めていた今日のコーデ。差し替えるときは、その記録を取り消してから書く
export async function wearOutfit(outfit, instead) {
  const when = Date.now();
  await db.transaction('rw', db.items, db.outfits, async () => {
    if (instead) await unwearOutfit(instead);
    const wornPrev = await markWorn([...outfit.itemIds, ...(outfit.fixedIds || [])], when);
    await db.outfits.update(outfit.id, { worn: true, wornAt: when, wornPrev });
  });
}
// 「これ着る」の取り消し。そのあと別の記録で着た日が進んでいる服は、回数だけ戻す
export async function unwearOutfit(outfit) {
  await db.transaction('rw', db.items, db.outfits, async () => {
    for (const [id, before] of Object.entries(outfit.wornPrev || {})) {
      const it = await db.items.get(id);
      if (!it) continue;
      const mods = { wearCount: Math.max(0, (it.wearCount || 0) - 1) };
      if (it.lastWornAt === outfit.wornAt) mods.lastWornAt = before;
      await db.items.update(id, mods);
    }
    await db.outfits.update(outfit.id, { worn: false, wornAt: null, wornPrev: null });
  });
}

export function compactItem(it) {
  return {
    id: it.id,
    name: it.name,
    brand: it.brand || undefined,
    category: it.category,
    subcategory: it.subcategory,
    colors: it.colors,
    material: it.material,
    pattern: it.pattern,
    formality: it.formality,
    warmth: it.warmth,
    styling: it.stylingNotes || undefined, // 本人の着こなし方（袖のまくり方など）
  };
}
