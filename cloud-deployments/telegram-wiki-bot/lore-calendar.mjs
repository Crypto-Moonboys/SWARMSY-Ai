// Public copy only. The operator promotes reviewed drafts to this binding.
// No user messages, model credentials, approval endpoint or second sender.
export function validDay(day) {
  return typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

export function validateCalendar(calendar) {
  if (!calendar || typeof calendar !== 'object' || Array.isArray(calendar) ||
      Object.keys(calendar).length > 31) throw new Error('Expected up to 31 dated entries');
  const seen = new Set();
  for (const [day, text] of Object.entries(calendar)) {
    if (!validDay(day) || typeof text !== 'string' || text.length < 12 || text.length > 550 ||
        text !== text.trim() || /[\p{Cc}\p{Cf}<>@]|https?:|www\.|^\/|\b(?:sk-|github_pat_|ghp_)/iu.test(text)) {
      throw new Error('Expected a UTC date and a single short plain-text lore passage');
    }
    const key = text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
    if (!key || seen.has(key)) throw new Error('Duplicate or empty lore');
    seen.add(key);
  }
  return calendar;
}

export function approvedLore(raw, day) {
  if (!validDay(day) || typeof raw !== 'string' || raw.length > 40000) return '';
  try {
    const calendar = validateCalendar(JSON.parse(raw));
    return Object.hasOwn(calendar, day) ? calendar[day] : '';
  } catch {
    return '';
  }
}
