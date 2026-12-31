// The five-minute shift: its rules, and the title you go home with.
export const SHIFT = { length: 300000, grace: 60000, pauses: 3, longest: 1800000 };
/** One title per shift, by how it was ridden. The first line that fits wins. */
export function shiftTitle({ n, total, condition = 100, onTime = 0, reds = 0, spills = 0, falls = 0, sky = {} }) {
  if (!n) return 'Still Warming Up';
  if (total >= 400) return 'Bandra Legend';
  if (sky.rain && n > 1) return 'Monsoon Master';
  if (falls > 1 || spills > 3) return 'Pothole Survivor';
  if (reds > 2) return 'Signal? What Signal?';
  if (sky.night && n > 1) return 'Night Owl';
  if (n > 2 && onTime === n) return 'Always On Time';
  if (n > 1 && condition >= 98) return 'Steady Hands';
  if (n > 1 && !reds) return 'Signal Saint';
  return n === 1 ? 'First Drop Done' : 'Bandra Regular';
}
/** Fixed shift scores to chase, so the board is worth climbing on day one. */
export const HOUSE_SHIFTS = [['Tiffin Tai', 45], ['Signal Sameer', 95], ['Bandra Bijli', 160], ['Horn-OK Hema', 240], ['Phataphat Phiroz', 340]];
