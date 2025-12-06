const express = require('express');
const multer = require('multer');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { v4: uuidv4 } = require('uuid');
const cors = require('cors');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Create uploads folder if not exists
const UPLOAD_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR);

// Multer storage setup
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, uuidv4() + ext);
  }
});
const upload = multer({ storage });

// SQLite database setup
const db = new sqlite3.Database(path.join(__dirname, 'tracks.db'));
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS tracks (
    id TEXT PRIMARY KEY,
    original_name TEXT,
    filename TEXT,
    title TEXT,
    artist TEXT,
    description TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
});

// Upload API
app.post('/api/upload', upload.single('trackFile'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });

  const id = uuidv4();
  const { title = '', artist = '', description = '' } = req.body;

  const stmt = db.prepare(`INSERT INTO tracks 
    (id, original_name, filename, title, artist, description)
    VALUES (?, ?, ?, ?, ?, ?)`);

  stmt.run(
    id,
    req.file.originalname,
    req.file.filename,
    title,
    artist,
    description,
    (err) => {
      if (err) return res.status(500).json({ error: 'Database error.' });
      res.json({ ok: true, id });
    }
  );

  stmt.finalize();
});

// List tracks
app.get('/api/tracks', (req, res) => {
  db.all(`SELECT * FROM tracks ORDER BY created_at DESC`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Database read error' });

    const tracks = rows.map(r => ({
      id: r.id,
      title: r.title || r.original_name,
      artist: r.artist || 'Unknown',
      description: r.description,
      url: `/api/stream/${r.id}`,
      created_at: r.created_at
    }));

    res.json(tracks);
  });
});

// Stream audio
app.get('/api/stream/:id', (req, res) => {
  const id = req.params.id;

  db.get(`SELECT filename FROM tracks WHERE id = ?`, [id], (err, row) => {
    if (err || !row) return res.status(404).send('Track not found');

    const filePath = path.join(UPLOAD_DIR, row.filename);

    res.sendFile(filePath);
  });
});

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
