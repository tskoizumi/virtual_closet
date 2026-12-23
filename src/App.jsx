import { useEffect, useState } from 'react';
import Today from './components/Today.jsx';
import Closet from './components/Closet.jsx';
import Shop from './components/Shop.jsx';
import Review from './components/Review.jsx';
import Settings from './components/Settings.jsx';
import { api } from './lib/api.js';
import { restoreQueue } from './lib/uploadQueue.js';
import { startSync } from './lib/sync.js';
import { subscribeAccount, isGuest, adoptExistingData } from './lib/account.js';
import Auth from './components/Auth.jsx';
import { IconToday, IconCloset, IconShop, IconAdvice, IconSettings } from './components/icons.jsx';

const TABS = [
  { key: 'today', label: '今日', Icon: IconToday },
  { key: 'closet', label: 'クローゼット', Icon: IconCloset },
  { key: 'shop', label: '買い物', Icon: IconShop },
  { key: 'review', label: '相談', Icon: IconAdvice },
  { key: 'settings', label: '設定', Icon: IconSettings },
];

export default function App() {
  const [tab, setTab] = useState(() => location.hash.slice(1) || 'today');
  const [addFiles, setAddFiles] = useState(null);
  const [startDetect, setStartDetect] = useState(false);
  const [banner, setBanner] = useState('');
  const [account, setAccount] = useState(undefined);
  const [checked, setChecked] = useState(false);
  const [, rerender] = useState(0);
  useEffect(() => subscribeAccount((a) => { setAccount(a); rerender((n) => n + 1); }), []);
  useEffect(() => { adoptExistingData().finally(() => setChecked(true)); }, []);

  useEffect(() => {
    const h = () => {
      const t = location.hash.slice(1);
      if (TABS.some((x) => x.key === t)) setTab(t);
    };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);

  useEffect(() => {
    location.hash = tab;
    window.scrollTo(0, 0);
  }, [tab]);

  useEffect(() => {
    api('health')
      .then((h) => !h.hasKey && setBanner('サーバーに GEMINI_API_KEY が設定されていません。AI機能は使えません。'))
      .catch(() => setBanner('サーバーに接続できません。AI機能は使えません。'));
    if (navigator.storage?.persist) navigator.storage.persist();
    restoreQueue();
    startSync();
  }, []);

  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', h, { passive: true });
    return () => window.removeEventListener('scroll', h);
  }, []);

  if (!checked) return null;
  if (account === null && !isGuest()) {
    return (
      <div className="app app-auth">
        <main className="page-enter">
          <Auth onDone={() => setTab('closet')} />
        </main>
      </div>
    );
  }

  return (
    <div className={`app tab-${tab}${scrolled ? ' is-scrolled' : ''}`}>
      <header className="top">
        <button type="button" className="brand" aria-label="NANIKIRU 今日のコーデへ" onClick={() => setTab('today')}>{'NANIKIRU'.split('').map((c, i) => <span key={i} style={{ '--i': i }}>{c}</span>)}</button>
        {account && <button type="button" className="top-account" onClick={() => setTab('settings')}>{account.name}</button>}
      </header>
      {banner && <div className="banner">{banner}</div>}
      <main key={tab} className="page-enter">
        {tab === 'today' && <Today goCloset={(detect) => { setStartDetect(Boolean(detect)); setTab('closet'); }} />}
        {tab === 'closet' && <Closet addFiles={addFiles} onAddHandled={() => setAddFiles(null)} startDetect={startDetect} onDetectHandled={() => setStartDetect(false)} />}
        {tab === 'shop' && <Shop onBought={(f) => { setAddFiles([f]); setTab('closet'); }} />}
        {tab === 'review' && <Review />}
        {tab === 'settings' && <Settings />}
      </main>
      <nav className="nav" aria-label="メニュー">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? 'is-active' : ''} aria-current={tab === t.key ? 'page' : undefined} onClick={() => setTab(t.key)}>
            <span className="nav-icon"><t.Icon /></span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
