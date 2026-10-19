/** Where an organization's own logo is read from, versioned so a new upload is a new address. */
export function orgLogoUrl(path: string, logoUpdatedAt: string | null | undefined): string | null {
  return logoUpdatedAt ? `/api${path}?v=${encodeURIComponent(logoUpdatedAt)}` : null;
}
