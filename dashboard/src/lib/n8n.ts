/** Sends a WhatsApp message through the n8n webhook from Build 3. Does nothing when the URL isn't set. */
export async function sendWhatsApp(to: string, text: string): Promise<'sent' | 'skipped' | 'failed'> {
  const url = import.meta.env.VITE_N8N_SEND_URL as string | undefined
  if (!url) return 'skipped'
  const key = import.meta.env.VITE_N8N_SEND_KEY as string | undefined
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { 'x-bvunza-key': key } : {}) },
      body: JSON.stringify({ to, text }),
    })
    return res.ok ? 'sent' : 'failed'
  } catch {
    return 'failed'
  }
}
