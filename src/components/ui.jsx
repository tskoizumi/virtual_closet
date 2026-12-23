import { useEffect, useRef, useState } from 'react';
import { IconClose } from './icons.jsx';

export function useBlobUrl(blob) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function Thumb({ item, size = 'md', onClick, selected, badge, hover = false }) {
  const url = useBlobUrl(item?.image);
  const alt = hover ? (item?.gallery || []).find((g) => g.image && g.label !== '背面')?.image || item?.gallery?.[0]?.image : null;
  const altUrl = useBlobUrl(alt);
  return (
    <button type="button" className={`thumb thumb-${size} ${selected ? 'is-selected' : ''} ${altUrl ? 'has-alt' : ''}`} onClick={onClick} disabled={!onClick}>
      {url ? <img className="thumb-main" src={url} alt={item?.name || ''} loading="lazy" /> : !item && <span className="thumb-missing">削除済み</span>}
      {altUrl && <img className="thumb-alt" src={altUrl} alt="" loading="lazy" aria-hidden="true" />}
      {badge && <span className="thumb-badge">{badge}</span>}
    </button>
  );
}

export function BlobImg({ blob, alt = '', className }) {
  const url = useBlobUrl(blob);
  return url ? <img src={url} alt={alt} className={className} /> : null;
}

const FOCUSABLE = 'button:not(:disabled), input:not([hidden]):not(:disabled), select, textarea, a[href], summary';

export function Modal({ title, onClose, children, wide, variant }) {
  const box = useRef(null);
  // 開いたら中へ、閉じたら元の場所へフォーカスを戻す（キーボードと読み上げで迷子にならないように）
  useEffect(() => {
    const from = document.activeElement;
    box.current?.focus();
    return () => from?.focus?.();
  }, []);
  useEffect(() => {
    const h = (e) => {
      // 重ねて開いたときは、一番上の窓だけが反応する
      const all = document.querySelectorAll('.modal');
      if (all[all.length - 1] !== box.current) return;
      if (e.key === 'Escape') return onClose?.();
      if (e.key !== 'Tab') return;
      const f = [...box.current.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', h);
    document.body.classList.add('no-scroll');
    return () => {
      window.removeEventListener('keydown', h);
      document.body.classList.remove('no-scroll');
    };
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`modal ${wide ? 'modal-wide' : ''} ${variant ? `modal-${variant}` : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="閉じる"><IconClose /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Spinner({ label }) {
  return (
    <div className="spinner-row" role="status">
      <span className="spinner" />
      {label && <span>{label}</span>}
    </div>
  );
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="error-box" role="alert">
      <strong>エラー</strong>
      <p>{String(error.message || error)}</p>
      {onRetry && <button className="btn btn-small" onClick={onRetry}>もう一度</button>}
    </div>
  );
}

export function Chips({ options, value, onChange, multi }) {
  return (
    <div className="chips">
      {options.map((o) => {
        const key = typeof o === 'string' ? o : o.value;
        const label = typeof o === 'string' ? o : o.label;
        const active = multi ? value.includes(key) : value === key;
        return (
          <button
            type="button"
            key={key}
            aria-pressed={active}
            className={`chip ${active ? 'is-active' : ''}`}
            onClick={() => {
              if (multi) onChange(active ? value.filter((v) => v !== key) : [...value, key]);
              else onChange(active ? '' : key);
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function FilePick({ label, onFiles, multiple, capture, className = 'btn' }) {
  return (
    <label className={className}>
      {label}
      <input
        type="file"
        accept="image/*"
        hidden
        multiple={multiple}
        capture={capture}
        onChange={(e) => {
          const files = [...(e.target.files || [])];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}

// 写真を渡す場所。写真を選ぶ前は大きな受け皿、選んだ後はその写真が主役になる
export function PhotoDrop({ url, alt, hint, onFile, children }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`drop ${url ? 'has-photo' : ''} ${over ? 'is-over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
        if (f) onFile(f);
      }}
    >
      {url ? <img src={url} alt={alt} /> : <p>{hint}</p>}
      <div className="drop-actions">{children}</div>
    </div>
  );
}

// 画像を貼り付け（Ctrl+V / iOSの長押しペースト）でも受け付ける
export function usePaste(onFile) {
  useEffect(() => {
    const h = (e) => {
      const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
      if (f) onFile(f);
    };
    window.addEventListener('paste', h);
    return () => window.removeEventListener('paste', h);
  }, [onFile]);
}
