import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getProfile } from '../lib/db.js';
import { getWeather } from '../lib/weather.js';
import { sleepingPick, weatherAdvice, idleDays, OCCASIONS, CATEGORY_LABEL } from '../lib/rules.js';
import { dayKey, today as todayDate } from '../lib/day.js';
import { cancelSuggest, subscribeSuggest, suggest, suggestState } from '../lib/suggest.js';
import { Chips, ErrorBox, Modal, Spinner, Thumb } from './ui.jsx';
import OutfitCard from './OutfitCard.jsx';

const WEATHER_MS = 30 * 60000;

export default function Today({ goCloset }) {
  const items = useLiveQuery(() => db.items.toArray(), []);
  const byId = useMemo(() => Object.fromEntries((items || []).map((i) => [i.id, i])), [items]);
  const [day, setDay] = useState(() => dayKey());
  const [weather, setWeather] = useState(null);
  const [wErr, setWErr] = useState(null);
  const [manualTemp, setManualTemp] = useState({ max: '', min: '' });
  const [occasion, setOccasion] = useState('学校');
  const [extra, setExtra] = useState('');
  const [must, setMust] = useState([]);
  const [picking, setPicking] = useState(false);
  const [openForm, setOpenForm] = useState(false);
  const { busy, error, notes } = useSyncExternalStore(subscribeSuggest, suggestState);
  // 提案は端末のDBから引く。開き直しても、同期した別の端末でも、今日の3案が同じように出る
  const recent = useLiveQuery(() => db.outfits.orderBy('createdAt').reverse().limit(30).toArray(), []);
  const past = useLiveQuery(() => db.outfits.orderBy('createdAt').reverse().filter((o) => o.worn || o.rating).limit(60).toArray(), []) || [];

  const wx = useRef({ at: 0, p: null });
  const loadWeather = useCallback(() => {
    setWErr(null);
    const p = getProfile().then((x) => getWeather(x.city));
    wx.current = { at: Date.now(), p };
    p.then((v) => wx.current.p === p && setWeather(v)).catch((e) => {
      if (wx.current.p !== p) return;
      setWeather(null);
      setWErr(e);
    });
  }, []);

  // 開きっぱなしで翌朝を迎えても、昨日の答えを今日の答えとして見せない
  useEffect(() => {
    loadWeather();
    const wake = () => {
      if (document.hidden) return;
      setDay((d) => {
        const now = dayKey();
        if (now === d) return d;
        wx.current.at = 0;
        setMust([]);
        setExtra('');
        setOpenForm(false);
        return now;
      });
      setTimeout(() => { if (Date.now() - wx.current.at > WEATHER_MS) loadWeather(); }, 0);
    };
    const t = setInterval(wake, 60000);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', wake);
    };
  }, [loadWeather]);

  if (!items || !recent) return <Spinner />;

  const counts = {};
  items.forEach((i) => !i.isFixed && (counts[i.category] = (counts[i.category] || 0) + 1));
  const NEED = ['tops', 'bottoms', 'shoes'];
  const lacking = NEED.filter((c) => !counts[c]);

  // 天気を待ってから頼む。取れなかったときは、本人が入れた気温だけを使う（仮の気温では頼まない）
  const weatherForAI = async () => {
    try {
      return await wx.current.p;
    } catch {
      const { max, min } = manualTemp;
      if (max === '' || min === '') throw new Error('天気を取得できていません。上の欄に今日の最高・最低気温を入れてください');
      return { tempMax: Number(max), tempMin: Number(min), weatherText: '手入力', precipProb: null };
    }
  };
  const generate = async (mustNow = must) => {
    if (await suggest({ items, getWeather: weatherForAI, occasion, extra, must: mustNow })) {
      setOpenForm(false);
      window.scrollTo({ top: 0 });
    }
  };

  const decided = past.find((o) => o.worn && dayKey(o.wornAt || o.createdAt) === day);
  const latest = recent.find((o) => o.batchId ? o.forDay === day : !o.worn && dayKey(o.createdAt) === day);
  const looks = !latest ? [] : recent
    .filter((o) => (latest.batchId ? o.batchId === latest.batchId : !o.batchId && !o.worn && dayKey(o.createdAt) === day))
    // 決めたあとは、決めたときより後に出した案だけを差し替え候補にする
    .filter((o) => !decided || (o.id !== decided.id && o.createdAt > decided.wornAt))
    // 服を消したら、その服を使う案は出さない
    .filter((o) => o.itemIds.every((id) => byId[id]))
    .sort((a, b) => a.createdAt - b.createdAt);
  const history = past.filter((o) => o.id !== decided?.id && !looks.includes(o)).slice(0, 30);
  const showForm = openForm || (!decided && looks.length === 0) || Boolean(busy) || Boolean(error);
  const nap = weather && !decided && looks.length === 0 ? sleepingPick(items, { weather, occasion }) : null;
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = todayDate();
    d.setDate(d.getDate() - (6 - i));
    const key = d.toLocaleDateString('sv-SE');
    const o = past.find((x) => x.worn && dayKey(x.wornAt || x.createdAt) === key);
    const id = o && (o.itemIds.find((x) => byId[x]?.category === 'outer') || o.itemIds.find((x) => byId[x]?.category === 'tops') || o.itemIds[0]);
    return { d, o, id };
  });

  return (
    <section>
      <div className="page-head">
        <div>
          <h2 className="title">{decided ? '今日はこれ' : looks.length ? 'どれ着る？' : '今日、何着る？'}</h2>
          <p className="muted">{todayDate().toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'long' })}</p>
        </div>
      </div>

      <div className="weather">
        {weather ? (
          <>
            <div className="weather-temp">{weather.current}°</div>
            <div>
              <div className="weather-advice">{weatherAdvice(weather)}</div>
              <div className="muted small">{weather.place}は{weather.weatherText}。最高 {weather.tempMax}° / 最低 {weather.tempMin}° ・ 降水 {weather.precipProb ?? '–'}%</div>
            </div>
          </>
        ) : wErr ? (
          <div className="weather-manual">
            <span className="muted small">天気を取得できませんでした（{wErr.message}）。今日の気温を入れてください。</span>
            <div className="row">
              <label>最高 <input type="number" value={manualTemp.max} onChange={(e) => setManualTemp({ ...manualTemp, max: e.target.value })} />°</label>
              <label>最低 <input type="number" value={manualTemp.min} onChange={(e) => setManualTemp({ ...manualTemp, min: e.target.value })} />°</label>
              <button className="btn btn-small" onClick={loadWeather}>再取得</button>
            </div>
          </div>
        ) : (
          <Spinner label="天気を取得中…" />
        )}
      </div>

      {decided && <OutfitCard outfit={decided} byId={byId} decided />}

      {decided && looks.length > 0 && !busy && <h3 className="swap-head">差し替え候補</h3>}
      {looks.length > 0 && !busy && (
        <div className="outfits">
          {looks.map((o, i) => <OutfitCard key={o.id} outfit={o} byId={byId} index={i} instead={decided} />)}
        </div>
      )}

      {notes.map((n) => <p key={n} className="note">{n}</p>)}

      {lacking.length > 0 ? (
        <div className="empty">
          <p><strong>{items.length === 0 ? 'いま着ている服を、全身で1枚。' : `あと${lacking.map((c) => CATEGORY_LABEL[c]).join('と')}があれば、組めます。`}</strong></p>
          <ul className="need">
            {NEED.map((c) => <li key={c} className={counts[c] ? 'is-have' : ''}>{CATEGORY_LABEL[c]}{counts[c] ? ` ${counts[c]}` : ' まだ'}</li>)}
          </ul>
          <button className="btn btn-primary btn-block" onClick={() => goCloset(true)}>全身写真からまとめて登録</button>
          <button className="btn btn-ghost" onClick={() => goCloset(false)}>1着ずつ登録する</button>
        </div>
      ) : !showForm ? (
        <button className="btn btn-block" onClick={() => setOpenForm(true)}>{decided ? '別のコーデも考える' : '条件を変えて考え直す'}</button>
      ) : (
        <div className="panel ask">
          <div className="field">
            <span>どこへ行く？</span>
            <Chips options={OCCASIONS.map((o) => o.key)} value={occasion} onChange={setOccasion} />
          </div>
          <label className="field">
            <span>ひとこと（任意）</span>
            <input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="例: 夜は寒くなる / 歩くことが多い / 黒で揃えたい" />
          </label>
          <div className="field">
            <span>着たい服（任意）</span>
            <div className="row wrap">
              {must.map((id) => (
                <Thumb key={id} item={byId[id]} size="xs" onClick={() => setMust(must.filter((m) => m !== id))} badge="×" />
              ))}
              <button className="btn btn-small" onClick={() => setPicking(true)}>選ぶ</button>
            </div>
          </div>
          {busy ? (
            <div className="busy-row"><Spinner label={busy} /><button type="button" className="btn btn-small" onClick={cancelSuggest}>やめる</button></div>
          ) : (
            <button className="btn btn-primary btn-block" onClick={() => generate()}>コーデを3つ考えて</button>
          )}
          <ErrorBox error={error} onRetry={() => generate()} />
        </div>
      )}

      {nap && !busy && lacking.length === 0 && (
        <div className="nap">
          <Thumb item={nap} size="sm" />
          <div>
            <p className="nap-days">{idleDays(nap)}日{nap.lastWornAt ? '着ていない' : '前に登録して、まだ着ていない'}</p>
            <p className="nap-name">{nap.name}</p>
            <button className="btn btn-small" onClick={() => { setMust([nap.id]); generate([nap.id]); }}>これを主役に考える</button>
          </div>
        </div>
      )}

      {week.some((x) => x.o) && (
        <div className="week">
          <h4>この7日で着た服</h4>
          <ol>
            {week.map(({ d, o, id }) => (
              <li key={+d}>
                {o ? <Thumb item={byId[id]} size="wk" /> : <span className="week-none" />}
                <span>{d.toLocaleDateString('ja-JP', { weekday: 'short' })}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {history.length > 0 && (
        <details className="history">
          <summary>これまでのコーデ（{history.length}）</summary>
          {history.map((o) => (
            <div key={o.id} className="history-row">
              <span className="muted small">{new Date(o.createdAt).toLocaleDateString('ja-JP')}</span>
              <div className="row">
                {o.itemIds.map((id) => <Thumb key={id} item={byId[id]} size="xs" />)}
              </div>
              <span>{[o.rating === 'up' ? '好き' : o.rating === 'down' ? '微妙' : '', o.worn ? '着た' : ''].filter(Boolean).join('・')}</span>
            </div>
          ))}
        </details>
      )}

      {picking && (
        <Modal title="今日着たいアイテム" onClose={() => setPicking(false)} wide>
          <div className="grid">
            {items.filter((i) => !i.isFixed).map((it) => (
              <div key={it.id} className="grid-cell">
                <Thumb
                  item={it}
                  selected={must.includes(it.id)}
                  onClick={() => setMust(must.includes(it.id) ? must.filter((m) => m !== it.id) : [...must, it.id])}
                />
                <div className="cell-name">{it.name}</div>
              </div>
            ))}
          </div>
          <button className="btn btn-primary btn-block" onClick={() => setPicking(false)}>決定</button>
        </Modal>
      )}
    </section>
  );
}
