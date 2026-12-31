// Which festival is on? Real dates decide first; on other days the city sometimes celebrates anyway, because this is Bandra.
export const FESTIVALS = [
  { id: 'diwali', name: 'Diwali', hello: 'शुभ दीपावली! Happy Diwali' }, { id: 'holi', name: 'Holi', hello: 'होळीच्या शुभेच्छा! Happy Holi' },
  { id: 'ganesh', name: 'Ganesh Chaturthi', hello: 'गणपती बाप्पा मोरया!' }, { id: 'navratri', name: 'Navratri', hello: 'शुभ नवरात्री! Happy Navratri' },
  { id: 'durga', name: 'Durga Puja', hello: 'शुभ दुर्गा पूजा!' }, { id: 'eid', name: 'Eid', hello: 'ईद मुबारक! Eid Mubarak' },
  { id: 'christmas', name: 'Christmas', hello: 'नाताळच्या शुभेच्छा! Merry Christmas' }, { id: 'sankranti', name: 'Makar Sankranti', hello: 'तिळगूळ घ्या, गोड बोला! Happy Sankranti' },
];
export const festival = id => FESTIVALS.find(f => f.id === id) || null;
/** [festival, first day, last day]. Moon-based dates are listed year by year; the fixed ones repeat. */
const DATES = [['holi', '2027-03-21', '2027-03-23'], ['eid', '2027-03-09', '2027-03-11'], ['ganesh', '2027-09-04', '2027-09-14'], ['durga', '2027-10-06', '2027-10-09'], ['navratri', '2027-09-30', '2027-10-05'], ['diwali', '2027-10-27', '2027-10-31']], EVERY = [['christmas', '12-20', '12-31'], ['christmas', '01-01', '01-01'], ['sankranti', '01-13', '01-15']];
export function onDate(d = new Date()) {
  const p = n => String(n).padStart(2, '0'), md = `${p(d.getMonth() + 1)}-${p(d.getDate())}`, day = `${d.getFullYear()}-${md}`;
  return (DATES.find(([, a, b]) => day >= a && day <= b) || EVERY.find(([, a, b]) => md >= a && md <= b))?.[0] || null;
}
/** What the city is celebrating, for a picker set to 'auto', 'none' or one festival. Chance picks one ride in three on ordinary days. */
export function celebrate(choice = 'auto', d = new Date(), r = Math.random) {
  if (choice === 'none') return null; if (festival(choice)) return choice; const real = onDate(d); if (real) return real; return r() < 1 / 3 ? FESTIVALS[Math.floor(r() * FESTIVALS.length)].id : null;
}
