import { createClient } from '@supabase/supabase-js';

const ADMIN_EMAIL = 'arikstor999@gmail.com';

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

  const {
    idea,
    topic,
    category = 'COWOK',
    style = 'natural candid iPhone photography',
    email = '',
    imageBase64 = null,
    imageMimeType = null,
    faceBase64 = null,
    faceMimeType = null,
    refBase64 = null,
    refMimeType = null
  } = req.body || {};

  const finalIdea = String(idea || topic || '').trim();
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

  let user = null;
  let isAdmin = String(email || '').trim().toLowerCase() === ADMIN_EMAIL;

  if (token) {
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user) {
      return res.status(401).json({ error: 'Sesi tidak valid' });
    }
    user = userData.user;
    isAdmin = String(user.email || '').trim().toLowerCase() === ADMIN_EMAIL;
  } else if (!isAdmin) {
    return res.status(401).json({ error: 'Token login tidak ada' });
  }

  if (!isAdmin && user?.id) {
    const { data: allowed, error: rpcErr } = await supabaseAdmin.rpc('consume_ai_credit', {
      p_user_id: user.id,
      p_email: user.email || ''
    });
    if (rpcErr || !allowed) {
      return res.status(402).json({ error: 'Kuota AI habis.' });
    }
  }

  const instruction = `
Kamu adalah prompt engineer untuk face-replacement / ganti wajah AI (CapCut AI, Whisk, Flow).
Tugas: buat 1 prompt bahasa Inggris yang siap salin, jelas, dan natural untuk mengganti wajah subjek dengan identitas wajah dari foto referensi yang diupload, sambil mempertahankan pose, outfit, pencahayaan, dan latar adegan.
Jangan memaksa wajah harus menghadap depan jika referensi memiliki sudut menoleh/samping; izinkan sudut wajah mengikuti adegan.

Input user:
- Catatan/Konsep: ${finalIdea || 'Ganti wajah sesuai foto referensi dengan hasil natural.'}
- Kategori: ${category}
- Gaya: ${style}

Balas HANYA JSON valid:
{"title":"judul singkat","category":"COWOK atau CEWEK","promp":"prompt bahasa Inggris siap pakai"}
`.trim();

  const parts = [{ text: instruction }];

  if (faceBase64 && faceMimeType) {
    parts.push({ inline_data: { mime_type: faceMimeType, data: faceBase64 } });
  }
  if (refBase64 && refMimeType) {
    parts.push({ inline_data: { mime_type: refMimeType, data: refBase64 } });
  }
  if (!faceBase64 && !refBase64 && imageBase64 && imageMimeType) {
    parts.push({ inline_data: { mime_type: imageMimeType, data: imageBase64 } });
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      if (!isAdmin && user?.id) {
        await supabaseAdmin.rpc('refund_ai_credit', { p_user_id: user.id }).catch(() => {});
      }
      return res.status(response.status).json({
        error: data?.error?.message || 'Gagal panggil Gemini'
      });
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    let parsed = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { title: finalIdea.slice(0, 60), category: 'COWOK', promp: rawText };
    }

    const promptText = parsed.promp || rawText || '';
    return res.status(200).json({
      title: parsed.title || finalIdea.slice(0, 60) || 'Prompt Ganti Wajah',
      category: parsed.category === 'CEWEK' ? 'CEWEK' : 'COWOK',
      promp: promptText,
      prompt: promptText,
      adminBypass: isAdmin
    });
  } catch (err) {
    if (!isAdmin && user?.id) {
      await supabaseAdmin.rpc('refund_ai_credit', { p_user_id: user.id }).catch(() => {});
    }
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
