const DOMAIN = 'educenter.app';

export function phoneToEmail(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  return `${digits}@${DOMAIN}`;
}

export function emailToPhone(email: string): string {
  const match = email.match(/^(\d+)@/);
  return match ? `+${match[1]}` : email;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  return digits.startsWith('998') ? `+${digits}` : `+${digits}`;
}
