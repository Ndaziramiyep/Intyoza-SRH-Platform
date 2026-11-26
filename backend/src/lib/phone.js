// Rwandan mobile numbers: accepts 07XXXXXXXX or +2507XXXXXXXX (spaces and dashes ignored)
// and returns the normalised +2507XXXXXXXX form, or null when the number is not valid.
export function normalizeRwandaPhone(input) {
  if (typeof input !== 'string') return null;
  const compact = input.replace(/[\s-]/g, '');
  if (/^07\d{8}$/.test(compact)) return `+250${compact.slice(1)}`;
  if (/^\+2507\d{8}$/.test(compact)) return compact;
  return null;
}
