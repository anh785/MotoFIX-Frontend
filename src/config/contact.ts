function normalizeEnvText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface OfficialContactConfig {
  hotline: string | null;
  email: string | null;
  address: string | null;
}

export const OFFICIAL_CONTACT: OfficialContactConfig = {
  hotline: normalizeEnvText(import.meta.env.VITE_SUPPORT_HOTLINE),
  email: normalizeEnvText(import.meta.env.VITE_SUPPORT_EMAIL),
  address: normalizeEnvText(import.meta.env.VITE_SUPPORT_ADDRESS),
};
