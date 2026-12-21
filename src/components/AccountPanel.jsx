import { useEffect, useState } from 'react';
import { subscribeAccount, logout } from '../lib/account.js';
import { subscribeSync, syncNow } from '../lib/sync.js';
import { ErrorBox, Spinner } from './ui.jsx';
import Auth from './Auth.jsx';
import SyncPanel from './SyncPanel.jsx';

// 設定タブのアカウント欄。未ログインならログインフォームと、従来の同期キー方式
export default function AccountPanel() {
  const [a, setA] = useState(undefined);
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => subscribeAccount(setA), []);
  useEffect(() => subscribeSync(setS), []);
  if (a === undefined || !s) return null;

  if (!a) {
    return (
      <>
        <div className="panel">
          <h4>アカウント</h4>
          <p className="muted small">ログインすると、どの端末からでも同じクローゼットが使えます。</p>
          <Auth inline />
        </div>
        <details className="panel">
          <summary className="small">同期キーで使う（ログインなし）</summary>
          <SyncPanel />
        </details>
      </>
    );
  }

  const out = async () => {
    if (!confirm('ログアウトします。この端末のクローゼットは消えます（アカウントには残ります）。よろしいですか？')) return;
    setErr(null);
    setBusy(true);
    try {
      await logout();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <h4>アカウント</h4>
      <div className="account-card">
        <div>
          <div className="account-name">{a.name}</div>
          <div className="muted small">{a.email}</div>
        </div>
        <button className="btn btn-small" onClick={out} disabled={busy}>ログアウト</button>
      </div>
      <div className="row wrap">
        {s.status === 'syncing' || busy ? (
          <Spinner label={s.label || '同期中…'} />
        ) : (
          <>
            <button className="btn btn-small" onClick={() => syncNow()}>今すぐ同期</button>
            <span className="muted small">{s.lastSyncAt ? `最終同期: ${new Date(s.lastSyncAt).toLocaleString('ja-JP')}` : 'まだ同期していません'}</span>
          </>
        )}
      </div>
      <ErrorBox error={s.error} onRetry={() => syncNow()} />
      <ErrorBox error={err} />
    </div>
  );
}
