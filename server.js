const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_URL = process.env.PUBLIC_URL || '';
const PARTY_PIN = process.env.PARTY_PIN || '';
const MAX_PHOTOS = Number(process.env.MAX_PHOTOS || 500);
const MAX_STORAGE_BYTES = Number(process.env.MAX_STORAGE_MB || 2048) * 1024 * 1024;

const PHOTOS_DIR = path.join(__dirname, 'photos');
const META_FILE = path.join(PHOTOS_DIR, 'metadata.json');
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic']);

fs.mkdirSync(PHOTOS_DIR, { recursive: true });

app.use(express.json());
app.use((req, res, next) => {
  // Prevent direct static access to admin.html from non-localhost clients
  if (req.path === '/admin.html' && !isLocalhostRequest(req)) {
    return res.status(403).send('Forbidden: Host admin is only accessible from localhost.');
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));
app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.use(
  '/photos',
  express.static(PHOTOS_DIR, {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  })
);

// --- Security helpers: localhost-only & rate limiting ---
function isLocalhostRequest(req) {
  const addr = req.socket.remoteAddress || '';
  const isLoopback = addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  const hasProxyHeaders = Boolean(
    req.headers['cf-connecting-ip'] ||
      req.headers['cf-ray'] ||
      req.headers['x-forwarded-for']
  );
  return isLoopback && !hasProxyHeaders;
}

function requireLocalhost(req, res, next) {
  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Host-only action: must be accessed from localhost.' });
  }
  next();
}

function getClientIp(req) {
  const cfIp = req.headers['cf-connecting-ip'];
  if (cfIp) return String(cfIp).trim();
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) return String(forwarded).split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function createRateLimiter(maxHits, windowMs) {
  const hits = new Map();
  return {
    isLimited(key) {
      const now = Date.now();
      const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
      if (recent.length >= maxHits) {
        hits.set(key, recent);
        return true;
      }
      return false;
    },
    record(key) {
      const now = Date.now();
      const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
      recent.push(now);
      hits.set(key, recent);
    },
  };
}

const uploadLimiter = createRateLimiter(10, 5 * 60 * 1000); // 10 uploads per 5 min per IP
const pinFailLimiter = createRateLimiter(10, 15 * 60 * 1000); // 10 failed PINs per 15 min per IP

function getStorageStats() {
  const files = fs.readdirSync(PHOTOS_DIR).filter((file) => {
    const ext = path.extname(file).toLowerCase();
    return IMAGE_EXTS.has(ext);
  });
  let totalBytes = 0;
  for (const file of files) {
    totalBytes += fs.statSync(path.join(PHOTOS_DIR, file)).size;
  }
  return { count: files.length, totalBytes };
}

// --- Metadata persistence ---
function loadMetadata() {
  try {
    if (fs.existsSync(META_FILE)) {
      return JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
    }
  } catch (err) {
    console.error('Failed to read metadata.json:', err.message);
  }
  return {};
}

function saveMetadata(meta) {
  fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2));
}

function listPhotos({ includeHidden = false } = {}) {
  const meta = loadMetadata();
  const files = fs.readdirSync(PHOTOS_DIR).filter((file) => {
    const ext = path.extname(file).toLowerCase();
    return IMAGE_EXTS.has(ext);
  });

  let changed = false;
  const photos = [];

  for (const filename of files) {
    if (!meta[filename]) {
      const stat = fs.statSync(path.join(PHOTOS_DIR, filename));
      meta[filename] = {
        filename,
        uploader: '',
        caption: '',
        createdAt: stat.birthtimeMs || stat.mtimeMs || Date.now(),
        hidden: false,
      };
      changed = true;
    }
    const entry = meta[filename];
    if (includeHidden || !entry.hidden) {
      photos.push({
        ...entry,
        url: `/photos/${encodeURIComponent(filename)}`,
      });
    }
  }

  if (changed) saveMetadata(meta);
  photos.sort((a, b) => b.createdAt - a.createdAt);
  return photos;
}

// --- Network / QR helpers ---
function getLocalIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

function getShareUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL.replace(/\/$/, '');
  const hostHeader = req.get('host');
  if (hostHeader && !hostHeader.startsWith('localhost') && !hostHeader.startsWith('127.0.0.1')) {
    return `${req.protocol}://${hostHeader}`;
  }
  return `http://${getLocalIp()}:${PORT}`;
}

// --- Multer storage ---
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PHOTOS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const safeExt = IMAGE_EXTS.has(ext) ? ext : '.jpg';
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    cb(null, `party-${unique}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed.'));
    }
  },
});

// --- Server-Sent Events (SSE) for live slideshow ---
const sseClients = new Set();

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    res.write(payload);
  }
}

setInterval(() => {
  for (const res of sseClients) {
    res.write(': heartbeat\n\n');
  }
}, 25000);

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

// --- API Routes ---
app.get('/api/info', async (req, res) => {
  const shareUrl = getShareUrl(req);
  try {
    const qrDataUrl = await QRCode.toDataURL(shareUrl, {
      width: 360,
      margin: 2,
      color: { dark: '#0f2e1e', light: '#ffffff' },
    });
    res.json({
      shareUrl,
      qrDataUrl,
      requiresPin: Boolean(PARTY_PIN),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

app.get('/api/photos', (req, res) => {
  const includeHidden = req.query.includeHidden === '1';
  if (includeHidden && !isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Host-only action: must be accessed from localhost.' });
  }
  res.json({ photos: listPhotos({ includeHidden }) });
});

function preUploadGuard(req, res, next) {
  const ip = getClientIp(req);
  if (uploadLimiter.isLimited(ip)) {
    return res.status(429).json({ error: 'Too many uploads. Please wait a few minutes.' });
  }
  if (PARTY_PIN && pinFailLimiter.isLimited(ip)) {
    return res.status(429).json({ error: 'Too many incorrect PIN attempts. Try again later.' });
  }
  const { count, totalBytes } = getStorageStats();
  if (count >= MAX_PHOTOS || totalBytes >= MAX_STORAGE_BYTES) {
    return res.status(507).json({ error: 'Party photo storage limit reached.' });
  }
  next();
}

app.post('/api/upload', preUploadGuard, upload.single('photo'), (req, res) => {
  const ip = getClientIp(req);

  if (PARTY_PIN && req.body.pin !== PARTY_PIN) {
    if (req.file) fs.unlinkSync(req.file.path);
    pinFailLimiter.record(ip);
    return res.status(403).json({ error: 'Invalid party PIN' });
  }

  if (!req.file) {
    return res.status(400).json({ error: 'No photo uploaded' });
  }

  uploadLimiter.record(ip);

  const meta = loadMetadata();
  const entry = {
    filename: req.file.filename,
    uploader: String(req.body.uploader || '').trim().slice(0, 60),
    caption: String(req.body.caption || '').trim().slice(0, 140),
    createdAt: Date.now(),
    hidden: false,
  };
  meta[req.file.filename] = entry;
  saveMetadata(meta);

  const photo = {
    ...entry,
    url: `/photos/${encodeURIComponent(req.file.filename)}`,
  };

  broadcast('new-photo', photo);
  res.status(201).json({ photo });
});

app.post('/api/photos/:filename/hide', requireLocalhost, (req, res) => {
  const filename = path.basename(req.params.filename);
  const meta = loadMetadata();
  if (!meta[filename]) {
    return res.status(404).json({ error: 'Photo not found' });
  }

  meta[filename].hidden = Boolean(req.body?.hidden ?? true);
  saveMetadata(meta);

  if (meta[filename].hidden) {
    broadcast('remove-photo', { filename });
  } else {
    broadcast('new-photo', {
      ...meta[filename],
      url: `/photos/${encodeURIComponent(filename)}`,
    });
  }
  res.json({ photo: meta[filename] });
});

app.delete('/api/photos/:filename', requireLocalhost, (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(PHOTOS_DIR, filename);
  const meta = loadMetadata();

  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  delete meta[filename];
  saveMetadata(meta);

  broadcast('remove-photo', { filename });
  res.json({ deleted: filename });
});

// Clean routes for pages
app.get('/slideshow', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'slideshow.html'));
});

app.get('/admin', requireLocalhost, (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Error handler
app.use((err, _req, res, _next) => {
  res.status(400).json({ error: err.message || 'Upload error' });
});

app.listen(PORT, '0.0.0.0', () => {
  const localUrl = `http://${getLocalIp()}:${PORT}`;
  console.log('\n🎄 Christmas Party Photo Slideshow is running!');
  console.log(`   Upload & Gallery (QR target): ${PUBLIC_URL || localUrl}`);
  console.log(`   Projector Slideshow:          http://localhost:${PORT}/slideshow`);
  console.log(`   Host Admin (localhost only):  http://localhost:${PORT}/admin`);
  console.log(`   Photos saved to:              ${PHOTOS_DIR}\n`);
});
