import { useState } from 'react';
import { db, getKV, wearOutfit, unwearOutfit } from '../lib/db.js';
import { api } from '../lib/api.js';
import { forAI, base64ToBlob } from '../lib/image.js';
import { BlobImg, ErrorBox, Modal, Spinner, Thumb } from './ui.jsx';

const ORDER = ['outer', 'tops', 'bottoms', 'shoes', 'bag', 'accessory', 'other'];

// 1着分を1枚の面に並べる。主役（アウター、無ければトップス）を大きく、残りを着る順に。
// 横に流すと4点目以降が画面の外に出て、全身の色の合い方が見えなかった
export function LookBoard({ ids, fixedIds = [], byId }) {
  const sorted = [...ids].sort((a, b) => ORDER.indexOf(byId[a]?.category || 'other') - ORDER.indexOf(byId[b]?.category || 'other'));
  const n = sorted.length;
  const side = n <= 3 ? n - 1 : n === 4 ? 3 : 2; // 主役の右に積む数
  const rest = n - 1 - side;
  return (
    <div className="look" style={{ '--side': Math.max(side, 1), '--rest': Math.max(rest, 1) }}>
      <div className={`look-main ${side ? '' : 'is-alone'}`}>
        <Thumb item={byId[sorted[0]]} />
        {side > 0 && (
          <div className="look-side">
            {sorted.slice(1, 1 + side).map((id) => <Thumb key={id} item={byId[id]} />)}
          </div>
        )}
      </div>
      {rest > 0 && (
        <div className="look-rest">
          {sorted.slice(1 + side).map((id) => <Thumb key={id} item={byId[id]} />)}
        </div>
      )}
      <ul className="look-list">
        {sorted.map((id) => (
          <li key={id}>
            {byId[id]?.name || '削除済み'}
            {fixedIds.includes(id) && <small>いつも</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function OutfitCard({ outfit, byId, index, decided }) {
  const [askWhy, setAskWhy] = useState(false);
  const [why, setWhy] = useState('');
  const [tryOpen, setTryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const all = [...outfit.itemIds, ...(outfit.fixedIds || [])];

  const rate = async (r) => {
    const rating = outfit.rating === r ? null : r;
    await db.outfits.update(outfit.id, { rating });
    setAskWhy(rating === 'down');
  };
  // 二度押しで着用回数が2回増えないように、書き込みが終わるまで押せなくする
  const wear = async (fn) => {
    setBusy(true);
    try { await fn(outfit); } finally { setBusy(false); }
  };

  return (
    <article className={`outfit ${decided ? 'is-decided' : ''}`}>
      <LookBoard ids={all} fixedIds={outfit.fixedIds} byId={byId} />
      <div className="outfit-text">
        <h3>{!decided && <span className="outfit-no">{index + 1}</span>}{outfit.title}</h3>
        {outfit.reason && <p className="outfit-reason">{outfit.reason}</p>}
        {outfit.styling_tip && <p className="outfit-tip">{outfit.styling_tip}</p>}
        {outfit.tryon && (
          <button className="tryon-preview" onClick={() => setTryOpen(true)}>
            <BlobImg blob={outfit.tryon} alt="着用イメージ" />
          </button>
        )}
        {decided ? (
          <div className="outfit-actions">
            <button className="btn btn-small" onClick={() => setTryOpen(true)}>試着イメージ</button>
            {outfit.wornPrev && <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => wear(unwearOutfit)}>やっぱり着ない</button>}
          </div>
        ) : (
          <>
            <button className="btn btn-primary btn-block" disabled={busy} onClick={() => wear(wearOutfit)}>これ着る</button>
            <div className="outfit-actions">
              <button className={`btn btn-small ${outfit.rating === 'up' ? 'is-on' : ''}`} aria-pressed={outfit.rating === 'up'} onClick={() => rate('up')}>好き</button>
              <button className={`btn btn-small ${outfit.rating === 'down' ? 'is-on' : ''}`} aria-pressed={outfit.rating === 'down'} onClick={() => rate('down')}>微妙</button>
              <button className="btn btn-small" onClick={() => setTryOpen(true)}>試着イメージ</button>
            </div>
          </>
        )}
        {askWhy && (
          <form
            className="why"
            onSubmit={async (e) => {
              e.preventDefault();
              await db.outfits.update(outfit.id, { feedbackNote: why.trim() });
              setAskWhy(false);
            }}
          >
            <input value={why} onChange={(e) => setWhy(e.target.value)} aria-label="微妙だった理由" placeholder="どこが微妙？（次回の提案に反映）" />
            <button className="btn btn-small">送信</button>
          </form>
        )}
      </div>
      {tryOpen && <TryOn outfit={outfit} byId={byId} ids={all} onClose={() => setTryOpen(false)} />}
    </article>
  );
}

function TryOn({ outfit, byId, ids, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [styling, setStyling] = useState(outfit.styling_tip || '');

  const gen = async () => {
    setBusy(true);
    setError(null);
    try {
      const person = await getKV('personPhoto');
      if (!person) throw new Error('本人の全身写真が未登録です。設定タブで登録してください');
      const items = [];
      for (const id of ids) {
        const it = byId[id];
        if (!it) continue;
        items.push({ ...(await forAI(it.image, 768)), name: it.name });
      }
      const { image } = await api('tryon', { person: await forAI(person, 1024), items, styling });
      await db.outfits.update(outfit.id, { tryon: base64ToBlob(image) });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="着用イメージ" onClose={onClose}>
      {outfit.tryon && <BlobImg blob={outfit.tryon} alt="着用イメージ" className="tryon-full" />}
      <p className="muted small">AI生成のイメージです。細部は実物と異なる場合があります。</p>
      <label className="field">
        <span>着こなし（着崩しの指示）</span>
        <input value={styling} onChange={(e) => setStyling(e.target.value)} placeholder="例: 袖をまくって、シャツは前だけタックイン" />
      </label>
      {busy ? <Spinner label="生成中…（10〜30秒）" /> : (
        <button className="btn btn-primary" onClick={gen}>{outfit.tryon ? 'この指示で作り直す' : '着用イメージを生成'}</button>
      )}
      <ErrorBox error={error} />
    </Modal>
  );
}
