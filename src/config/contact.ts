function normalizeEnvText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface OfficialContactConfig {
  hotline: string;
  email: string;
  address: string;
}

export const OFFICIAL_CONTACT: OfficialContactConfig = {
  hotline: normalizeEnvText(import.meta.env.VITE_SUPPORT_HOTLINE) ?? '1900 6868',
  email: normalizeEnvText(import.meta.env.VITE_SUPPORT_EMAIL) ?? 'hotro@motofix.vn',
  address: normalizeEnvText(import.meta.env.VITE_SUPPORT_ADDRESS) ?? 'TP. Hồ Chí Minh, Việt Nam',
};

export const SUPPORT_PHONE_HREF = `tel:${OFFICIAL_CONTACT.hotline.replace(/\s+/g, '')}`;
export const SUPPORT_EMAIL_HREF = `mailto:${OFFICIAL_CONTACT.email}`;
