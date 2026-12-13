import { Router } from 'express';
import pool, { query } from '../database/db';
import { transactionContext } from '../database/transaction';

// Optional telemetry shares the request connection, with a savepoint so failure
// cannot abort the business transaction or exhaust the pool under concurrent logins.
async function telemetryQuery(sql: string, params: any[]) {
 const client=transactionContext.getStore();
 if (!client) return pool.query(sql,params);
 await client.query('SAVEPOINT optional_telemetry');
 try { const result=await client.query(sql,params); await client.query('RELEASE SAVEPOINT optional_telemetry'); return result; }
 catch(error) { await client.query('ROLLBACK TO SAVEPOINT optional_telemetry'); await client.query('RELEASE SAVEPOINT optional_telemetry'); throw error; }
}
import { authenticate, AuthRequest } from '../middleware/auth';

const router = Router();

// Helper: silently log activity (never throws — won't break existing flows)
export async function logActivity(userId: number | string, actionType: string, metadata?: string) {
  try {
    await telemetryQuery(
      'INSERT INTO user_activity (user_id, action_type, metadata, created_at) VALUES ($1, $2, $3, NOW())',
      [userId, actionType, metadata || null]
    );
  } catch (e) {
    console.warn('Activity tracking write failed');
  }
}

// Helper: silently log login session
export async function logLoginSession(userId: number | string, deviceFingerprint: string, deviceInfo: string, ipAddress: string, isPWA: boolean = false) {
  try {
    await telemetryQuery(
      'INSERT INTO login_sessions (user_id, device_fingerprint, device_info, ip_address, is_pwa, login_time) VALUES ($1, $2, $3, $4, $5, NOW())',
      [userId, deviceFingerprint, deviceInfo, ipAddress, isPWA]
    );
  } catch (e) {
    console.warn('Login tracking write failed');
  }
}

// Helper: silently update last_seen
export async function updateLastSeen(userId: number | string) {
  try {
    await telemetryQuery('UPDATE users SET last_seen = NOW() WHERE id = $1', [userId]);
  } catch (e) { console.warn('Last-seen tracking failed'); }
}

// POST /activity-monitor/heartbeat — Silent "last seen" ping (any authenticated user)
router.post('/heartbeat', authenticate, async (req: AuthRequest, res) => {
  try {
    const { isPWA } = req.body;
    await query('UPDATE users SET last_seen = NOW(), is_pwa = $2 WHERE id = $1', [req.user!.id, isPWA || false]);
    res.json({ ok: true });
  } catch (e) {
    // Fallback without is_pwa column
    try { await query('UPDATE users SET last_seen = NOW() WHERE id = $1', [req.user!.id]); } catch (_) {}
    res.json({ ok: true });
  }
});

// GET /activity-monitor/summary — Dashboard card data (Master only)
router.get('/summary', authenticate, async (req: AuthRequest, res) => {
  if (req.user!.role !== 'MASTER') return res.status(403).json({ error: 'Forbidden' });
  try {
    const activeResult = await query(
      `SELECT COUNT(DISTINCT user_id) as count FROM login_sessions WHERE login_time > NOW() - INTERVAL '7 days'`
    );
    const loginsResult = await query(
      `SELECT COUNT(*) as count FROM login_sessions WHERE login_time > NOW() - INTERVAL '7 days'`
    );
    const suspiciousResult = await query(
      `SELECT COUNT(*) as count FROM (
        SELECT device_fingerprint FROM login_sessions ls
        JOIN users u ON ls.user_id = u.id
        WHERE ls.login_time > NOW() - INTERVAL '30 days'
        AND ls.device_fingerprint NOT IN (
          SELECT da.device_fingerprint FROM dismissed_alerts da
          WHERE da.dismissed_at > (SELECT MAX(ls3.login_time) FROM login_sessions ls3 WHERE ls3.device_fingerprint = da.device_fingerprint)
        )
        GROUP BY device_fingerprint
        HAVING COUNT(DISTINCT u.role) > 1 AND COUNT(DISTINCT ls.user_id) > 1
      ) sub`
    );
    res.json({
      activeUsersLast7Days: parseInt(activeResult.rows[0]?.count || '0'),
      totalLoginsLast7Days: parseInt(loginsResult.rows[0]?.count || '0'),
      suspiciousDevices: parseInt(suspiciousResult.rows[0]?.count || '0'),
    });
  } catch (e) {
    res.json({ activeUsersLast7Days: 0, totalLoginsLast7Days: 0, suspiciousDevices: 0 });
  }
});

// GET /activity-monitor/device-sessions
router.get('/device-sessions', authenticate, async (req: AuthRequest, res) => {
  if (req.user!.role !== 'MASTER') return res.status(403).json({ error: 'Forbidden' });
  try {
    const result = await query(
      `SELECT ls.*, u.name, u.email, u.role
       FROM login_sessions ls JOIN users u ON ls.user_id = u.id
       ORDER BY ls.login_time DESC LIMIT 200`
    );
    res.json(result.rows);
  } catch (e) { res.json([]); }
});

// GET /activity-monitor/suspicious
router.get('/suspicious', authenticate, async (req: AuthRequest, res) => {
  if (req.user!.role !== 'MASTER') return res.status(403).json({ error: 'Forbidden' });
  try {
    const result = await query(
      `SELECT ls.device_fingerprint, ls.device_info,
              json_agg(json_build_object('user_id', u.id, 'name', u.name, 'role', u.role, 'email', u.email, 'login_time', ls.login_time)) as users
       FROM login_sessions ls JOIN users u ON ls.user_id = u.id
       WHERE ls.login_time > NOW() - INTERVAL '30 days'
       AND ls.device_fingerprint NOT IN (
         SELECT da.device_fingerprint FROM dismissed_alerts da
         WHERE da.dismissed_at > (SELECT MAX(ls3.login_time) FROM login_sessions ls3 WHERE ls3.device_fingerprint = da.device_fingerprint)
       )
       AND ls.device_fingerprint IN (
         SELECT device_fingerprint FROM login_sessions ls2
         JOIN users u2 ON ls2.user_id = u2.id
         WHERE ls2.login_time > NOW() - INTERVAL '30 days'
         GROUP BY device_fingerprint
         HAVING COUNT(DISTINCT u2.role) > 1 AND COUNT(DISTINCT ls2.user_id) > 1
       )
       GROUP BY ls.device_fingerprint, ls.device_info
       ORDER BY MAX(ls.login_time) DESC`
    );
    res.json(result.rows);
  } catch (e) { res.json([]); }
});

// POST /activity-monitor/dismiss-alert — Dismiss a suspicious device alert
router.post('/dismiss-alert', authenticate, async (req: AuthRequest, res) => {
  if (req.user!.role !== 'MASTER') return res.status(403).json({ error: 'Forbidden' });
  try {
    const { deviceFingerprint } = req.body;
    await query(
      'INSERT INTO dismissed_alerts (device_fingerprint, dismissed_by) VALUES ($1, $2)',
      [deviceFingerprint, req.user!.id]
    );
    res.json({ ok: true });
  } catch (e) {
    res.json({ ok: true }); // Silent
  }
});

// GET /activity-monitor/resident-activity — with last_action and last_seen
router.get('/resident-activity', authenticate, async (req: AuthRequest, res) => {
  if (req.user!.role !== 'MASTER') return res.status(403).json({ error: 'Forbidden' });
  try {
    const result = await query(
      `SELECT u.id, u.name, u.email, u.last_seen, u.is_pwa,
              training.current_year,
              (SELECT MAX(login_time) FROM login_sessions WHERE user_id = u.id) as last_login,
              GREATEST(
                procedures.last_created_at,
                (SELECT MAX(created_at) FROM presentations WHERE resident_id = u.id)
              ) as last_action,
              procedures.procedures_total, procedures.procedures_rated, procedures.procedures_pending,
              CASE WHEN training.current_year >= 2 OR reviews.has_assignments THEN reviews.pending END AS procedures_to_rate,
              CASE WHEN training.current_year >= 2 OR reviews.has_assignments THEN reviews.rated END AS procedures_rated_as_reviewer,
              (SELECT COUNT(*) FROM presentations WHERE resident_id = u.id) as presentations_total
       FROM users u
       CROSS JOIN LATERAL (
         SELECT MAX(year) AS current_year FROM resident_years WHERE resident_id = u.id
       ) training
       CROSS JOIN LATERAL (
         SELECT MAX(created_at) AS last_created_at,
                COUNT(*) AS procedures_total,
                COUNT(*) FILTER (WHERE status = 'RATED' OR detachment_verified) AS procedures_rated,
                COUNT(*) FILTER (WHERE status = 'PENDING' AND detachment_verified IS NOT TRUE) AS procedures_pending
         FROM surgical_logs WHERE resident_id = u.id
       ) procedures
       CROSS JOIN LATERAL (
         SELECT COUNT(*) > 0 AS has_assignments,
                COUNT(*) FILTER (WHERE status = 'PENDING') AS pending,
                COUNT(*) FILTER (WHERE status = 'RATED') AS rated
         FROM surgical_logs WHERE supervisor_id = u.id AND resident_id <> u.id
       ) reviews
       WHERE u.role = 'RESIDENT' AND u.is_suspended = false
       ORDER BY u.name`
    );
    res.json(result.rows);
  } catch (e) { res.json([]); }
});

// GET /activity-monitor/supervisor-responsiveness — with last_action and last_seen
router.get('/supervisor-responsiveness', authenticate, async (req: AuthRequest, res) => {
  if (req.user!.role !== 'MASTER') return res.status(403).json({ error: 'Forbidden' });
  try {
    const result = await query(
      `SELECT u.id, u.name, u.email, u.last_seen, u.is_pwa,
              (SELECT MAX(login_time) FROM login_sessions WHERE user_id = u.id) as last_login,
              GREATEST(
                (SELECT MAX(rated_at) FROM surgical_logs WHERE supervisor_id = u.id AND status != 'PENDING'),
                (SELECT MAX(rated_at) FROM presentations WHERE supervisor_id = u.id AND status != 'PENDING')
              ) as last_action,
              (SELECT COUNT(*) FROM surgical_logs WHERE supervisor_id = u.id AND status = 'PENDING') as pending_procedures,
              (SELECT COUNT(*) FROM presentations WHERE supervisor_id = u.id AND status = 'PENDING') as pending_presentations,
              (SELECT COUNT(*) FROM surgical_logs WHERE supervisor_id = u.id AND status != 'PENDING') as rated_procedures_total,
              (SELECT COUNT(*) FROM presentations WHERE supervisor_id = u.id AND status != 'PENDING') as rated_presentations_total
       FROM users u
       WHERE u.role = 'SUPERVISOR' AND u.is_suspended = false
       ORDER BY u.name`
    );
    res.json(result.rows);
  } catch (e) { res.json([]); }
});

// GET /activity-monitor/supervisor-pending-details/:supervisorId — Which residents are waiting
router.get('/supervisor-pending-details/:supervisorId', authenticate, async (req: AuthRequest, res) => {
  if (req.user!.role !== 'MASTER') return res.status(403).json({ error: 'Forbidden' });
  try {
    const { supervisorId } = req.params;
    const procs = await query(
      `SELECT sl.id, sl.procedure as name, sl.date, sl.created_at, u.name as resident_name
       FROM surgical_logs sl JOIN users u ON sl.resident_id = u.id
       WHERE sl.supervisor_id = $1 AND sl.rating IS NULL AND sl.status = 'PENDING'
       ORDER BY sl.created_at ASC`, [supervisorId]
    );
    const pres = await query(
      `SELECT p.id, p.title as name, p.date, p.created_at, u.name as resident_name
       FROM presentations p JOIN users u ON p.resident_id = u.id
       WHERE p.supervisor_id = $1 AND p.rating IS NULL AND p.status = 'PENDING'
       ORDER BY p.created_at ASC`, [supervisorId]
    );
    res.json({ procedures: procs.rows, presentations: pres.rows });
  } catch (e) { res.json({ procedures: [], presentations: [] }); }
});

export default router;
