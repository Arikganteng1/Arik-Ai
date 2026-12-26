import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!geminiKey || !supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({ error: 'Env server belum lengkap' });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!token) {
    return res.status(401).json({ error: 'Token login tidak ada' });
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
  if (userErr || !userData?.user) {
    return res.status(401).json({ error: 'Sesi tidak valid' });
  }

  const user = userData.user;
  const isAdmin = (user.email || '').toLowerCase() === 'arikstor999@gmail.com';

  const { data: allowed, error: rpcErr } = await supabaseAdmin.rpc('consume_ai_credit', {
    p_user_id: user.id,
    p_email: user.email || ''
  });

  if (rpcErr || !allowed) {
    return res.status(402).json({ error: 'Kuota AI habis. Beli 1x AI (Rp1.000) dulu.' });
  }

  const { idea, category = 'COWOK', style = 'natural candid iPhone photography' } = req.body || {};
  if (!idea || !String(idea).trim()) {
    return res.status(400).json({ error: 'Ide prompt wajib diisi' });
  }

  const instruction = `
Buatkan prompt AI foto berdasarkan input:
- Ide: ${idea}
- Kategori: ${category}
- Gaya: ${style}

Balas HANYA JSON valid:
{"title":"judul singkat","category":"COWOK atau CEWEK","promp":"prompt detail siap pakai"}
`.trim();

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: instruction }] }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      if (!isAdmin) {
        await supabaseAdmin.rpc('refund_ai_credit', { p_user_id: user.id }).catch(() => {});
      }
      return res.status(response.status).json({ error: data?.error?.message || 'Gagal panggil Gemini' });
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);
    return res.status(200).json({
      title: parsed.title || idea.slice(0, 60),
      category: parsed.category === 'CEWEK' ? 'CEWEK' : 'COWOK',
      promp: parsed.promp || ''
    });
  } catch (err) {
    if (!isAdmin) {
      await supabaseAdmin.rpc('refund_ai_credit', { p_user_id: user.id }).catch(() => {});
    }
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
