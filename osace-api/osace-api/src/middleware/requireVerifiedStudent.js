/**
 * Middleware reutilizabil care permite accesul doar utilizatorilor verificati
 * (sau automat rolurilor admin / coordonator).
 */
function createRequireVerifiedStudent(pool) {
  return async function requireVerifiedStudent(req, res, next) {
    try {
      const role = req.user?.role;
      if (role === 'admin' || role === 'coordonator') {
        return next();
      }

      const result = await pool.query(
        'SELECT student_verification_status FROM users WHERE id = $1',
        [req.user.userId]
      );

      if (result.rowCount === 0) {
        return res.status(401).json({ error: 'Token invalid sau expirat.' });
      }

      const verifStatus = result.rows[0].student_verification_status || 'unverified';
      if (verifStatus !== 'verified') {
        const isEn = (req.headers['accept-language'] || '').toLowerCase().startsWith('en');
        return res.status(403).json({
          error: 'student_not_verified',
          message: isEn
            ? 'You need to verify your student ID before performing this action.'
            : 'Trebuie să îți verifici legitimația de student înainte de a efectua această acțiune.',
          verif_status: verifStatus,
        });
      }

      return next();
    } catch (err) {
      console.error('[Middleware requireVerifiedStudent] Eroare:', err.message);
      return res.status(500).json({ error: 'Eroare server la verificarea statutului de student.' });
    }
  };
}

module.exports = { createRequireVerifiedStudent };
