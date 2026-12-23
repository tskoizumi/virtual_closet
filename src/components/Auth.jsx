import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.js';
import { login, signup, setGuest } from '../lib/account.js';
import { ErrorBox, Spinner } from './ui.jsx';

// ログイン / 新規登録の画面
export default function Auth({ onDone, inline }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const localCount = useLiveQuery(() => db.items.count(), []) || 0;

  const submit = async (e) => {
    e.preventDefault();
    if (localCount > 0 && !confirm(`この端末にある服${localCount}点も、ログインするアカウントのクローゼットに追加されます。よろしいですか？`)) return;
    setErr(null);
    setBusy(true);
    try {
      if (mode === 'login') await login(email, pw);
      else await signup(name, email, pw);
      onDone?.();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const signin = mode === 'login';
  return (
    <div className={inline ? 'auth auth-inline' : 'auth'}>
      {!inline && (
        <div className="auth-hero">
          <span className="auth-brand">NANIKIRU</span>
          <h1>今日、何着る？<br />持ってる服だけで答える。</h1>
          <p>服の写真を入れておくと、今日の気温と行き先に合わせて、手持ちから3通り組みます。しばらく着ていない服も思い出させます。</p>
          <button type="button" className="btn btn-primary auth-guest" onClick={() => { setGuest(true); onDone?.(); }}>
            登録せずに使ってみる
          </button>
          <p className="muted small">写真はこの端末の中だけに保存。あとからログインすれば、ほかの端末にも移せます。</p>
        </div>
      )}
      <div className="auth-box">
      <div className="auth-tabs">
        <button type="button" aria-pressed={signin} className={signin ? 'is-active' : ''} onClick={() => setMode('login')}>ログイン</button>
        <button type="button" aria-pressed={!signin} className={!signin ? 'is-active' : ''} onClick={() => setMode('signup')}>新規登録</button>
      </div>
      <form onSubmit={submit} className="auth-form">
        {!signin && (
          <label className="field">
            <span>名前</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" required maxLength={40} />
          </label>
        )}
        <label className="field">
          <span>メールアドレス</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <label className="field">
          <span>パスワード{!signin && '（8文字以上）'}</span>
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoComplete={signin ? 'current-password' : 'new-password'}
            minLength={signin ? undefined : 8}
            required
          />
        </label>
        {busy ? (
          <Spinner label={signin ? 'ログインしてクローゼットを受け取っています…' : '登録しています…'} />
        ) : (
          <button className="btn btn-primary auth-submit" type="submit">{signin ? 'ログイン' : '登録してはじめる'}</button>
        )}
        <ErrorBox error={err} />
        {!signin && <p className="muted small">パスワードを忘れると、クローゼットを取り出せなくなります（サーバーにも復元手段がありません）。</p>}
      </form>
      </div>
    </div>
  );
}
