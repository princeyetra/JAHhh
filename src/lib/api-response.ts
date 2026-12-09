export async function apiErrorMessage(response: Response, fallback: string) {
  const body = await response.text().catch(() => "");
  try {
    const data = JSON.parse(body) as { error?: unknown };
    if (typeof data.error === "string" && data.error.trim()) return data.error;
  } catch { /* Hosts and gateways can return HTML rather than JSON when a service fails. */ }
  if (response.status === 413) return "The hosting service rejected this upload before JAH could read it. Try a smaller file or split the PDF into sections.";
  if (response.status === 502 || response.status === 503 || response.status === 504) return `JAH’s server is temporarily unavailable (HTTP ${response.status}). Wait a moment and try again.`;
  if (response.status === 404) return "The JAH service is missing from this deployment. Refresh the app, and contact the owner if it continues.";
  if (response.status >= 500) return `JAH’s server returned an error (HTTP ${response.status}). Please retry; if it continues, share this code with the app owner.`;
  const plainText = body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return plainText && !/<\s*!doctype|<\s*html|<\s*body/i.test(body) ? plainText.slice(0, 220) : fallback;
}

export async function readApiJson<T>(response: Response, fallback: string): Promise<T> {
  const body = await response.text();
  let data: unknown;
  try { data = JSON.parse(body); }
  catch {
    if (!response.ok) throw new Error(await apiErrorMessage(new Response(body, { status: response.status }), fallback));
    throw new Error(`JAH returned a web page instead of the expected response (HTTP ${response.status}). Refresh and try again.`);
  }
  if (!response.ok) {
    const message = data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error : await apiErrorMessage(new Response(body, { status: response.status }), fallback);
    throw new Error(message || fallback);
  }
  return data as T;
}
