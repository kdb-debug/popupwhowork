// 휴대폰 번호 정규화. 저장 형식은 Supabase Auth 와 같은 '821012345678' ('+' 없음)
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let local: string;
  if (digits.startsWith('82')) local = '0' + digits.slice(2);
  else local = digits;
  if (!/^01[016789]\d{7,8}$/.test(local)) return null;
  return '82' + local.slice(1);
}

/** '821012345678' → '010-1234-5678' */
export function formatPhone(stored: string): string {
  const local = stored.startsWith('82') ? '0' + stored.slice(2) : stored;
  if (local.length === 11) return `${local.slice(0, 3)}-${local.slice(3, 7)}-${local.slice(7)}`;
  if (local.length === 10) return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
  return local;
}

/** 문자 발송용 국내 번호 '01012345678' */
export function toLocalPhone(stored: string): string {
  return stored.startsWith('82') ? '0' + stored.slice(2) : stored;
}
