// src/config/multer.js
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Definim locația de bază pentru toate upload-urile
const UPLOAD_DIRECTORY = process.env.UPLOAD_DIR || '/var/www/osace-uploads';
const PRIVATE_UPLOAD_DIRECTORY = process.env.PRIVATE_UPLOAD_DIR || path.join(UPLOAD_DIRECTORY, '.private');
const STUDENT_IDS_DIR = path.join(PRIVATE_UPLOAD_DIRECTORY, 'student-ids');
const LEGACY_STUDENT_IDS_DIR = path.join(UPLOAD_DIRECTORY, 'student-ids');

// --- Validare strictă tip fișier ---
// Verificăm ATÂT extensia fișierului CÂT ȘI MIME type-ul declarat.
// Ambele trebuie să fie în lista albă pentru a preveni upload-uri malițioase
// (ex: un .php redenumit în .jpg cu MIME type falsificat).

const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.heif'];
const ALLOWED_IMAGE_MIMETYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif'];

/**
 * File filter strict pentru imagini.
 * Verifică atât extensia cât și MIME type-ul.
 */
const strictImageFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (ALLOWED_IMAGE_EXTENSIONS.includes(ext) && ALLOWED_IMAGE_MIMETYPES.includes(mime)) {
    cb(null, true);
  } else {
    const err = new Error(`Tip de fișier nepermis (${ext}). Sunt acceptate doar: ${ALLOWED_IMAGE_EXTENSIONS.join(', ')}`);
    err.statusCode = 400;
    cb(err, false);
  }
};

/**
 * Șterge un fișier ignorând ENOENT.
 */
function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    fs.unlinkSync(filePath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`[Multer] Eroare la ștergerea fișierului (${filePath}):`, err.message);
    }
  }
}

/**
 * Verifică semnătura binară (magic bytes) a unei imagini salvate pe disc.
 * Dacă fișierul nu este o imagine validă (JPEG, PNG, GIF, WebP, HEIC/HEIF),
 * îl șterge de pe disc și returnează false.
 */
function validateImageMagicBytes(filePath) {
  let fd;
  try {
    const buffer = Buffer.alloc(12);
    fd = fs.openSync(filePath, 'r');
    const bytesRead = fs.readSync(fd, buffer, 0, 12, 0);
    if (bytesRead < 4) {
      safeUnlink(filePath);
      return false;
    }

    const isJpeg = bytesRead >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      bytesRead >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a;
    const isGif = bytesRead >= 4 && buffer.toString('ascii', 0, 4) === 'GIF8';
    const isWebp =
      bytesRead >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';
    const isHeic = bytesRead >= 8 && buffer.toString('ascii', 4, 8) === 'ftyp';

    if (isJpeg || isPng || isGif || isWebp || isHeic) {
      return true;
    }

    safeUnlink(filePath);
    return false;
  } catch (err) {
    safeUnlink(filePath);
    return false;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch (_) {}
    }
  }
}

// --- Configurare 1: Upload Avatar (pentru Profile) ---
const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.join(UPLOAD_DIRECTORY, 'avatars');
    fs.mkdirSync(uploadPath, { recursive: true });
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    if (!req.user || !req.user.userId) {
      return cb(new Error('Utilizator neautentificat pentru upload avatar'), null);
    }
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `${req.user.userId}-${Date.now()}${ext}`;
    cb(null, uniqueName);
  }
});

const uploadAvatar = multer({
  storage: avatarStorage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB
  fileFilter: strictImageFilter
});

// --- Configurare 2: Upload Imagini Postări (pentru Posts) ---
const postStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.join(UPLOAD_DIRECTORY, 'posts');
    fs.mkdirSync(uploadPath, { recursive: true });
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, 'osace-post-' + uniqueSuffix + ext);
  }
});

const uploadPostImages = multer({
  storage: postStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: strictImageFilter
});

// --- Configurare 3: Upload Legitimație Student (pentru Verificare, director privat) ---
const studentIdStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(STUDENT_IDS_DIR, { recursive: true });
    cb(null, STUDENT_IDS_DIR);
  },
  filename: (req, file, cb) => {
    if (!req.user || !req.user.userId) {
      return cb(new Error('Utilizator neautentificat pentru upload legitimație'), null);
    }
    const ext = path.extname(file.originalname).toLowerCase();
    const secureToken = crypto.randomBytes(16).toString('hex');
    const uniqueName = `student-id-${req.user.userId}-${Date.now()}-${secureToken}${ext}`;
    cb(null, uniqueName);
  }
});

const uploadStudentId = multer({
  storage: studentIdStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: strictImageFilter
});

// --- Configurare 4: Upload Fundal Profil (pentru Admin) ---
const backgroundStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.join(UPLOAD_DIRECTORY, 'backgrounds');
    fs.mkdirSync(uploadPath, { recursive: true });
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const token = crypto.randomBytes(6).toString('hex');
    cb(null, `bg-${Date.now()}-${token}${ext}`);
  },
});

const uploadBackground = multer({
  storage: backgroundStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: strictImageFilter,
});

// --- Configurare 5: Upload Imagini Merch / Ghid Mărimi (pentru Admin Points Shop) ---
const merchStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.join(UPLOAD_DIRECTORY, 'merch');
    fs.mkdirSync(uploadPath, { recursive: true });
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const token = crypto.randomBytes(6).toString('hex');
    cb(null, `merch-${Date.now()}-${token}${ext}`);
  },
});

const uploadMerchImage = multer({
  storage: merchStorage,
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB
  fileFilter: strictImageFilter,
});

// --- Configurare 6: Upload Logo Parteneri / Sponsori (pentru Admin) ---
const partnerLogoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.join(UPLOAD_DIRECTORY, 'partners');
    fs.mkdirSync(uploadPath, { recursive: true });
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    const token = crypto.randomBytes(6).toString('hex');
    cb(null, `partner-${Date.now()}-${token}${ext}`);
  },
});

const uploadPartnerLogo = multer({
  storage: partnerLogoStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: strictImageFilter,
});

module.exports = {
  uploadAvatar,
  uploadPostImages,
  uploadStudentId,
  uploadBackground,
  uploadMerchImage,
  uploadPartnerLogo,
  UPLOAD_DIRECTORY,
  PRIVATE_UPLOAD_DIRECTORY,
  STUDENT_IDS_DIR,
  LEGACY_STUDENT_IDS_DIR,
  validateImageMagicBytes,
  safeUnlink,
};
