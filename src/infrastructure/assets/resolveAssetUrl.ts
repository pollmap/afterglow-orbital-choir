export function resolveAssetUrl(assetPath: string): string {
  const trimmed = assetPath.trim();
  if (!trimmed) return trimmed;
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(trimmed)) {
    return trimmed;
  }

  const base = import.meta.env.BASE_URL ?? './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedPath = trimmed.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}
