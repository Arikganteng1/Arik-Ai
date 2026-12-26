import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "",
  process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
);

function parseDevice(ua = "") {
  const isMobile = /android|iphone|ipad|ipod|mobile/i.test(ua);
  let os = "Other";
  if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/mac os/i.test(ua)) os = "macOS";

  let browser = "Browser";
  if (/edg/i.test(ua)) browser = "Edge";
  else if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = "Safari";
  else if (/firefox/i.test(ua)) browser = "Firefox";

  return { device_type: isMobile ? "HP / Mobile" : "Desktop / Laptop", os, browser };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const parsed = parseDevice(req.headers["user-agent"] || "");

    const { error } = await supabase.from("device_logs").insert({
      device_id: String(body.deviceId || "unknown"),
      device_type: parsed.device_type,
      os: parsed.os,
      browser: parsed.browser,
      screen_size: String(body.screen || ""),
      user_email: body.email ? String(body.email) : null,
      last_path: String(body.path || "/"),
    });

    if (error) return res.status(400).json({ ok: false, error: error.message });
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(400).json({ ok: false });
  }
}
