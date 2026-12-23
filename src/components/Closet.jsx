import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, markWorn } from '../lib/db.js';
import { CATEGORY_LABEL, SLEEP_DAYS, idleDays } from '../lib/rules.js';
import { Chips, Modal, Thumb } from './ui.jsx';
import ItemEditor from './ItemEditor.jsx';
import ItemPage from './ItemPage.jsx';
import AddItem, { useUploadJobs } from './AddItem.jsx';
import { enqueueRedo } from '../lib/uploadQueue.js';
import { PHOTO_VERSION } from '../lib/productPhoto.js';
import DetectFromPhoto from './DetectFromPhoto.jsx';

const SORTS = [
  { value: 'new', label: '新しい順' },
  { value: 'old', label: '古い順' },
  { value: 'name', label: '名前順' },
  { value: 'brand', label: 'ブランド順' },
  { value: 'often', label: 'よく着る順' },
  { value: 'few', label: 'あまり着ない順' },
  { value: 'unworn', label: '眠っている順' },
  { value: 'formal', label: 'きれいめ順' },
];
const SEASONS = [
  { value: '', label: 'すべての季節' },
  { value: 'spring', label: '春' },
  { value: 'summer', label: '夏' },
  { value: 'autumn', label: '秋' },
  { value: 'winter', label: '冬' },
];
const isSleeping = (i) => !i.isFixed && idleDays(i) >= SLEEP_DAYS;
const ja = (a, b) => String(a || '').localeCompare(String(b || ''), 'ja');

function daysAgo(t) {
  if (!t) return '未着用';
  const d = Math.floor((Date.now() - t) / 86400000);
  return d === 0 ? '今日' : `${d}日前`;
}

export default function Closet({ addFiles, onAddHandled }) {
  const items = useLiveQuery(() => db.items.toArray(), []) || [];
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState('new');
  const [q, setQ] = useState('');
  const [season, setSeason] = useState('');
  const [sleepOnly, setSleepOnly] = useState(false);
  const filtered = q.trim() || season || sleepOnly || cat;
  const clearFilters = () => { setQ(''); setSeason(''); setSleepOnly(false); setCat(''); };
  const [viewingId, setViewingId] = useState(null);
  const viewing = viewingId ? items.find((i) => i.id === viewingId) : null;
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const showAdd = adding || (addFiles && addFiles.length > 0);
  const jobs = useUploadJobs();
  const pending = jobs.filter((j) => ['working', 'waiting', 'grouping'].includes(j.status)).length;
  const jobErrors = jobs.filter((j) => j.status === 'error').length;
  const confirming = jobs.filter((j) => j.status === 'confirm').length;
  const unchecked = items.filter((i) => i.unchecked).length;
  const oldPhotos = items.filter((i) => (i.photoVersion || 0) < PHOTO_VERSION);

  const list = useMemo(() => {
    let l = cat === 'unchecked' ? items.filter((i) => i.unchecked) : cat ? items.filter((i) => i.category === cat) : items;
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length) {
      l = l.filter((i) => {
        const hay = [i.name, i.brand, i.subcategory, i.material, i.pattern, ...(i.colors || [])].join(' ').toLowerCase();
        return words.every((w) => hay.includes(w));
      });
    }
    if (season) l = l.filter((i) => (i.seasons || []).includes(season));
    if (sleepOnly) l = l.filter(isSleeping);
    l = [...l];
    const newest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
    const by = {
      new: newest,
      old: (a, b) => -newest(a, b),
      name: (a, b) => ja(a.name, b.name),
      brand: (a, b) => (!a.brand - !b.brand) || ja(a.brand, b.brand) || ja(a.name, b.name),
      often: (a, b) => (b.wearCount || 0) - (a.wearCount || 0) || newest(a, b),
      few: (a, b) => (a.wearCount || 0) - (b.wearCount || 0) || newest(a, b),
      unworn: (a, b) => (a.lastWornAt || 0) - (b.lastWornAt || 0) || newest(a, b),
      formal: (a, b) => (b.formality || 0) - (a.formality || 0) || newest(a, b),
    };
    l.sort(by[sort] || newest);
    return l;
  }, [items, cat, sort, q, season, sleepOnly]);

  const counts = useMemo(() => {
    const c = {};
    items.forEach((i) => (c[i.category] = (c[i.category] || 0) + 1));
    return c;
  }, [items]);

  const sleeping = items.filter(isSleeping).length;

  return (
    <section>
      <div className="page-head">
        <div>
          <h2 className="title">クローゼット</h2>
          <p className="muted">{items.length}点{sleeping > 0 && `、うち${sleeping}点が${SLEEP_DAYS}日以上眠っています`}</p>
        </div>
        <div className="row wrap head-actions">
          <button className="btn" onClick={() => setDetecting(true)}>コーデ写真から</button>
          <button className="btn btn-primary" onClick={() => setAdding(true)}>服を追加</button>
        </div>
      </div>

      {(pending > 0 || jobErrors > 0 || confirming > 0) && (
        <button className="upload-banner" onClick={() => setAdding(true)}>
          {pending > 0 && <span className="spinner" />}
          <span>{confirming > 0 ? `同じ服か確認待ち ${confirming}件（タップ）` : ''}{pending > 0 ? ` ${pending}点を処理中…` : ''}{jobErrors > 0 ? ` 失敗${jobErrors}点（タップで確認）` : ''}</span>
        </button>
      )}

      {oldPhotos.length > 0 && pending === 0 && (
        <div className="redo-box">
          <span className="small">{oldPhotos.length}点が公式ブティック風の撮り直し前の写真です</span>
          <button
            className="btn btn-small btn-primary"
            onClick={() => {
              if (confirm(`${oldPhotos.length}点の写真を、公式ブティック風の商品写真にAIで撮り直します（1点ごとに画像生成APIを使います）。よろしいですか？`)) enqueueRedo(oldPhotos);
            }}
          >
            まとめて撮り直す
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="empty">
          <p>まだ服が登録されていません。</p>
          <p className="muted">まずはトップス・ボトムス・靴を数点ずつ登録すると、コーデ提案が使えるようになります。</p>
          <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => setAdding(true)}>最初の1着を登録する</button>
            <button className="btn" onClick={() => setDetecting(true)}>コーデ写真からまとめて登録</button>
          </div>
        </div>
      ) : (
        <>
          <Chips
            options={[
              ...(unchecked ? [{ value: 'unchecked', label: `未確認 ${unchecked}` }] : []),
              ...Object.entries(CATEGORY_LABEL)
                .filter(([k]) => counts[k])
                .map(([k, v]) => ({ value: k, label: `${v} ${counts[k]}` })),
            ]}
            value={cat}
            onChange={setCat}
          />
          <div className="closet-tools">
            <input
              type="search"
              className="closet-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="名前・ブランド・色で探す"
              aria-label="クローゼットを検索"
            />
            <div className="closet-tools-row">
              <select value={season} onChange={(e) => setSeason(e.target.value)} aria-label="季節">
                {SEASONS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="並び替え">
                {SORTS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </select>
              <label className={`toggle-chip ${sleepOnly ? 'is-active' : ''}`}>
                <input type="checkbox" checked={sleepOnly} onChange={(e) => setSleepOnly(e.target.checked)} />
                眠っている服{sleeping > 0 ? ` ${sleeping}` : ''}
              </label>
            </div>
            {filtered && (
              <div className="closet-result">
                <span>{list.length} / {items.length}点</span>
                <button type="button" className="btn-link" onClick={clearFilters}>条件をクリア</button>
              </div>
            )}
          </div>
          {list.length === 0 && (
            <div className="empty">
              <p>条件に合う服がありません。</p>
              <button className="btn btn-small" onClick={clearFilters}>条件をクリア</button>
            </div>
          )}
          <div className="grid">
            {list.map((it, i) => (
              <div key={it.id} className="grid-cell" style={{ '--d': `${Math.min(i, 6) * 30}ms` }} onClick={() => setViewingId(it.id)}>
                <Thumb item={it} hover onClick={() => setViewingId(it.id)} badge={it.unchecked ? 'NEW' : it.isFixed ? '固定' : null} />
                <div className={`cell-brand ${it.brand ? '' : 'is-sub'}`}>{it.brand ? `${it.brand}${it.brandConfidence === 'guess' ? ' ?' : ''}` : it.subcategory || CATEGORY_LABEL[it.category]}</div>
                <div className="cell-name">{it.name}</div>
                <div className={`cell-meta ${isSleeping(it) ? 'is-sleeping' : ''}`}>{it.lastWornAt ? `${daysAgo(it.lastWornAt)}に着た・${it.wearCount || 0}回` : 'まだ着ていない'}</div>
              </div>
            ))}
          </div>
        </>
      )}

      <datalist id="brand-list">
        {[...new Set(items.map((i) => i.brand).filter(Boolean))].map((b) => <option key={b} value={b} />)}
      </datalist>

      {viewing && !editing && (
        <Modal title={CATEGORY_LABEL[viewing.category] || 'アイテム'} onClose={() => setViewingId(null)} variant="pdp">
          <ItemPage
            item={viewing}
            onEdit={() => setEditing(viewing)}
            onWorn={async () => { await markWorn([viewing.id]); setViewingId(null); }}
            onDelete={async () => {
              if (confirm(`「${viewing.name}」を削除しますか？`)) {
                await db.items.delete(viewing.id);
                setViewingId(null);
              }
            }}
          />
        </Modal>
      )}

      {editing && (
        <Modal title="アイテムを編集" onClose={() => setEditing(null)}>
          <ItemEditor
            initial={editing}
            image={editing.image}
            onCancel={() => setEditing(null)}
            onSave={async (f) => {
              const { id, ...rest } = f;
              if (!rest.original) delete rest.original;
              await db.items.update(editing.id, { ...rest, unchecked: false });
              setEditing(null);
            }}
            extra={
              !viewingId && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={async () => {
                    if (confirm(`「${editing.name}」を削除しますか？`)) {
                      await db.items.delete(editing.id);
                      setEditing(null);
                    }
                  }}
                >
                  削除
                </button>
              )
            }
          />
        </Modal>
      )}

      {detecting && (
        <Modal title="コーデ写真から登録" onClose={() => setDetecting(false)} wide>
          <DetectFromPhoto onClose={() => setDetecting(false)} />
        </Modal>
      )}

      {showAdd && (
        <Modal title="服を追加" onClose={() => { setAdding(false); onAddHandled?.(); }} wide>
          <AddItem initialFiles={addFiles || []} onClose={() => { setAdding(false); onAddHandled?.(); }} />
        </Modal>
      )}
    </section>
  );
}
