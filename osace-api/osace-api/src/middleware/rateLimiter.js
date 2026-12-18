const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// Sare peste limitare doar in development/test explicit, fișiere statice sau stream/thumbnail-uri cu ticket semnat (au propriul limiter dedicat)
const skipInDevOrStatic = (req) => {
  if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') return true;
  if (req.path && (
    req.path.startsWith('/uploads') ||
    req.path.startsWith('/assets') ||
    req.path.startsWith('/api/archive/stream/') ||
    req.path.startsWith('/api/archive/public/share-file/')
  )) return true;
  return false;
};

// 1. Limitator Global: Pentru întregul API
// Permite 1500 de request-uri la fiecare 15 minute pe IP (optimizat pentru Wi-Fi universitar partajat / NAT)
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1500,
  message: { error: 'Prea multe cereri de la acest IP, te rugăm să încerci din nou mai târziu.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInDevOrStatic,
});

// 2. Limitator Autentificare pe IP: Pentru /login, /register-*, /*-reset
// Permite 30 de request-uri la 5 minute pe IP pentru a nu bloca studenții conectați pe același IP de facultate
const authLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  message: { error: 'Prea multe încercări de autentificare de pe această rețea, te rugăm să încerci din nou în 5 minute.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInDevOrStatic,
});

// 3. Limitator Autentificare per Email: Protecție anti brute-force țintită pe cont
// Permite 5 încercări la 5 minute pe adresa de email (fallback pe IP normalizat IPv6 dacă lipsește emailul)
const authEmailLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => {
    const rawEmail = req.body && typeof req.body.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : '';
    if (rawEmail) return `email:${rawEmail}`;
    return `ip:${ipKeyGenerator(req.ip || '')}`;
  },
  message: { error: 'Prea multe încercări pentru acest cont. Te rugăm să încerci din nou în 5 minute.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInDevOrStatic,
});

// 4. Limitator Acțiuni Eveniment: Pentru /attend, /unattend și /confirm-presence
// Permite 15 request-uri pe minut pe IP
const eventActionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  message: { error: 'Prea multe acțiuni rapide! Te rugăm să aștepți un minut.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInDevOrStatic,
});

module.exports = {
  globalLimiter,
  authLimiter,
  authEmailLimiter,
  eventActionLimiter,
};
