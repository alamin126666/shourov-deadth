const WINGO_HISTORY_API =
  'https://draw.ar-lottery01.com/WinGo/WinGo_30S/GetHistoryIssuePage.json';

/**
 * Vercel serverless proxy for the live WinGo 30s draw history.
 * Keeps the upstream endpoint server-side so the browser never hits a CORS wall.
 */
export default async function handler(_req: any, res: any) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const upstream = await fetch(`${WINGO_HISTORY_API}?ts=${Date.now()}`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json, text/plain, */*',
        'User-Agent': 'Mozilla/5.0',
      },
    });
    clearTimeout(timeout);

    if (!upstream.ok) {
      res.status(upstream.status).json({ error: 'Upstream API error' });
      return;
    }

    const text = await upstream.text();
    const parsed = JSON.parse(text);
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.status(200).json(parsed);
  } catch (err) {
    res
      .status(502)
      .json({ error: err instanceof Error ? err.message : 'Failed to reach WinGo API' });
  }
}
