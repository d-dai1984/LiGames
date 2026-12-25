export function isDebugModeEnabled(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  const raw = (params.get('debug') ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true';
}
