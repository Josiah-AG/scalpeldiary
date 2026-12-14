import { transactional } from '../database/transaction';
import { isRestrictedTestReviewer, ownedYear, testPresentationAssignmentMessage } from '../security/policy';
import { Router } from 'express';
import { query } from '../database/db';
import { authenticate, AuthRequest } from '../middleware/auth';
import { sendNotification } from '../utils/notifications';

// Helper to get user name (fallback to DB if not in JWT)
async function getUserName(user: any): Promise<string> {
  if (user.name) return user.name;
  const result = await query('SELECT name FROM users WHERE id = $1', [user.id]);
  return result.rows[0]?.name || 'Unknown';
}

const router = Router();

// Create presentation assignment (Chief Resident & Supervisor)
router.post('/', authenticate, transactional(async (req: AuthRequest, res) => {
  try {
    // Check if user is Chief Resident or Supervisor
    const userRole = req.user!.role;
    let isChiefResident = false;

    if (userRole === 'RESIDENT') {
      const userCheck = await query('SELECT is_chief_resident FROM users WHERE id = $1', [req.user!.id]);
      isChiefResident = userCheck.rows[0]?.is_chief_resident;

      if (!isChiefResident) {
        return res.status(403).json({ error: 'Only Chief Residents can assign presentations' });
      }
    } else if (userRole !== 'SUPERVISOR') {
      return res.status(403).json({ error: 'Only Chief Residents and Supervisors can assign presentations' });
    }

    const { title, type, presenter_id, moderator_id, scheduled_date, description } = req.body;



    // Validate required fields
    if (!title || !type || !presenter_id || !moderator_id) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    if (isRestrictedTestReviewer(moderator_id, presenter_id)) {
      return res.status(403).json({ error: testPresentationAssignmentMessage });
    }

    let result;
    try {
      result = await query(
        `INSERT INTO presentation_assignments (
          title, presentation_type, presenter_id, moderator_id, scheduled_date, description, created_by, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'assigned') RETURNING *`,
        [title, String(type).toUpperCase().replace(/ /g, '_'), presenter_id, moderator_id, scheduled_date || null, description, req.user!.id]
      );
    } catch (insertError: any) {
      // Fallback: try with assigned_by column name
      if (insertError.message?.includes('created_by')) {
        result = await query(
          `INSERT INTO presentation_assignments (
            title, presentation_type, presenter_id, moderator_id, scheduled_date, description, assigned_by, status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'assigned') RETURNING *`,
          [title, String(type).toUpperCase().replace(/ /g, '_'), presenter_id, moderator_id, scheduled_date || null, description, req.user!.id]
        );
      } else {
        throw insertError;
      }
    }

    // Get moderator name for the notification
    const moderatorResult = await query('SELECT name FROM users WHERE id = $1', [moderator_id]);
    const moderatorName = moderatorResult.rows[0]?.name || 'a supervisor';
    const assignerName = await getUserName(req.user!);

    // Build notification message - avoid repeating name if assigner is the moderator
    let notifMessage;
    if (req.user!.id === moderator_id || assignerName === moderatorName) {
      notifMessage = `You have been assigned to present "${title}" to ${moderatorName}`;
    } else {
      notifMessage = `You have been assigned to present "${title}" to ${moderatorName} by ${assignerName}`;
    }

    // Send notification to the resident who was assigned the presentation
    await sendNotification(
      presenter_id,
      notifMessage,
      null,
      'presentation'
    );

    res.status(201).json(result.rows[0]);
  } catch (error: any) {
    console.error('Operation failed: presentation-assignments.ts:88');
    console.error('Operation failed: presentation-assignments.ts:89');
    res.status(500).json({ error: 'Failed to create presentation assignment', details: error.message });
  }
}));

// Get all assignments (Chief Resident & Supervisor)
router.get('/', authenticate, async (req: AuthRequest, res) => {
  try {
    const userRole = req.user!.role;
    let isChiefResident = false;

    if (userRole === 'RESIDENT') {
      const userCheck = await query('SELECT is_chief_resident FROM users WHERE id = $1', [req.user!.id]);
      isChiefResident = userCheck.rows[0]?.is_chief_resident;

      if (!isChiefResident) {
        return res.status(403).json({ error: 'Only Chief Residents can view all assignments' });
      }
    } else if (userRole !== 'SUPERVISOR') {
      return res.status(403).json({ error: 'Only Chief Residents and Supervisors can view all assignments' });
    }

    let result;

    // Chief Residents see ALL assignments
    if (isChiefResident) {
      result = await query(
        `SELECT pa.*, (pa.status = 'presented' AND pa.presentation_id IS NULL) AS linked_record_unavailable,
                presenter.name as presenter_name,
                moderator.name as moderator_name,
                creator.name as created_by_name
         FROM presentation_assignments pa
         JOIN users presenter ON pa.presenter_id = presenter.id
         JOIN users moderator ON pa.moderator_id = moderator.id
         LEFT JOIN users creator ON pa.created_by = creator.id
         WHERE pa.status = 'assigned'
            OR pa.status = 'presented'
         ORDER BY pa.created_at DESC`
      );
    }
    // Supervisors see only assignments they created OR where they are the moderator
    else if (userRole === 'SUPERVISOR') {
      result = await query(
        `SELECT pa.*, (pa.status = 'presented' AND pa.presentation_id IS NULL) AS linked_record_unavailable,
                presenter.name as presenter_name,
                moderator.name as moderator_name,
                creator.name as created_by_name
         FROM presentation_assignments pa
         JOIN users presenter ON pa.presenter_id = presenter.id
         JOIN users moderator ON pa.moderator_id = moderator.id
         LEFT JOIN users creator ON pa.created_by = creator.id
         WHERE (pa.created_by = $1 OR pa.moderator_id = $1)
         AND (pa.status = 'assigned'
              OR pa.status = 'presented')
         ORDER BY pa.created_at DESC`,
        [req.user!.id]
      );
    }

    if (!result) {
      return res.status(500).json({ error: 'Failed to fetch assignments' });
    }

    res.json(result.rows);
  } catch (error: any) {
    console.error('Operation failed: presentation-assignments.ts:154');
    res.status(500).json({ error: 'Failed to fetch assignments' });
  }
});

// Get my assigned presentations (Resident)
router.get('/my-assignments', authenticate, async (req: AuthRequest, res) => {
  try {
    if (req.user!.role !== 'RESIDENT') {
      return res.status(403).json({ error: 'Only residents can view their assignments' });
    }

    const result = await query(
      `SELECT pa.*, (pa.status = 'presented' AND pa.presentation_id IS NULL) AS linked_record_unavailable,
              moderator.name as moderator_name,
              creator.name as created_by_name
       FROM presentation_assignments pa
       JOIN users moderator ON pa.moderator_id = moderator.id
       LEFT JOIN users creator ON pa.created_by = creator.id
       WHERE pa.presenter_id = $1 AND pa.status = 'assigned'
       ORDER BY pa.scheduled_date ASC`,
      [req.user!.id]
    );

    res.json(result.rows);
  } catch (error: any) {
    console.error('Operation failed: presentation-assignments.ts:180');
    res.status(500).json({ error: 'Failed to fetch my assignments' });
  }
});

// Get count of pending assignments (Resident)
router.get('/my-assignments/count', authenticate, async (req: AuthRequest, res) => {
  try {
    if (req.user!.role !== 'RESIDENT') {
      return res.status(403).json({ error: 'Only residents can view their assignment count' });
    }

    const result = await query(
      `SELECT COUNT(*) as count
       FROM presentation_assignments
       WHERE presenter_id = $1 AND status = 'assigned'`,
      [req.user!.id]
    );

    res.json({ count: parseInt(result.rows[0].count) });
  } catch (error: any) {
    console.error('Operation failed: presentation-assignments.ts:201');
    res.status(500).json({ error: 'Failed to fetch assignment count' });
  }
});

// Get count of pending moderator assignments (Supervisor)
router.get('/moderator-assignments/count', authenticate, async (req: AuthRequest, res) => {
  try {
    if (req.user!.role !== 'SUPERVISOR') {
      return res.status(403).json({ error: 'Only supervisors can view their moderator assignment count' });
    }

    const result = await query(
      `SELECT COUNT(*) as count
       FROM presentation_assignments
       WHERE moderator_id = $1 AND status = 'assigned'`,
      [req.user!.id]
    );

    res.json({ count: parseInt(result.rows[0].count) });
  } catch (error: any) {
    console.error('Operation failed: presentation-assignments.ts:222');
    res.status(500).json({ error: 'Failed to fetch moderator assignment count' });
  }
});

// Mark assignment as presented (Resident)
router.post('/:id/mark-presented', authenticate, ownedYear, transactional(async (req: AuthRequest, res) => {
  try {
    if (req.user!.role !== 'RESIDENT') {
      return res.status(403).json({ error: 'Only residents can mark presentations as presented' });
    }

    const { id } = req.params;
    const { presented_date, yearId } = req.body;

    // Get assignment details
    const assignmentResult = await query(
      'SELECT * FROM presentation_assignments WHERE id = $1 AND presenter_id = $2 FOR UPDATE',
      [id, req.user!.id]
    );

    if (assignmentResult.rows.length === 0) {
      return res.status(404).json({ error: 'Assignment not found' });
    }

    const assignment = assignmentResult.rows[0];
    if (assignment.status === 'presented') {
      if (!assignment.presentation_id) return res.status(409).json({error:'This completed assignment needs administrator reconciliation'});
      const existing = await query('SELECT * FROM presentations WHERE id = $1', [assignment.presentation_id]);
      return res.json({success:true, presentation:existing.rows[0]});
    }

    if (assignment.status !== 'assigned') {
      return res.status(409).json({ error: 'This presentation assignment is no longer active' });
    }
    if (isRestrictedTestReviewer(assignment.moderator_id, assignment.presenter_id)) {
      return res.status(403).json({ error: testPresentationAssignmentMessage });
    }

    // Create presentation entry
    const presentationResult = await query(
      `INSERT INTO presentations (
        resident_id, year_id, date, title, venue, presentation_type, description, supervisor_id, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING') RETURNING *`,
      [
        req.user!.id,
        yearId,
        presented_date,
        assignment.title,
        assignment.venue || 'Y12HMC',
        assignment.presentation_type || 'OTHER',
        assignment.description || '',
        assignment.moderator_id
      ]
    );

    const presentation = presentationResult.rows[0];

    await query(`UPDATE presentation_assignments SET status = 'presented', presented_date = $1,
      presentation_id = $2, updated_at = NOW() WHERE id = $3`, [presented_date, presentation.id, id]);

    // Notify the moderator/supervisor that the presentation was marked as presented
    if (assignment.moderator_id) {
      await sendNotification(
        assignment.moderator_id,
        `${await getUserName(req.user!)} has marked presentation "${assignment.title}" as presented and is ready for rating`,
        presentation.id.toString(),
        'presentation'
      );
    }

    res.json({
      success: true,
      message: 'Presentation marked as presented',
      presentation: presentation
    });
  } catch (error: any) {
    console.error('Operation failed: presentation-assignments.ts:292');
    console.error('Operation failed: presentation-assignments.ts:293');
    res.status(500).json({ error: 'Failed to mark as presented', details: error.message });
  }
}));

// Update assignment (Chief Resident & Supervisor)
router.put('/:id', authenticate, transactional(async (req: AuthRequest, res) => {
  try {
    const userRole = req.user!.role;
    let isChiefResident = false;

    if (userRole === 'RESIDENT') {
      const userCheck = await query('SELECT is_chief_resident FROM users WHERE id = $1', [req.user!.id]);
      isChiefResident = userCheck.rows[0]?.is_chief_resident;

      if (!isChiefResident) {
        return res.status(403).json({ error: 'Only Chief Residents can update assignments' });
      }
    } else if (userRole !== 'SUPERVISOR') {
      return res.status(403).json({ error: 'Only Chief Residents and Supervisors can update assignments' });
    }

    const { id } = req.params;
    const { title, type, presenter_id, moderator_id, scheduled_date, description } = req.body;

    if (isRestrictedTestReviewer(moderator_id, presenter_id)) {
      return res.status(403).json({ error: testPresentationAssignmentMessage });
    }

    const result = await query(
      `UPDATE presentation_assignments
       SET title = $1, presentation_type = $2, presenter_id = $3, moderator_id = $4,
           scheduled_date = $5, description = $6, updated_at = NOW()
       WHERE id = $7 AND (created_by = $8 OR assigned_by = $8)
       RETURNING *`,
      [title, String(type).toUpperCase().replace(/ /g, '_'), presenter_id, moderator_id, scheduled_date || null, description, id, req.user!.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Assignment not found' });
    }

    res.json(result.rows[0]);
  } catch (error: any) {
    console.error('Operation failed: presentation-assignments.ts:333');
    res.status(500).json({ error: 'Failed to update assignment' });
  }
}));

// Delete assignment (Chief Resident & Supervisor)
router.delete('/:id', authenticate, transactional(async (req: AuthRequest, res) => {
  try {
    const userRole = req.user!.role;
    let isChiefResident = false;

    if (userRole === 'RESIDENT') {
      const userCheck = await query('SELECT is_chief_resident FROM users WHERE id = $1', [req.user!.id]);
      isChiefResident = userCheck.rows[0]?.is_chief_resident;

      if (!isChiefResident) {
        return res.status(403).json({ error: 'Only Chief Residents can delete assignments' });
      }
    } else if (userRole !== 'SUPERVISOR') {
      return res.status(403).json({ error: 'Only Chief Residents and Supervisors can delete assignments' });
    }

    const { id } = req.params;

    // Get assignment details before deleting (for notification)
    const assignmentCheck = await query(
      'SELECT * FROM presentation_assignments WHERE id = $1 AND (created_by = $2 OR assigned_by = $2)',
      [id, req.user!.id]
    );

    if (assignmentCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Assignment not found' });
    }

    const assignment = assignmentCheck.rows[0];

    const result = await query(
      'DELETE FROM presentation_assignments WHERE id = $1 AND (created_by = $2 OR assigned_by = $2) RETURNING id',
      [id, req.user!.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Assignment not found' });
    }

    // Notify the resident that their assignment was cancelled
    if (assignment.presenter_id) {
      try {
        await sendNotification(
          assignment.presenter_id,
          `Your presentation assignment "${assignment.title}" has been cancelled`,
          null,
          'presentation'
        );
      } catch (e) {
        // Don't fail delete if notification fails
      }
    }

    res.json({ message: 'Assignment deleted successfully' });
  } catch (error: any) {
    console.error('Operation failed: presentation-assignments.ts:394');
    res.status(500).json({ error: 'Failed to delete assignment' });
  }
}));

export default router;
