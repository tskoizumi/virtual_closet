// 日付の数え方を1か所にまとめる。朝4時で日付を切り替える
// （夜中の0時をまたいだ瞬間に、寝る前に選んでいた案が消えないように）。
// 24時間で割ると、昨日の朝7:30に着た服が今朝7:00に「今日着た」になっていた。
const SHIFT = 4 * 3600000;

export const today = () => new Date(Date.now() - SHIFT);
export const dayKey = (t = Date.now()) => new Date(t - SHIFT).toLocaleDateString('sv-SE');
const dayNo = (t) => {
  const d = new Date(t - SHIFT);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
};
export const daysSince = (t, now = Date.now()) => dayNo(now) - dayNo(t);

export function wornLabel(t) {
  if (!t) return 'まだ着ていない';
  const d = daysSince(t);
  return d <= 0 ? '今日着た' : d === 1 ? '昨日着た' : `${d}日前に着た`;
}
