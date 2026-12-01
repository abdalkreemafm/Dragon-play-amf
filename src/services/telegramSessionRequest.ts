export function buildTelegramBootstrapRequest(
  initData: string,
  accessToken: string
): { body: string; headers: Record<string, string> } | null {
  if (!initData.trim() || !accessToken.trim()) return null;
  return {
    body: JSON.stringify({ initData }),
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${accessToken}`,
    },
  };
}
