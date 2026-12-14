import { zipSync, strToU8 } from 'fflate';
import { db } from './db.js';

// クローゼットを「登録用データ」と同じ形のZIPに書き出す（読み込み用JSONの逆）
//   README.md / item_data.txt / group.txt
//   01_<名前>/01_main.png, 02_背面.jpg ... と tag.txt
const TAG_KEYS = ['name', 'brand', 'brandConfidence', 'category', 'subcategory', 'colors', 'material', 'pattern', 'formality', 'warmth', 'seasons', 'notes', 'details', 'shownSide', 'backDetail'];
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const ROLE_OF = { 背面: 'back', 着用: 'worn' };

const safeName = (s) => (s || 'item').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
const pad = (n) => String(n).padStart(2, '0');
const ext = (b) => EXT[b?.type] || 'png';

function tagOf(it) {
  const t = {};
  for (const k of TAG_KEYS) t[k] = it[k] ?? (k === 'colors' || k === 'seasons' || k === 'details' ? [] : '');
  if (it.stylingNotes) t.styling = it.stylingNotes;
  return t;
}

export async function exportClosetZip() {
  const items = (await db.items.toArray()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const files = {};
  const itemData = [];
  const groups = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const dir = `${pad(i + 1)}_${safeName(it.name)}`;
    const shots = [];
    if (it.image instanceof Blob) shots.push({ blob: it.image, role: 'main', label: '正面' });
    for (const g of it.gallery || []) if (g.image instanceof Blob) shots.push({ blob: g.image, role: ROLE_OF[g.label] || 'detail', label: g.label || 'ディテール' });
    for (const p of it.photos || []) if (p.image instanceof Blob) shots.push({ blob: p.image, role: p.role, label: p.label || p.role, note: p.note, original: true });

    const photos = [];
    for (let j = 0; j < shots.length; j++) {
      const s = shots[j];
      const name = `${pad(j + 1)}_${safeName(s.original ? `元写真_${s.label}` : s.label)}.${ext(s.blob)}`;
      files[`${dir}/${name}`] = new Uint8Array(await s.blob.arrayBuffer());
      photos.push({ file: `${dir}/${name}`, role: s.role, label: s.label, ...(s.note ? { note: s.note } : {}) });
    }
    const tag = tagOf(it);
    files[`${dir}/tag.txt`] = strToU8(JSON.stringify(tag, null, 2));
    itemData.push(tag);
    groups.push({ item: dir, photos });
  }

  const date = new Date().toISOString().slice(0, 10);
  files['item_data.txt'] = strToU8(JSON.stringify(itemData, null, 2));
  files['group.txt'] = strToU8(JSON.stringify(groups, null, 2));
  files['README.md'] = strToU8(
    `# NANIKIRU 書き出しデータ (${date})\n- ${items.length}点。フォルダごとに写真と tag.txt（アイテム情報）。\n- item_data.txt: 全アイテムの情報 / group.txt: 写真の役割（main・back・detail・worn など）\n- 「元写真_」で始まる画像は登録時に撮った元の写真。\n`
  );

  // 画像はもともと圧縮済みなので無圧縮で速く固める
  const zip = zipSync(files, { level: 0 });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
  a.download = `closet-export-${date}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return items.length;
}
