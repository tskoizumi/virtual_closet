import { useRef, useState } from 'react';
import { CATEGORY_LABEL } from '../lib/rules.js';
import { dayKey, wornLabel } from '../lib/day.js';
import { BlobImg } from './ui.jsx';

const SEASON_LABEL = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
const FORMALITY = ['', '部屋着', 'ラフ', 'カジュアル', 'きれいめ', 'フォーマル'];
const WARMTH = ['', '真夏', '夏', '春秋', '秋冬', '真冬'];

// ブランド公式オンラインブティックの商品ページ風の詳細表示
export default function ItemPage({ item, onEdit, onWorn, onDelete }) {
  const shots = [{ label: '正面', image: item.image }, ...(item.gallery || [])].filter((s) => s.image);
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(null);
  const touch = useRef(null);
  const n = shots.length;
  const wornToday = Boolean(item.lastWornAt) && dayKey(item.lastWornAt) === dayKey();
  const go = (i) => setIdx(((i % n) + n) % n);

  const specs = [
    ['カテゴリ', [CATEGORY_LABEL[item.category], item.subcategory].filter(Boolean).join(' / ')],
    ['カラー', (item.colors || []).join(', ')],
    ['素材', item.material],
    ['柄', item.pattern],
    ['シーズン', (item.seasons || []).map((s) => SEASON_LABEL[s]).join('・')],
    ['テイスト', `${FORMALITY[item.formality] || ''}${item.warmth ? ` ・ ${WARMTH[item.warmth]}向け` : ''}`],
  ].filter(([, v]) => v);

  return (
    <div className="pdp pdp-enter">
      <div className="pdp-media">
        <div
          className={`pdp-gallery ${zoom ? 'is-zoom' : ''}`}
          onMouseMove={(e) => {
            if (!window.matchMedia('(hover: hover)').matches) return;
            const r = e.currentTarget.getBoundingClientRect();
            setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
          }}
          onMouseLeave={() => setZoom(null)}
          onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            const dx = e.changedTouches[0].clientX - (touch.current ?? 0);
            if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1));
          }}
        >
          {shots.map((s, i) => (
            <div key={i} className={`pdp-slide ${i === idx ? 'is-active' : ''}`} style={i === idx && zoom ? { '--zx': `${zoom.x}%`, '--zy': `${zoom.y}%` } : undefined}>
              <BlobImg blob={s.image} alt={`${item.name} ${s.label}`} />
            </div>
          ))}
          {n > 1 && (
            <>
              <button type="button" className="pdp-arrow pdp-prev" onClick={() => go(idx - 1)} aria-label="前の写真">‹</button>
              <button type="button" className="pdp-arrow pdp-next" onClick={() => go(idx + 1)} aria-label="次の写真">›</button>
              <div className="pdp-count">{String(idx + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}</div>
              <div className="pdp-dots">
                {shots.map((s, i) => (
                  <button key={i} type="button" className={i === idx ? 'is-active' : ''} onClick={() => go(i)} aria-label={s.label} />
                ))}
              </div>
            </>
          )}
        </div>
        {n > 1 && (
          <div className="pdp-thumbs">
            {shots.map((s, i) => (
              <button key={i} type="button" className={i === idx ? 'is-active' : ''} onClick={() => go(i)} onMouseEnter={() => go(i)}>
                <BlobImg blob={s.image} alt={s.label} />
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="pdp-info">
        <div className="pdp-brand">
          {item.brand ? item.brand : <span className="muted">ブランド不明</span>}
          {item.brand && item.brandConfidence === 'guess' && <span className="pdp-guess">AI推測</span>}
        </div>
        <h3 className="pdp-name">{item.name}</h3>
        <p className="muted small">
          {wornLabel(item.lastWornAt)}{item.wearCount > 0 && ` ・ 着用${item.wearCount}回`}{item.isFixed ? ' ・ 固定アイテム' : ''}
        </p>

        {item.unchecked && (
          <div className="pdp-notice">
            <span>AIが登録した内容です。合っているか確認してください。</span>
            <button className="btn btn-small" onClick={onEdit}>内容を確認</button>
          </div>
        )}

        <div className="pdp-actions">
          <button className="btn btn-primary" onClick={onWorn} disabled={wornToday}>{wornToday ? '今日着た（記録済み）' : '今日着た'}</button>
          <button className="btn" onClick={onEdit}>編集</button>
        </div>

        {item.notes && <p className="pdp-desc">{item.notes}</p>}

        {(item.details?.length > 0 || item.backDetail) && (
          <>
            <h4>ディテール</h4>
            <ul className="pdp-details">
              {(item.details || []).map((d, i) => <li key={i}>{d}</li>)}
              {item.backDetail && !(item.details || []).some((d) => d.includes(item.backDetail)) && <li>背面: {item.backDetail}</li>}
            </ul>
          </>
        )}

        {item.stylingNotes && (
          <>
            <h4>いつもの着こなし</h4>
            <p className="pdp-desc">{item.stylingNotes}</p>
          </>
        )}

        <h4>アイテム情報</h4>
        <dl className="pdp-specs">
          {specs.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>

        <button className="btn btn-small btn-ghost pdp-delete" onClick={onDelete}>このアイテムを削除</button>
      </div>
    </div>
  );
}
