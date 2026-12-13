import { createHash } from 'crypto';
import { transactional } from '../database/transaction';
import { residentScope, ownedYear, validRating, procedureSupervisorAssignment } from '../security/policy';
import { Router } from 'express';
import { query } from '../database/db';
import { authenticate, authorize, AuthRequest } from '../middleware/auth';
import { sendNotification } from '../utils/notifications';
import { logActivity } from './activity-monitor';

// Helper to get user name (fallback to DB if not in JWT)
async function getUserName(user: any): Promise<string> {
  if (user.name) return user.name;
  const result = await query('SELECT name FROM users WHERE id = $1', [user.id]);
  return result.rows[0]?.name || 'Unknown';
}

// Surgical logs routes
const router = Router();

// Get logs for resident
router.get('/my-logs', authenticate, async (req: AuthRequest, res) => {
  try {
    const { yearId, startDate, endDate, procedureCategory, placeOfPractice, supervisorId } = req.query;

    let queryText = `
      SELECT sl.*, u.name as supervisor_name
      FROM surgical_logs sl
      LEFT JOIN users u ON sl.supervisor_id = u.id
      WHERE sl.resident_id = $1
    `;
    const params: any[] = [req.user!.id];
    let paramCount = 1;

    // Only filter by yearId if it's provided (not "all")
    if (yearId && yearId !== 'all') {
      paramCount++;
      params.push(yearId);
      queryText += ' AND sl.year_id = $' + paramCount;
    }
    if (startDate) {
      paramCount++;
      params.push(startDate);
      queryText += ' AND sl.date >= $' + paramCount;
    }
    if (endDate) {
      paramCount++;
      params.push(endDate);
      queryText += ' AND sl.date <= $' + paramCount;
    }
    if (procedureCategory) {
      paramCount++;
      params.push(procedureCategory);
      queryText += ' AND sl.procedure_category = $' + paramCount;
    }
    if (placeOfPractice) {
      paramCount++;
      params.push(placeOfPractice);
      queryText += ' AND sl.place_of_practice = $' + paramCount;
    }
    if (supervisorId) {
      paramCount++;
      params.push(supervisorId);
      queryText += ' AND sl.supervisor_id = $' + paramCount;
    }
    queryText += ' ORDER BY sl.date DESC';

    const result = await query(queryText, params);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch logs' });
  }
});

// Create log
const createLog = async (req: AuthRequest, res: any) => {
  try {
    const {
      yearId, date, mrn, patientName, age, sex, diagnosis, procedure,
      procedureType, procedureCategory, placeOfPractice, surgeryRole, supervisorId, remark,
      isDetachment, detachmentType, externalSupervisorName
    } = req.body;

    if (patientName != null && (typeof patientName !== 'string' || patientName.trim().length > 200)) return res.status(400).json({ error: 'Patient name must be at most 200 characters' });

    // Prevent self-assignment as supervisor
    if (supervisorId === req.user!.id) {
      return res.status(400).json({ error: 'You cannot assign yourself as supervisor' });
    }

    // If supervisor is a resident, enforce seniority (must be strictly senior)
    // Skip for detachment logs with external supervisor (no supervisorId)
    if (supervisorId) {
      const supervisorCheck = await query('SELECT role FROM users WHERE id = $1', [supervisorId]);
      if (supervisorCheck.rows.length > 0 && supervisorCheck.rows[0].role === 'RESIDENT') {
        const [myYearRes, supYearRes] = await Promise.all([
          query('SELECT MAX(year) as y FROM resident_years WHERE resident_id = $1', [req.user!.id]),
          query('SELECT MAX(year) as y FROM resident_years WHERE resident_id = $1', [supervisorId])
        ]);
        const myYear = myYearRes.rows[0]?.y || 0;
        const supYear = supYearRes.rows[0]?.y || 0;
        if (supYear <= myYear) {
          return res.status(400).json({ error: 'You can only be supervised by a senior resident (higher year) or a supervisor' });
        }
      }
    }

    const result = await query(
      `INSERT INTO surgical_logs (
        resident_id, year_id, date, mrn, age, sex, diagnosis, procedure,
        procedure_type, procedure_category, place_of_practice, surgery_role, supervisor_id, remark,
        is_detachment, detachment_type, external_supervisor_name, patient_name
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING *`,
      [req.user!.id, yearId, date, mrn, age, sex, diagnosis, procedure,
       procedureType, procedureCategory || 'MINOR', placeOfPractice, surgeryRole,
       isDetachment && !supervisorId ? null : supervisorId,
       remark || null,
       isDetachment || false, detachmentType || null, externalSupervisorName || null, patientName?.trim() || null]
    );

    // Send notification to supervisor if one is assigned (not external detachment)
    if (supervisorId && !isDetachment) {
      await sendNotification(
        supervisorId,
        `New surgical log assigned to you by ${await getUserName(req.user!)}`,
        result.rows[0].id,
        'procedure'
      );
    } else if (supervisorId && isDetachment) {
      // Detachment with a resident supervisor — still notify them
      await sendNotification(
        supervisorId,
        `New detachment surgical log assigned to you by ${await getUserName(req.user!)}`,
        result.rows[0].id,
        'procedure'
      );
    }

    res.status(201).json(result.rows[0]);
    await logActivity(req.user!.id, 'ADD_PROCEDURE');
  } catch (error) {
    res.status(500).json({ error: 'Failed to create log' });
  }
};
router.post('/', authenticate, ownedYear, procedureSupervisorAssignment, transactional(createLog));


router.post('/batch', authenticate, transactional(async (req: AuthRequest, res) => {
  const { records, requestKey } = req.body;
  if (req.user!.role !== 'RESIDENT') return res.status(403).json({error:'Forbidden'});
  if (!Array.isArray(records) || records.length < 1 || records.length > 30 || !/^[0-9a-f-]{36}$/i.test(requestKey || '')) return res.status(400).json({error:'Invalid batch'});
  const hash = createHash('sha256').update(JSON.stringify(records)).digest('hex');
  await query('SELECT pg_advisory_xact_lock(hashtext($1))', [req.user!.id + requestKey]);
  const existing = await query('SELECT request_hash, response FROM request_idempotency WHERE user_id=$1 AND request_key=$2', [req.user!.id,requestKey]);
  if (existing.rowCount) {
    if (existing.rows[0].request_hash !== hash) return res.status(409).json({error:'Request key already used for different records'});
    return res.status(201).json(existing.rows[0].response);
  }
  const saved = [];
  for (const record of records) {
    const nested = Object.assign(Object.create(req), {body:record}) as AuthRequest;
    let status = 200; let output: any; let valid = false;
    const response: any = {status(code: number) {status=code;return this;},json(data: any) {output=data;return this;}};
    await ownedYear(nested, response, () => {valid=true;});
    if (!valid) return res.status(status).json(output);
    valid=false; await procedureSupervisorAssignment(nested,response,()=>{valid=true;});
    if(!valid) return res.status(status).json(output);
    await createLog(nested, response);
    if (status >= 400) return res.status(status).json(output);
    saved.push(output);
  }
  await query('INSERT INTO request_idempotency(user_id,request_key,request_hash,response) VALUES($1,$2,$3,$4)',[req.user!.id,requestKey,hash,JSON.stringify(saved)]);
  res.status(201).json(saved);
}));

// Get logs to rate (for supervisors)
router.get('/to-rate', authenticate, async (req: AuthRequest, res) => {
  try {
    const result = await query(
      `SELECT sl.*, u.name as resident_name, ry.year as resident_year,
              (SELECT MAX(year) FROM resident_years current_year WHERE current_year.resident_id=sl.resident_id) AS resident_current_year
       FROM surgical_logs sl
       JOIN users u ON sl.resident_id = u.id
       JOIN resident_years ry ON sl.year_id = ry.id
       WHERE sl.supervisor_id = $1 AND sl.status = 'PENDING'
       ORDER BY sl.date DESC`,
      [req.user!.id]
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch logs to rate' });
  }
});

// Get count of logs to rate (for badge)
router.get('/to-rate/count', authenticate, async (req: AuthRequest, res) => {
  try {
    const result = await query(
      'SELECT COUNT(*) as count FROM surgical_logs WHERE supervisor_id = $1 AND status = $2',
      [req.user!.id, 'PENDING']
    );
    res.json({ count: parseInt(result.rows[0].count) });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch count' });
  }
});

async function closeProcedureAssignmentNotification(reviewerId: string, logId: string) {
  await query(
    "UPDATE notifications SET read = TRUE WHERE user_id = $1 AND log_id = $2 AND notification_type = 'procedure' AND read = FALSE",
    [reviewerId, logId]
  );
}

router.post('/:logId/dismiss-assignment', authenticate, authorize('RESIDENT', 'SUPERVISOR'), transactional(async (req: AuthRequest, res) => {
  const { logId } = req.params;
  const reviewerId = req.user!.id;
  const { rows: [dismissed] } = await query(
    `UPDATE surgical_logs
     SET supervisor_id = NULL, updated_at = NOW()
     WHERE id = $1 AND supervisor_id = $2 AND resident_id <> $2 AND status = 'PENDING'
     RETURNING resident_id`,
    [logId, reviewerId]
  );

  if (!dismissed) {
    return res.status(409).json({ error: 'This procedure is no longer pending in your review queue.' });
  }

  const reviewer = await getUserName(req.user!);
  await sendNotification(
    dismissed.resident_id,
    `${reviewer} dismissed your procedure assignment. Open All Procedures to review the log and select the correct reviewer.`,
    logId,
    'log_dismissed',
    `/all-procedures?procedureId=${encodeURIComponent(logId)}`
  );
  await closeProcedureAssignmentNotification(reviewerId, logId);
  res.json({ dismissed: true });
}));

// Rate log
router.post('/:logId/rate', authenticate, transactional(async (req: AuthRequest, res) => {
  try {
    const { logId } = req.params;
    const { rating, comment, anonymousComment } = req.body;
    const residentRater = req.user!.role === 'RESIDENT';
    const editRating = req.body.editRating === true;
    if (editRating && !residentRater) return res.status(403).json({ error: 'This edit is only for resident ratings' });
    if (rating != null && !validRating(rating)) return res.status(400).json({error:'Rating must be a number between 0 and 100'});

    // Check if trying to rate own procedure
    const selfCheck = await query(
      'SELECT resident_id, procedure_category FROM surgical_logs WHERE id = $1 AND supervisor_id = $2 FOR UPDATE',
      [logId, req.user!.id]
    );
    if (selfCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Log not found or unauthorized' });
    }
    if (selfCheck.rows[0].resident_id === req.user!.id) {
      return res.status(403).json({ error: 'You cannot rate your own procedure' });
    }

    // If rater is a resident, enforce seniority
    if (residentRater) {
      const [myYearRes, resYearRes] = await Promise.all([
        query('SELECT MAX(year) as y FROM resident_years WHERE resident_id = $1', [req.user!.id]),
        query('SELECT MAX(year) as y FROM resident_years WHERE resident_id = $1', [selfCheck.rows[0].resident_id])
      ]);
      const myYear = myYearRes.rows[0]?.y || 0;
      const resYear = resYearRes.rows[0]?.y || 0;
      if (myYear === 2 && !['Minor Surgery','MINOR_SURGERY'].includes(selfCheck.rows[0].procedure_category)) return res.status(403).json({error:'Year 2 residents can rate only Minor Surgery'});
      if (myYear <= resYear) {
        return res.status(403).json({ error: 'You can only rate junior residents (lower year than yours)' });
      }
    }

    const status = rating != null ? 'RATED' : 'NOT_WITNESSED';

    const result = await query(
      `UPDATE surgical_logs
       SET rating = $1, comment = $2, status = $3,
           rated_at = CASE WHEN $7 THEN rated_at ELSE NOW() END,
           updated_at = NOW(),
           anonymous_comment = CASE WHEN $7 THEN anonymous_comment ELSE $6 END
       WHERE id = $4 AND supervisor_id = $5
         AND (NOT $8 OR (
           ($7 AND status IN ('RATED', 'NOT_WITNESSED')
                AND rated_at::timestamptz + INTERVAL '24 hours' > statement_timestamp())
           OR (NOT $7 AND status = 'PENDING')
         ))
       RETURNING *`,
      [rating, comment, status, logId, req.user!.id, anonymousComment || null, editRating, residentRater]
    );

    if (result.rows.length === 0) {
      return res.status(409).json({
        error: editRating ? 'The 24-hour rating edit window has closed.' : 'This procedure already has a review.'
      });
    }

    const log = result.rows[0];
    const supervisorName = await getUserName(req.user!);

    // Convert rating to label for notification
    let ratingLabel = '';
    if (rating != null) {
      if (rating >= 90) ratingLabel = 'Excellent';
      else if (rating >= 71) ratingLabel = 'Good';
      else if (rating >= 50) ratingLabel = 'Satisfactory';
      else ratingLabel = 'Poor';
    }

    const notificationMessage = editRating
      ? `${supervisorName} updated the review of your surgical log${rating != null ? ` to ${ratingLabel}` : ' to Not Witnessed'}`
      : rating != null
      ? `Your surgical log has been rated as ${ratingLabel} by ${supervisorName}`
      : `Your surgical log was marked as not witnessed by ${supervisorName}`;

    await sendNotification(
      log.resident_id,
      notificationMessage,
      logId,
      'rated'
    );

    // Auto-dismiss the original "new log assigned" notification for this supervisor
    await query(
      "UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE AND (log_id = $2 OR (notification_type = 'procedure' AND log_id = $3))",
      [req.user!.id, logId, logId.toString()]
    );

    res.json(result.rows[0]);
    await logActivity(req.user!.id, 'RATE_PROCEDURE');
  } catch (error) {
    res.status(500).json({ error: 'Failed to rate log' });
  }
}));

// Get rated logs (with resident info for supervisors)
router.get('/rated', authenticate, async (req: AuthRequest, res) => {
  try {
    const result = await query(
      `SELECT sl.*,
              u.name as supervisor_name,
              res.name as resident_name,
              ry.year as resident_year,
              CASE WHEN $2 AND sl.status IN ('RATED', 'NOT_WITNESSED')
                   THEN sl.rated_at::timestamptz + INTERVAL '24 hours'
              END AS rating_edit_deadline
       FROM surgical_logs sl
       LEFT JOIN users u ON sl.supervisor_id = u.id
       LEFT JOIN users res ON sl.resident_id = res.id
       LEFT JOIN resident_years ry ON sl.year_id = ry.id
       WHERE sl.supervisor_id = $1 AND sl.status IN ('RATED', 'COMMENTED', 'NOT_WITNESSED')
       ORDER BY sl.rated_at DESC`,
      [req.user!.id, req.user!.role === 'RESIDENT']
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch rated logs' });
  }
});

// Get auto-suggestions
router.get('/suggestions', authenticate, async (req: AuthRequest, res) => {
  try {
    const { field } = req.query;

    if (field === 'diagnosis') {
      const result = await query(
        'SELECT DISTINCT diagnosis FROM surgical_logs WHERE resident_id = $1 ORDER BY diagnosis',
        [req.user!.id]
      );
      res.json(result.rows.map(r => r.diagnosis));
    } else if (field === 'procedure') {
      const result = await query(
        'SELECT DISTINCT procedure FROM surgical_logs WHERE resident_id = $1 ORDER BY procedure',
        [req.user!.id]
      );
      res.json(result.rows.map(r => r.procedure));
    } else {
      res.json([]);
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch suggestions' });
  }
});

// Get logs for a specific resident (for supervisors)
router.get('/resident/:residentId', authenticate, residentScope, async (req: AuthRequest, res) => {
  try {
    const { residentId } = req.params;
    const { year } = req.query;

    if (!year) {
      const result = await query(
        `SELECT sl.*, u.name as supervisor_name
         FROM surgical_logs sl
         LEFT JOIN users u ON sl.supervisor_id = u.id
         WHERE sl.resident_id = $1
         ORDER BY sl.date DESC`,
        [residentId]
      );
      return res.json(result.rows);
    }

    const yearResult = await query(
      'SELECT id FROM resident_years WHERE resident_id = $1 AND year = $2',
      [residentId, year]
    );

    if (yearResult.rows.length === 0) {
      return res.json([]);
    }

    const yearId = yearResult.rows[0].id;

    const result = await query(
      `SELECT sl.*, u.name as supervisor_name
       FROM surgical_logs sl
       LEFT JOIN users u ON sl.supervisor_id = u.id
       WHERE sl.resident_id = $1 AND sl.year_id = $2
       ORDER BY sl.date DESC`,
      [residentId, yearId]
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Operation failed: logs.ts:367');
    res.status(500).json({ error: 'Failed to fetch resident logs' });
  }
});

// Get supervisor's rated procedures (Master and Management with access)
router.get('/supervisor/:supervisorId/rated', authenticate, async (req: AuthRequest, res) => {
  try {
    const userRole = req.user!.role;

    if (userRole === 'MASTER' || userRole === 'MANAGEMENT') {
      // Allowed
    } else if (userRole === 'SUPERVISOR') {
      const userCheck = await query(
        'SELECT has_management_access FROM users WHERE id = $1',
        [req.user!.id]
      );
      if (!userCheck.rows[0]?.has_management_access) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    } else {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { supervisorId } = req.params;

    const result = await query(
      `SELECT sl.*,
              res.name as resident_name,
              res.profile_picture as resident_profile_picture,
              ry.year as resident_year
       FROM surgical_logs sl
       JOIN users res ON sl.resident_id = res.id
       JOIN resident_years ry ON sl.year_id = ry.id
       WHERE sl.supervisor_id = $1
       ORDER BY sl.created_at DESC`,
      [supervisorId]
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Operation failed: logs.ts:408');
    res.status(500).json({ error: 'Failed to fetch supervisor rated procedures' });
  }
});

// Add post-op follow-up comment (supervisor only, after rating)
router.post('/:logId/postop-followup', authenticate, transactional(async (req: AuthRequest, res) => {
  try {
    const { logId } = req.params;
    const { comment } = req.body;

    if (!comment || comment.trim() === '') {
      return res.status(400).json({ error: 'Comment is required' });
    }

    const checkResult = await query(
      `SELECT sl.*, res.name as resident_name
       FROM surgical_logs sl
       JOIN users res ON sl.resident_id = res.id
       WHERE sl.id = $1 AND sl.supervisor_id = $2 AND sl.status IN ('RATED', 'COMMENTED', 'NOT_WITNESSED')`,
      [logId, req.user!.id]
    );

    if (checkResult.rows.length === 0) {
      return res.status(404).json({ error: 'Rated log not found or unauthorized' });
    }

    const result = await query(
      `UPDATE surgical_logs
       SET postop_followup_comment = $1, postop_followup_at = NOW(), updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [comment.trim(), logId]
    );

    const log = checkResult.rows[0];
    const supervisorName = await getUserName(req.user!);
    await sendNotification(
      log.resident_id,
      `${supervisorName} added a post-op follow-up comment on your procedure: ${log.procedure}`,
      logId,
      'rated'
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Operation failed: logs.ts:454');
    res.status(500).json({ error: 'Failed to add post-op follow-up comment' });
  }
}));

// Update log (only if not rated)
router.put('/:logId', authenticate, procedureSupervisorAssignment, transactional(async (req: AuthRequest, res) => {
  try {
    const { logId } = req.params;
    const {
      date, mrn, patientName, age, sex, diagnosis, procedure,
      procedureType, procedureCategory, placeOfPractice, surgeryRole, supervisorId, remark
    } = req.body;

    if (patientName != null && (typeof patientName !== 'string' || patientName.trim().length > 200)) return res.status(400).json({ error: 'Patient name must be at most 200 characters' });

    const checkResult = await query(
      'SELECT status, resident_id, year_id, supervisor_id FROM surgical_logs WHERE id = $1 FOR UPDATE',
      [logId]
    );

    if (checkResult.rows.length === 0) {
      return res.status(404).json({ error: 'Log not found' });
    }

    if (checkResult.rows[0].resident_id !== req.user!.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const currentYear = await query('SELECT id FROM resident_years WHERE resident_id=$1 ORDER BY year DESC LIMIT 1',[req.user!.id]);
    if (currentYear.rows[0]?.id !== checkResult.rows[0].year_id) return res.status(400).json({error:'Only current-year records can be changed'});
    if (checkResult.rows[0].status !== 'PENDING') {
      return res.status(400).json({ error: 'Cannot edit a rated or confirmed procedure' });
    }

    const result = await query(
      `UPDATE surgical_logs
       SET date = $1, mrn = $2, age = $3, sex = $4, diagnosis = $5, procedure = $6,
           procedure_type = $7, procedure_category = $8, place_of_practice = $9,
           surgery_role = $10, supervisor_id = $11, remark = $12, patient_name = CASE WHEN $14::boolean THEN $15 ELSE patient_name END, updated_at = NOW()
       WHERE id = $13
       RETURNING *`,
      [date, mrn, age, sex, diagnosis, procedure, procedureType, procedureCategory,
       placeOfPractice, surgeryRole, supervisorId, remark || null, logId, patientName !== undefined, patientName?.trim() || null]
    );

    const previousReviewer = checkResult.rows[0].supervisor_id;
    const newReviewer = result.rows[0].supervisor_id;
    if (previousReviewer !== newReviewer) {
      if (previousReviewer) await closeProcedureAssignmentNotification(previousReviewer, logId);
      if (newReviewer) {
        await sendNotification(newReviewer, `New surgical log assigned to you by ${await getUserName(req.user!)}`, logId, 'procedure');
      }
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Operation failed: logs.ts:498');
    res.status(500).json({ error: 'Failed to update log' });
  }
}));

// Delete log (only if not rated)
router.delete('/:logId', authenticate, transactional(async (req: AuthRequest, res) => {
  try {
    const { logId } = req.params;

    const checkResult = await query(
      'SELECT status, resident_id, year_id FROM surgical_logs WHERE id = $1 FOR UPDATE',
      [logId]
    );

    if (checkResult.rows.length === 0) {
      return res.status(404).json({ error: 'Log not found' });
    }

    if (checkResult.rows[0].resident_id !== req.user!.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const currentYear = await query('SELECT id FROM resident_years WHERE resident_id=$1 ORDER BY year DESC LIMIT 1',[req.user!.id]);
    if (currentYear.rows[0]?.id !== checkResult.rows[0].year_id) return res.status(400).json({error:'Only current-year records can be changed'});
    if (checkResult.rows[0].status !== 'PENDING') {
      return res.status(400).json({ error: 'Cannot delete a rated or confirmed procedure' });
    }

    await query('DELETE FROM surgical_logs WHERE id = $1', [logId]);

    res.json({ message: 'Log deleted successfully' });
  } catch (error) {
    console.error('Operation failed: logs.ts:529');
    res.status(500).json({ error: 'Failed to delete log' });
  }
}));

// Master delete procedure (can delete any procedure including rated ones)
router.delete('/master/:logId', authenticate, authorize('MASTER'), transactional(async (req: AuthRequest, res) => {
  try {
    const { logId } = req.params;

    // Delete associated notifications first
    await query("DELETE FROM notifications WHERE log_id = $1", [logId]);

    const result = await query('DELETE FROM surgical_logs WHERE id = $1 RETURNING id, procedure', [logId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Procedure not found' });
    }

    res.json({ message: 'Procedure deleted by master: ' + result.rows[0].procedure });
  } catch (error) {
    console.error('Operation failed: logs.ts:550');
    res.status(500).json({ error: 'Failed to delete procedure' });
  }
}));

// Get detachment logs summary (for management/master) - includes procedures and presentations, grouped by month
router.get('/detachment-summary', authenticate, async (req: AuthRequest, res) => {
  try {
    const userRole = req.user!.role;
    if (userRole === 'MASTER' || userRole === 'MANAGEMENT') {
      // allowed
    } else if (userRole === 'SUPERVISOR') {
      const check = await query('SELECT has_management_access FROM users WHERE id = $1', [req.user!.id]);
      if (!check.rows[0]?.has_management_access) return res.status(403).json({ error: 'Forbidden' });
    } else {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Procedures grouped by resident + detachment_type + month
    const procResult = await query(
      `SELECT
        u.id as resident_id, u.name as resident_name,
        (SELECT MAX(year) FROM resident_years WHERE resident_id = u.id) as year,
        sl.detachment_type,
        TO_CHAR(sl.date, 'YYYY-MM') as detachment_month,
        COUNT(*) as procedure_count,
        BOOL_OR(sl.detachment_verified) as batch_verified,
        COUNT(CASE WHEN sl.detachment_verified = false THEN 1 END) as unverified_count,
        MAX(sl.detachment_rating) as detachment_rating,
        MAX(sl.detachment_comment) as detachment_comment
       FROM surgical_logs sl
       JOIN users u ON sl.resident_id = u.id
       WHERE sl.is_detachment = true
       GROUP BY u.id, u.name, sl.detachment_type, TO_CHAR(sl.date, 'YYYY-MM')`
    );

    // Presentations grouped by resident + detachment_type + month
    const presResult = await query(
      `SELECT
        u.id as resident_id, u.name as resident_name,
        (SELECT MAX(year) FROM resident_years WHERE resident_id = u.id) as year,
        p.detachment_type,
        TO_CHAR(p.date, 'YYYY-MM') as detachment_month,
        COUNT(*) as presentation_count,
        BOOL_OR(p.detachment_verified) as batch_verified,
        COUNT(CASE WHEN p.detachment_verified = false THEN 1 END) as pres_unverified_count,
        MAX(p.detachment_rating) as detachment_rating,
        MAX(p.detachment_comment) as detachment_comment
       FROM presentations p
       JOIN users u ON p.resident_id = u.id
       WHERE p.is_detachment = true
       GROUP BY u.id, u.name, p.detachment_type, TO_CHAR(p.date, 'YYYY-MM')`
    );

    const merged = new Map<string, any>();
    for (const row of procResult.rows) {
      const key = `${row.resident_id}-${row.detachment_type}-${row.detachment_month}`;
      merged.set(key, { ...row, procedure_count: parseInt(row.procedure_count), presentation_count: 0,
        unverified_count: parseInt(row.unverified_count || 0) });
    }
    for (const row of presResult.rows) {
      const key = `${row.resident_id}-${row.detachment_type}-${row.detachment_month}`;
      if (merged.has(key)) {
        const existing = merged.get(key);
        existing.presentation_count = parseInt(row.presentation_count);
        existing.unverified_count += parseInt(row.pres_unverified_count || 0);
        if (row.batch_verified) existing.batch_verified = true;
        if (row.detachment_rating && (!existing.detachment_rating || row.detachment_rating > existing.detachment_rating)) {
          existing.detachment_rating = row.detachment_rating;
          existing.detachment_comment = row.detachment_comment;
        }
      } else {
        merged.set(key, { ...row, procedure_count: 0, presentation_count: parseInt(row.presentation_count),
          unverified_count: parseInt(row.pres_unverified_count || 0) });
      }
    }

    const result = Array.from(merged.values()).sort((a, b) => {
      const nameComp = a.resident_name.localeCompare(b.resident_name);
      if (nameComp !== 0) return nameComp;
      return b.detachment_month.localeCompare(a.detachment_month); // newest first
    });
    res.json(result);
  } catch (error) {
    console.error('Operation failed: logs.ts:634');
    res.status(500).json({ error: 'Failed to fetch detachment summary' });
  }
});

// Get detachment logs for a specific resident + detachment type + optional month
router.get('/detachment/:residentId/:detachmentType', authenticate, residentScope, async (req: AuthRequest, res) => {
  try {
    const { residentId, detachmentType } = req.params;
    const { month } = req.query;

    const params: any[] = [residentId, detachmentType];
    let monthFilter = '';
    if (month) {
      params.push(month);
      monthFilter = ` AND TO_CHAR(sl.date, 'YYYY-MM') = $3`;
    }

    const procResult = await query(
      `SELECT sl.*, u.name as supervisor_name, 'procedure' as item_type
       FROM surgical_logs sl
       LEFT JOIN users u ON sl.supervisor_id = u.id
       WHERE sl.resident_id = $1 AND sl.is_detachment = true AND sl.detachment_type = $2${monthFilter}
       ORDER BY sl.date DESC`,
      params
    );

    const presParams: any[] = [residentId, detachmentType];
    let presMonthFilter = '';
    if (month) {
      presParams.push(month);
      presMonthFilter = ` AND TO_CHAR(p.date, 'YYYY-MM') = $3`;
    }

    const presResult = await query(
      `SELECT p.*, u.name as supervisor_name, 'presentation' as item_type
       FROM presentations p
       LEFT JOIN users u ON p.supervisor_id = u.id
       WHERE p.resident_id = $1 AND p.is_detachment = true AND p.detachment_type = $2${presMonthFilter}
       ORDER BY p.date DESC`,
      presParams
    );

    const combined = [...procResult.rows, ...presResult.rows].sort((a, b) =>
      new Date(b.date).getTime() - new Date(a.date).getTime()
    );

    res.json(combined);
  } catch (error) {
    console.error('Operation failed: logs.ts:683');
    res.status(500).json({ error: 'Failed to fetch detachment logs' });
  }
});

// Verify detachment logs batch (management/master)
router.post('/detachment-verify', authenticate, transactional(async (req: AuthRequest, res) => {
  try {
    const userRole = req.user!.role;
    if (userRole === 'MASTER' || userRole === 'MANAGEMENT') {
      // allowed
    } else if (userRole === 'SUPERVISOR') {
      const check = await query('SELECT has_management_access FROM users WHERE id = $1', [req.user!.id]);
      if (!check.rows[0]?.has_management_access) return res.status(403).json({ error: 'Forbidden' });
    } else {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { residentId, detachmentType, rating, comment, month, overrideAll } = req.body;

    if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({error:'Invalid month'});
    if (rating != null && !validRating(rating)) return res.status(400).json({error:'Rating must be between 0 and 100'});
    let totalVerified = 0;
    for (const table of ['surgical_logs', 'presentations']) {
      const result = await query(`UPDATE ${table}
        SET detachment_verified = true, detachment_rating = COALESCE($1, detachment_rating),
            detachment_comment = COALESCE($2, detachment_comment), detachment_verified_by = $3,
            detachment_verified_at = NOW(), updated_at = NOW()
        WHERE resident_id = $4 AND is_detachment = true AND detachment_type = $5
          AND ($6::text IS NULL OR TO_CHAR(date, 'YYYY-MM') = $6)
          AND ($7::boolean OR NOT COALESCE(detachment_verified, false)) RETURNING id`,
        [rating ?? null, comment || null, req.user!.id, residentId, detachmentType, month || null, !!overrideAll]);
      totalVerified += result.rowCount || 0;
    }

    // Send notification to resident
    const residentResult = await query('SELECT name FROM users WHERE id = $1', [residentId]);
    const verifierName = await getUserName(req.user!);

    await sendNotification(
      residentId,
      `Your ${detachmentType.replace(/_/g, ' ')} detachment logs have been verified by ${verifierName}`,
      null,
      'rated'
    );

    res.json({
      success: true,
      message: `Verified ${totalVerified} detachment items`,
      count: totalVerified
    });
  } catch (error) {
    console.error('Operation failed: logs.ts:735');
    res.status(500).json({ error: 'Failed to verify detachment logs' });
  }
}));

export default router;
