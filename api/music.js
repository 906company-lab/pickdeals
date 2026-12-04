import { del } from '@vercel/blob';

const FILE_PATH = 'music.json';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
  const GITHUB_REPO = process.env.GITHUB_REPO;
  const apiUrl = `https://api.github.com/repos/${GITHUB_REPO}/contents/${FILE_PATH}`;
  const ghHeaders = {
    Authorization: `token ${GITHUB_TOKEN}`,
    Accept: 'application/vnd.github.v3+json',
    'User-Agent': 'pickdeals'
  };
  const isAdmin = req.headers['authorization'] === `Bearer ${process.env.ADMIN_PASSWORD}`;

  try {
    // Ambil isi music.json yang sekarang
    const getRes = await fetch(apiUrl, { headers: ghHeaders });
    if (!getRes.ok) {
      return res.status(500).json({ error: 'Gagal membaca daftar musik' });
    }
    const file = await getRes.json();
    let songs = [];
    try {
      songs = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    } catch (e) {
      songs = [];
    }

    // PENGUNJUNG: hanya lihat lagu yang aktif. ADMIN: lihat semua.
    if (req.method === 'GET') {
      if (isAdmin) return res.status(200).json(songs);
      return res.status(200).json(songs.filter(s => s.active !== false));
    }

    // SIMPAN: hanya admin
    if (req.method === 'POST') {
      if (!isAdmin) return res.status(401).json({ error: 'Password salah!' });

      const newSongs = req.body && req.body.songs;
      if (!Array.isArray(newSongs)) {
        return res.status(400).json({ error: 'Data tidak valid' });
      }

      const content = Buffer.from(JSON.stringify(newSongs, null, 2), 'utf8').toString('base64');
      const putRes = await fetch(apiUrl, {
        method: 'PUT',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Update music via admin panel',
          content,
          sha: file.sha
        })
      });
      if (!putRes.ok) {
        return res.status(500).json({ error: 'Gagal menyimpan daftar musik' });
      }

      // Hapus file MP3 dari cloud untuk lagu yang dihapus dari daftar
      try {
        const keep = new Set(newSongs.map(s => s.url));
        const removed = songs.map(s => s.url).filter(u => u && !keep.has(u));
        if (removed.length) await del(removed);
      } catch (e) {
        // Kalau gagal hapus file, daftar tetap tersimpan
      }

      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: 'Terjadi kesalahan server' });
  }
}
