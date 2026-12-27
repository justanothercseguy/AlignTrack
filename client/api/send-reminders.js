// Called by Vercel Cron (see vercel.json). The free Render server sleeps when idle, so this
// wakes it and asks it to send any reminders that are due.
const TOTAL_WAIT_MS = 110_000;
const RETRY_DELAY_MS = 3_000;

export default async function handler(request, response) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.authorization !== `Bearer ${secret}`) {
    return response.status(401).json({ success: false });
  }

  const apiUrl = (process.env.VITE_API_URL || '').replace(/\/+$/, '').replace(/\/api$/, '');
  if (!apiUrl) {
    return response.status(500).json({ success: false, message: 'VITE_API_URL is not set' });
  }

  const deadline = Date.now() + TOTAL_WAIT_MS;
  let lastProblem = 'no answer';
  while (Date.now() < deadline) {
    try {
      const result = await fetch(`${apiUrl}/api/cron/reminders`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(Math.max(1_000, deadline - Date.now())),
      });
      if (result.ok) {
        return response.status(200).json(await result.json());
      }
      lastProblem = `status ${result.status}`;
      // A wrong secret or address won't fix itself; 5xx usually means the server is still waking
      if (result.status < 500) break;
    } catch (error) {
      lastProblem = error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }

  console.error('Reminder run failed:', lastProblem);
  return response.status(502).json({ success: false, message: lastProblem });
}
