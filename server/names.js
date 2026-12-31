import { HOUSE } from '../shared/garage.js';
// Names appear on a public leaderboard and on share cards. This catches the obvious; `npm run admin` handles the rest.
// ANYWHERE is refused inside any name. WORD only as a word of its own, because Akshit, Harshita, Nazia and Brandi are real names.
const ANYWHERE = ['fuck', 'shithead', 'bullshit', 'shitty', 'asshole', 'bitch', 'bastard', 'cunt', 'nigger', 'nigga', 'faggot', 'rapist', 'hitler', 'whore', 'pussy', 'porn', 'chutiya', 'chutya', 'chootiya', 'bhosd', 'bhosad', 'madarchod', 'maderchod', 'behenchod', 'bhenchod', 'benchod', 'gaandu', 'lavde', 'lawde', 'jhaatu', 'randwa', 'haramzad', 'aaighal', 'zavadya', 'चूतिय', 'चुतिय', 'मादरचोद', 'भेनचोद', 'बहनचोद', 'भोसड', 'गांडू', 'लवडे', 'हरामज', 'झवाड'];
const WORD = ['shit', 'nazi', 'nazis', 'slut', 'sluts', 'dick', 'cock', 'penis', 'vagina', 'rape', 'sex', 'randi', 'lauda', 'lund', 'gandu', 'chut', 'bsdk', 'रंडी', 'लंड', 'चूत'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
const plain = s => s.normalize('NFKC').toLowerCase().replace(/[013457@$]/g, c => LEET[c] ?? '');
export const squash = s => plain(s).replace(/[^\p{L}\p{M}]/gu, '');
const once = s => s.replace(/(.)\1+/gu, '$1');   // fuuuck -> fuck
const ANY1 = ANYWHERE.map(once), WORD1 = new Set(WORD.map(once));
export function nameProblem(name) {
  const s = squash(name), words = plain(name).split(/[^\p{L}\p{M}]+/u).filter(Boolean);
  if (!s && !/\d/.test(name)) return 'Please enter a name';
  if (/https?:|www\.|\.(com|in|net|org|io|me)\b|@\w+\./i.test(name) || name.replace(/\D/g, '').length > 6) return 'Just a name, please. No links or phone numbers';
  const spelt = words.length > 1 && words.every(w => [...w].length === 1);  // s h i t
  if (ANYWHERE.some(b => s.includes(b)) || ANY1.some(b => once(s).includes(b)) || words.some(w => WORD1.has(once(w))) || spelt && WORD1.has(once(s))) return 'Please pick a friendlier name';
  if (HOUSE.some(([h]) => squash(h) === s)) return 'That name belongs to a house score';
  return '';
}
