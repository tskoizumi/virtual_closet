// コーデ提案の生成。画面の外に置いてあるので、待っている間に別のタブへ行っても続き、
// 戻ってきたときに「まだ考えている」ことが分かる（以前は二重に頼めてしまった）。
import { db, getProfile, newId, compactItem } from './db.js';
import { buildCandidates, validateOutfit, historyLines, CATEGORY_LABEL } from './rules.js';
import { forAI } from './image.js';
import { api } from './api.js';
import { PERSONAS } from './personas.js';
import { dayKey, today } from './day.js';

let state = { busy: '', error: null, notes: [] };
let run = 0;
const listeners = new Set();
const set = (s) => { state = { ...state, ...s }; listeners.forEach((l) => l()); };
export const suggestState = () => state;
export const subscribeSuggest = (l) => { listeners.add(l); return () => listeners.delete(l); };
export function cancelSuggest() {
  run++; // 進行中の結果は、届いても使わない
  set({ busy: '', error: null });
}

// getWeather: 天気が取れていればその値、取得中なら取れるまで待つ。取れない時は throw する
export async function suggest({ items, getWeather, occasion, extra, must }) {
  if (state.busy) return false;
  const me = ++run;
  const alive = () => me === run;
  set({ busy: '天気を確認しています…', error: null, notes: [] });
  try {
    const w = await getWeather();
    if (!alive()) return false;
    const profile = await getProfile();
    const { candidates, missing, notes } = buildCandidates(items, { weather: w, occasion, mustInclude: must, recentDays: profile.recentDays });
    if (missing.length) throw new Error(`今日の条件に合う${missing.map((c) => CATEGORY_LABEL[c]).join('・')}がありません。登録を増やすか条件を変えてください`);
    const nts = [...notes];

    set({ busy: '服の写真を準備しています…' });
    const images = [];
    for (const c of candidates.slice(0, 40)) images.push({ id: c.id, ...(await forAI(c.image, 256)) });

    const fixed = items.filter((i) => i.isFixed);
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    const past = await db.outfits.orderBy('createdAt').reverse().filter((o) => o.worn || o.rating).limit(30).toArray();
    const payload = {
      candidates: candidates.map((c) => ({ ...compactItem(c), recent: c.recent, wearCount: c.wearCount || 0 })),
      images,
      context: {
        date: today().toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' }),
        tempMax: w.tempMax, tempMin: w.tempMin, precipProb: w.precipProb, weatherText: w.weatherText,
        occasion, extra, mustInclude: must,
      },
      profile: { personaPrompt: PERSONAS[profile.persona]?.prompt, styleNotes: profile.styleNotes },
      history: historyLines(past, byId),
      fixed: fixed.map((f) => f.name),
    };
    const candById = Object.fromEntries(candidates.map((c) => [c.id, c]));

    const valid = [];
    const seen = new Set();
    let retryNote = '';
    for (let attempt = 0; attempt < 3 && valid.length < 3; attempt++) {
      if (!alive()) return false;
      set({ busy: attempt === 0 ? '手持ちの服から組んでいます…' : `条件に合わない案を組み直しています…（${attempt + 1}回目）` });
      let res;
      try {
        res = await api('outfits', { ...payload, retryNote });
      } catch (e) {
        // 1つでも使える案があるなら、それを捨てずに見せる。失敗したことは隠さず書く
        if (!valid.length) throw e;
        nts.push(`残りの案は作れませんでした（${e.message}）`);
        break;
      }
      const problems = [];
      for (const o of res.outfits || []) {
        const v = validateOutfit(o.itemIds || [], candById, { mustInclude: must });
        const key = [...v.ids].sort().join(',');
        if (v.ok && !seen.has(key)) {
          seen.add(key);
          valid.push({ ...o, itemIds: v.ids });
        } else if (!v.ok) problems.push(`「${o.title}」: ${v.problems.join('、')}`);
      }
      retryNote = problems.join('\n') + (valid.length ? `\nすでに採用した案と被らないこと: ${valid.map((v) => v.itemIds.join('+')).join(' / ')}` : '');
    }
    if (!alive()) return false;
    if (valid.length === 0) throw new Error('条件を満たすコーデを作れませんでした。登録アイテムを増やすか条件を変えてください');
    if (valid.length < 3 && nts.length === notes.length) nts.push(`条件を満たすコーデが${valid.length}案しか作れませんでした`);

    const now = Date.now();
    const batchId = newId();
    await db.outfits.bulkAdd(valid.slice(0, 3).map((o, i) => ({
      id: newId(),
      batchId, // 同じ回に出た案の印。ほかの端末でも「今日の3案」として並べられる
      forDay: dayKey(now),
      createdAt: now + i,
      title: o.title,
      itemIds: o.itemIds,
      fixedIds: fixed.map((f) => f.id),
      reason: o.reason,
      styling_tip: o.styling_tip,
      context: { ...payload.context, persona: profile.persona },
      rating: null,
      worn: false,
    })));
    set({ busy: '', notes: nts });
    return true;
  } catch (e) {
    if (alive()) set({ busy: '', error: e });
    return false;
  }
}
