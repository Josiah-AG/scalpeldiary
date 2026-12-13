import { calculateYearProgress } from '../shared/procedureUtils';
import { surgeryCountSql } from '../utils/surgeryGroups';
import { residentScope, ownedYear, validRating } from '../security/policy';
import { Router } from 'express';
import { query } from '../database/db';
import { authorize, authenticate, AuthRequest } from '../middleware/auth';

const router = Router();

// Get dashboard metrics for resident
router.get('/dashboard', authenticate, residentScope, async (req: AuthRequest, res) => {
  try {
    const { yearId, residentId } = req.query;
    const targetResidentId = residentId || req.user!.id;

    // Total surgeries
    const totalResult = await query(
      'SELECT COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2',
      [targetResidentId, yearId]
    );

    // Verified surgeries (not PENDING)
    const verifiedSurgeriesResult = await query(
      "SELECT COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 AND (status = 'RATED' OR detachment_verified = true)",
      [targetResidentId, yearId]
    );

    // Average rating (exclude NOT_WITNESSED)
    const ratingResult = await query(
      `SELECT AVG(rating) as avg_rating
       FROM surgical_logs
       WHERE resident_id = $1 AND year_id = $2 AND rating IS NOT NULL AND status != 'NOT_WITNESSED'`,
      [targetResidentId, yearId]
    );

    // Role distribution (merge PRIMARY_SUPERVISED into PRIMARY_SURGEON)
    const roleResult = await query(
      `SELECT CASE WHEN surgery_role = 'PRIMARY_SUPERVISED' THEN 'PRIMARY_SURGEON' ELSE surgery_role END as surgery_role, COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 GROUP BY CASE WHEN surgery_role = 'PRIMARY_SUPERVISED' THEN 'PRIMARY_SURGEON' ELSE surgery_role END`,
      [targetResidentId, yearId]
    );

    // Calendar data (surgeries per day)
    const calendarResult = await query(
      'SELECT date, COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 GROUP BY date ORDER BY date',
      [targetResidentId, yearId]
    );

    // Recent surgeries
    const recentResult = await query(
      `SELECT sl.*, u.name as supervisor_name
       FROM surgical_logs sl
       LEFT JOIN users u ON sl.supervisor_id = u.id
       WHERE sl.resident_id = $1 AND sl.year_id = $2
       ORDER BY sl.date DESC LIMIT 10`,
      [targetResidentId, yearId]
    );

    // Recent presentations
    const recentPresentationsResult = await query(
      `SELECT p.*, u.name as supervisor_name
       FROM presentations p
       LEFT JOIN users u ON p.supervisor_id = u.id
       WHERE p.resident_id = $1 AND p.year_id = $2
       ORDER BY p.date DESC LIMIT 5`,
      [targetResidentId, yearId]
    );

    // Total presentations for dashboard
    const totalPresResult = await query(
      'SELECT COUNT(*) as count FROM presentations WHERE resident_id = $1 AND year_id = $2',
      [targetResidentId, yearId]
    );

    // Verified presentations (not PENDING)
    const verifiedPresResult = await query(
      "SELECT COUNT(*) as count FROM presentations WHERE resident_id = $1 AND year_id = $2 AND (status = 'RATED' OR detachment_verified = true)",
      [targetResidentId, yearId]
    );

    res.json({
      totalSurgeries: parseInt(totalResult.rows[0].count),
      verifiedSurgeries: parseInt(verifiedSurgeriesResult.rows[0].count),
      totalPresentations: parseInt(totalPresResult.rows[0].count),
      verifiedPresentations: parseInt(verifiedPresResult.rows[0].count),
      averageRating: parseFloat(ratingResult.rows[0].avg_rating) || 0,
      roleDistribution: roleResult.rows.reduce((acc, row) => {
        acc[row.surgery_role] = parseInt(row.count);
        return acc;
      }, {}),
      surgeryCalendar: calendarResult.rows.reduce((acc, row) => {
        acc[row.date] = parseInt(row.count);
        return acc;
      }, {}),
      recentSurgeries: recentResult.rows,
      recentPresentations: recentPresentationsResult.rows
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch dashboard metrics' });
  }
});

// Get analytics for resident
router.get('/resident', authenticate, residentScope, async (req: AuthRequest, res) => {
  try {
    const { yearId, residentId } = req.query;
    const targetResidentId = residentId || req.user!.id;
    const now = new Date();
    const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // Total surgeries for year
    const totalResult = await query(
      'SELECT COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2',
      [targetResidentId, yearId]
    );

    // Verified surgeries (not PENDING)
    const verifiedSurgeriesResult = await query(
      "SELECT COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 AND (status = 'RATED' OR detachment_verified = true)",
      [targetResidentId, yearId]
    );

    // Month surgeries
    const monthResult = await query(
      'SELECT COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 AND date >= $3',
      [targetResidentId, yearId, firstDayOfMonth]
    );

    // Role distribution (merge PRIMARY_SUPERVISED into PRIMARY_SURGEON)
    const roleResult = await query(
      `SELECT CASE WHEN surgery_role = 'PRIMARY_SUPERVISED' THEN 'PRIMARY_SURGEON' ELSE surgery_role END as surgery_role, COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 GROUP BY CASE WHEN surgery_role = 'PRIMARY_SUPERVISED' THEN 'PRIMARY_SURGEON' ELSE surgery_role END`,
      [targetResidentId, yearId]
    );

    // Procedure type distribution
    const procedureTypeResult = await query(
      'SELECT procedure_type, COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 GROUP BY procedure_type',
      [targetResidentId, yearId]
    );

    // Category distribution (procedure_category)
    const categoryResult = await query(
      'SELECT procedure_category, COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 GROUP BY procedure_category ORDER BY count DESC',
      [targetResidentId, yearId]
    );

    // Top 5 procedures
    const topProceduresResult = await query(
      'SELECT procedure, COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 GROUP BY procedure ORDER BY count DESC LIMIT 5',
      [targetResidentId, yearId]
    );

    // Average rating (exclude NOT_WITNESSED)
    const ratingResult = await query(
      `SELECT AVG(rating) as avg_rating
       FROM surgical_logs
       WHERE resident_id = $1 AND year_id = $2 AND rating IS NOT NULL AND status != 'NOT_WITNESSED'`,
      [targetResidentId, yearId]
    );

    // Senior supervisor rating (supervisors with SUPERVISOR role, exclude NOT_WITNESSED)
    const seniorRatingResult = await query(
      `SELECT AVG(sl.rating) as avg_rating
       FROM surgical_logs sl
       JOIN users u ON sl.supervisor_id = u.id
       WHERE sl.resident_id = $1 AND sl.year_id = $2 AND sl.rating IS NOT NULL
       AND u.role = 'SUPERVISOR' AND sl.status != 'NOT_WITNESSED'`,
      [targetResidentId, yearId]
    );

    // Comments - only where actual comment text exists (not just rating)
    const commentsResult = await query(
      `SELECT sl.id, sl.comment, sl.rating, sl.rated_at as date, sl.procedure, sl.date as procedure_date,
              u.name as supervisor_name,
              sl.postop_followup_comment, sl.postop_followup_at,
              sl.anonymous_comment
       FROM surgical_logs sl
       JOIN users u ON sl.supervisor_id = u.id
       WHERE sl.resident_id = $1 AND sl.year_id = $2
       AND (
         (sl.comment IS NOT NULL AND sl.comment != '')
         OR (sl.postop_followup_comment IS NOT NULL AND sl.postop_followup_comment != '')
         OR (sl.anonymous_comment IS NOT NULL AND sl.anonymous_comment != '')
       )
       ORDER BY sl.rated_at DESC`,
      [targetResidentId, yearId]
    );

    // Presentation comments - only where actual comment text exists
    const presentationCommentsResult = await query(
      `SELECT p.id, p.comment, p.rating, p.rated_at as date, p.title, p.date as presentation_date,
              u.name as supervisor_name
       FROM presentations p
       JOIN users u ON p.supervisor_id = u.id
       WHERE p.resident_id = $1 AND p.year_id = $2
       AND p.comment IS NOT NULL AND p.comment != ''
       ORDER BY p.rated_at DESC`,
      [targetResidentId, yearId]
    );

    // Total presentations
    const totalPresentationsResult = await query(
      'SELECT COUNT(*) as count FROM presentations WHERE resident_id = $1 AND year_id = $2',
      [targetResidentId, yearId]
    );

    // Verified presentations (not PENDING)
    const verifiedPresentationsResult = await query(
      "SELECT COUNT(*) as count FROM presentations WHERE resident_id = $1 AND year_id = $2 AND (status = 'RATED' OR detachment_verified = true)",
      [targetResidentId, yearId]
    );

    // Average presentation rating (exclude NOT_WITNESSED)
    const presentationRatingResult = await query(
      `SELECT AVG(rating) as avg_rating
       FROM presentations
       WHERE resident_id = $1 AND year_id = $2 AND rating IS NOT NULL AND status != 'NOT_WITNESSED'`,
      [targetResidentId, yearId]
    );

    // Institution distribution for procedures
    const institutionProceduresResult = await query(
      'SELECT place_of_practice, COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 GROUP BY place_of_practice',
      [targetResidentId, yearId]
    );

    // Institution distribution for presentations
    const institutionPresentationsResult = await query(
      'SELECT venue, COUNT(*) as count FROM presentations WHERE resident_id = $1 AND year_id = $2 GROUP BY venue',
      [targetResidentId, yearId]
    );

    // Supervisor distribution - who the resident works with most
    const supervisorDistributionResult = await query(
      `SELECT u.name as supervisor_name, COUNT(*) as count,
              ROUND(AVG(CASE WHEN sl.rating IS NOT NULL THEN sl.rating END)) as avg_rating
       FROM surgical_logs sl
       JOIN users u ON sl.supervisor_id = u.id
       WHERE sl.resident_id = $1 AND sl.year_id = $2
       GROUP BY u.name
       ORDER BY count DESC`,
      [targetResidentId, yearId]
    );

    // General comments for this resident
    const generalCommentsResult = await query(
      `SELECT gc.id, gc.comment, gc.is_anonymous, gc.created_at, u.name as supervisor_name
       FROM general_comments gc
       JOIN users u ON gc.supervisor_id = u.id
       WHERE gc.resident_id = $1
       ORDER BY gc.created_at DESC`,
      [targetResidentId]
    );

    // Detachment ratings (per detachment type)
    const detachmentRatingsResult = await query(
      `SELECT detachment_type,
              MAX(detachment_rating) as rating,
              MAX(detachment_comment) as comment,
              BOOL_OR(detachment_verified) as verified,
              COUNT(*) as procedure_count
       FROM surgical_logs
       WHERE resident_id = $1 AND year_id = $2 AND is_detachment = true
       GROUP BY detachment_type`,
      [targetResidentId, yearId]
    );

    res.json({
      totalSurgeries: parseInt(totalResult.rows[0].count),
      verifiedSurgeries: parseInt(verifiedSurgeriesResult.rows[0].count),
      monthSurgeries: parseInt(monthResult.rows[0].count),
      roleDistribution: roleResult.rows.reduce((acc, row) => {
        acc[row.surgery_role] = parseInt(row.count);
        return acc;
      }, {}),
      procedureTypeDistribution: procedureTypeResult.rows.reduce((acc, row) => {
        acc[row.procedure_type] = parseInt(row.count);
        return acc;
      }, {}),
      categoryDistribution: categoryResult.rows,
      topProcedures: topProceduresResult.rows,
      averageRating: parseFloat(ratingResult.rows[0].avg_rating) || 0,
      seniorSupervisorRating: parseFloat(seniorRatingResult.rows[0].avg_rating) || 0,
      totalPresentations: parseInt(totalPresentationsResult.rows[0].count),
      verifiedPresentations: parseInt(verifiedPresentationsResult.rows[0].count),
      avgPresentationRating: parseFloat(presentationRatingResult.rows[0].avg_rating) || 0,
      institutionProcedures: institutionProceduresResult.rows,
      institutionPresentations: institutionPresentationsResult.rows,
      supervisorDistribution: supervisorDistributionResult.rows,
      comments: commentsResult.rows,
      presentationComments: presentationCommentsResult.rows,
      generalComments: generalCommentsResult.rows,
      detachmentRatings: detachmentRatingsResult.rows
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// Get supervisor analytics
router.get('/supervisor', authenticate, async (req: AuthRequest, res) => {
  try {
    // Total resident log entries supervised (each resident's log counts)
    const totalSurgeriesResult = await query(
      'SELECT COUNT(*) as count FROM surgical_logs WHERE supervisor_id = $1',
      [req.user!.id]
    );

    // Unique procedures: distinct (mrn, date) combinations
    const uniqueProceduresResult = await query(
      `SELECT ${surgeryCountSql()} as count FROM surgical_logs WHERE supervisor_id = $1`,
      [req.user!.id]
    );

    // Pending procedures (not yet rated)
    const pendingProceduresResult = await query(
      "SELECT COUNT(*) as count FROM surgical_logs WHERE supervisor_id = $1 AND status = 'PENDING'",
      [req.user!.id]
    );

    // Rated procedures (responded to)
    const ratedProceduresResult = await query(
      "SELECT COUNT(*) as count FROM surgical_logs WHERE supervisor_id = $1 AND (status = 'RATED' OR detachment_verified = true)",
      [req.user!.id]
    );

    // Total presentations supervised
    const totalPresentationsResult = await query(
      'SELECT COUNT(*) as count FROM presentations WHERE supervisor_id = $1',
      [req.user!.id]
    );

    // Pending presentations
    const pendingPresentationsResult = await query(
      "SELECT COUNT(*) as count FROM presentations WHERE supervisor_id = $1 AND status = 'PENDING'",
      [req.user!.id]
    );

    // Rated presentations
    const ratedPresentationsResult = await query(
      "SELECT COUNT(*) as count FROM presentations WHERE supervisor_id = $1 AND (status = 'RATED' OR detachment_verified = true)",
      [req.user!.id]
    );

    res.json({
      totalResidentLogs: parseInt(totalSurgeriesResult.rows[0].count),
      totalSurgeries: parseInt(uniqueProceduresResult.rows[0].count),
      uniqueProcedures: parseInt(uniqueProceduresResult.rows[0].count),
      pendingProcedures: parseInt(pendingProceduresResult.rows[0].count),
      ratedProcedures: parseInt(ratedProceduresResult.rows[0].count),
      totalPresentations: parseInt(totalPresentationsResult.rows[0].count),
      pendingPresentations: parseInt(pendingPresentationsResult.rows[0].count),
      ratedPresentations: parseInt(ratedPresentationsResult.rows[0].count)
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch supervisor analytics' });
  }
});

// Get residents by year for supervisor
router.get('/supervisor/residents', authenticate, authorize('SUPERVISOR', 'MASTER', 'MANAGEMENT'), async (req: AuthRequest, res) => {
  try {
    const { year } = req.query;
    const allYears = year === 'all';

    // Aggregate each card in one query and reuse the verified logs for progress.
    const residentsResult = await query(
      `SELECT u.id, u.name, CASE WHEN NOT $2 THEN u.profile_picture END AS profile_picture, u.is_chief_resident, ry.year,
              procedures.*, presentations.*, reviews.*
       FROM users u
       JOIN resident_years ry ON ry.resident_id = u.id AND (ry.year = $1 OR ($2 AND ry.year BETWEEN 1 AND 4))
       CROSS JOIN LATERAL (
         SELECT COUNT(*) FILTER (WHERE sl.status = 'RATED' OR sl.detachment_verified) AS total_procedures,
                COUNT(*) FILTER (WHERE sl.status = 'PENDING' AND sl.detachment_verified IS NOT TRUE) AS pending_procedures,
                AVG(sl.rating) AS avg_procedure_rating,
                COALESCE(jsonb_agg(jsonb_build_object('procedure', sl.procedure, 'surgery_role', sl.surgery_role))
                  FILTER (WHERE sl.status = 'RATED' OR sl.detachment_verified), '[]'::jsonb) AS verified_logs
         FROM surgical_logs sl WHERE sl.resident_id = u.id AND sl.year_id = ry.id
       ) procedures
       CROSS JOIN LATERAL (
         SELECT COUNT(*) FILTER (WHERE p.status = 'RATED' OR p.detachment_verified) AS total_presentations,
                AVG(p.rating) AS avg_presentation_rating
         FROM presentations p WHERE p.resident_id = u.id AND p.year_id = ry.id
       ) presentations
       CROSS JOIN LATERAL (
         SELECT ${surgeryCountSql('sl')} FILTER (WHERE sl.status != 'PENDING') AS rated_logs,
                COUNT(*) FILTER (WHERE sl.status = 'PENDING') AS pending_reviews
         FROM surgical_logs sl WHERE sl.supervisor_id = u.id
       ) reviews
       WHERE u.role = 'RESIDENT'
         AND NOT EXISTS (SELECT 1 FROM resident_years newer WHERE newer.resident_id = u.id AND newer.year > ry.year)
       ORDER BY u.name`,
      [allYears ? null : year, allYears]
    );

    const residents = residentsResult.rows.map(row => {
      const { year, overallProgress, totalRequired, totalAchieved } = calculateYearProgress(row.year, row.verified_logs);
      return {
        id: row.id,
        name: row.name,
        profilePicture: row.profile_picture,
        is_chief_resident: row.is_chief_resident || false,
        totalProcedures: Number(row.total_procedures),
        pendingProcedures: Number(row.pending_procedures),
        totalPresentations: Number(row.total_presentations),
        avgProcedureRating: Number(row.avg_procedure_rating),
        avgPresentationRating: Number(row.avg_presentation_rating),
        ratedLogs: Number(row.rated_logs),
        pendingReviews: Number(row.pending_reviews),
        yearProgress: { year, overallProgress, totalRequired, totalAchieved }
      };
    });

    res.json(residents);
  } catch (error) {
    console.error('Failed to load resident year cards');
    res.status(500).json({ error: 'Failed to fetch residents' });
  }
});

// Profile photos can be large and are loaded separately from the cohort summaries.
router.get('/supervisor/residents/photos', authenticate, authorize('SUPERVISOR', 'MASTER', 'MANAGEMENT'), async (req: AuthRequest, res) => {
  const year = req.query.year;
  if (typeof year !== 'string' || !/^[1-4]$/.test(year)) {
    return res.status(400).json({ error: 'Select a resident year from 1 to 4' });
  }

  try {
    const { rows } = await query(
      `SELECT u.id, u.profile_picture AS "profilePicture"
       FROM users u
       JOIN resident_years ry ON ry.resident_id = u.id AND ry.year = $1
       WHERE u.role = 'RESIDENT' AND u.profile_picture IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM resident_years newer WHERE newer.resident_id = u.id AND newer.year > ry.year)`,
      [year]
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch resident photos' });
  }
});

// Get specific resident analytics for supervisor
router.get('/supervisor/resident/:residentId', authenticate, authorize('SUPERVISOR', 'MASTER', 'MANAGEMENT'), residentScope, async (req: AuthRequest, res) => {
  try {
    const { residentId } = req.params;
    const { year } = req.query;

    // Get year_id
    const yearResult = await query(
      'SELECT id FROM resident_years WHERE resident_id = $1 AND year = $2',
      [residentId, year]
    );

    if (yearResult.rows.length === 0) {
      return res.json({
        totalProcedures: 0,
        totalPresentations: 0,
        avgProcedureRating: 0,
        avgPresentationRating: 0
      });
    }

    const yearId = yearResult.rows[0].id;

    // Total procedures
    const proceduresResult = await query(
      'SELECT COUNT(*) as count FROM surgical_logs WHERE resident_id = $1 AND year_id = $2',
      [residentId, yearId]
    );

    // Avg procedure rating
    const procedureRatingResult = await query(
      'SELECT AVG(rating) as avg FROM surgical_logs WHERE resident_id = $1 AND year_id = $2 AND rating IS NOT NULL',
      [residentId, yearId]
    );

    // Total presentations
    const presentationsResult = await query(
      'SELECT COUNT(*) as count FROM presentations WHERE resident_id = $1 AND year_id = $2',
      [residentId, yearId]
    );

    // Avg presentation rating
    const presentationRatingResult = await query(
      'SELECT AVG(rating) as avg FROM presentations WHERE resident_id = $1 AND year_id = $2 AND rating IS NOT NULL',
      [residentId, yearId]
    );

    // Rated logs (procedures this resident has rated as a supervisor)
    const ratedLogsResult = await query(
      `SELECT ${surgeryCountSql()} as count FROM surgical_logs WHERE supervisor_id = $1 AND status != 'PENDING'`,
      [residentId]
    );

    res.json({
      totalProcedures: parseInt(proceduresResult.rows[0].count),
      totalPresentations: parseInt(presentationsResult.rows[0].count),
      avgProcedureRating: parseFloat(procedureRatingResult.rows[0].avg) || 0,
      avgPresentationRating: parseFloat(presentationRatingResult.rows[0].avg) || 0,
      ratedLogs: parseInt(ratedLogsResult.rows[0].count)
    });
  } catch (error) {
    console.error('Operation failed: analytics.ts:468');
    res.status(500).json({ error: 'Failed to fetch resident analytics' });
  }
});

export default router;
