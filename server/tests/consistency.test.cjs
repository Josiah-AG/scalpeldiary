const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');
const dbUrl=process.env.TEST_DATABASE_URL;
if(!dbUrl || !['127.0.0.1','localhost'].includes(new URL(dbUrl).hostname) || !/scalpeldiary_(test|restore)/.test(new URL(dbUrl).pathname)) throw new Error('TEST_DATABASE_URL must identify an isolated local scalpeldiary_test or scalpeldiary_restore database');
process.env.DATABASE_URL=dbUrl;process.env.JWT_SECRET='synthetic-integration-test-secret';process.env.NODE_ENV='test';delete process.env.VAPID_PRIVATE_KEY;delete process.env.VAPID_PUBLIC_KEY;
const db=require('../dist/database/db').default;const app=require('../dist/app').default;const jwt=require('jsonwebtoken');const bcrypt=require('bcryptjs');
let server,base;const ids={resident:randomUUID(),other:randomUUID(),supervisor:randomUUID(),master:randomUUID()};const years={resident:randomUUID(),other:randomUUID()};const tokens={};let rated, pending, log,assignment,category;
async function request(method,url,body,who='resident') {const response=await fetch(base+'/api'+url,{method,headers:{Authorization:'Bearer '+tokens[who],'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});let data;try{data=await response.json()}catch{data={}}return {status:response.status,data};}
before(async()=>{await db.query("INSERT INTO academic_years(year_name,start_month,start_year,is_active) SELECT 'Synthetic test year',7,2099,true WHERE NOT EXISTS(SELECT 1 FROM academic_years WHERE is_active)");const password=await bcrypt.hash('FixturePassword123',4);for(const [role,id]of Object.entries(ids)){await db.query('INSERT INTO users(id,email,name,password,role,is_chief_resident) VALUES($1,$2,$3,$4,$5,$6)',[id,id+'@example.invalid','Synthetic '+role,password,role==='other'?'RESIDENT':role.toUpperCase(),role==='resident']);tokens[role]=jwt.sign({id,role:role.toUpperCase(),version:0},process.env.JWT_SECRET);}
for(const role of ['resident','other'])await db.query('INSERT INTO resident_years(id,resident_id,year) VALUES($1,$2,1)',[years[role],ids[role]]);
log=(await db.query("INSERT INTO surgical_logs(resident_id,year_id,date,mrn,age,sex,diagnosis,procedure,procedure_type,procedure_category,place_of_practice,surgery_role,supervisor_id,status,rating,anonymous_comment) VALUES($1,$2,'2026-10-07','SYNTHETIC',30,'MALE','Synthetic','Synthetic','ELECTIVE','Minor Surgery','Y12HMC','PRIMARY_SURGEON',$3,'RATED',80,'PRIVATE SYNTHETIC') RETURNING id",[ids.resident,years.resident,ids.supervisor])).rows[0].id;
for(const status of ['RATED','PENDING']){const id=(await db.query("INSERT INTO presentations(resident_id,year_id,date,title,venue,presentation_type,supervisor_id,status) VALUES($1,$2,'2026-10-07','Synthetic','Y12HMC','SEMINAR',$3,$4) RETURNING id",[ids.resident,years.resident,ids.supervisor,status])).rows[0].id;if(status==='RATED')rated=id;else pending=id;}
assignment=(await db.query("INSERT INTO presentation_assignments(title,presentation_type,presenter_id,moderator_id,created_by,status) VALUES('Synthetic','SEMINAR',$1,$2,$2,'assigned') RETURNING id",[ids.resident,ids.supervisor])).rows[0].id;
category=(await db.query("INSERT INTO duty_categories(name,color) VALUES($1,'#123456') RETURNING id",['Synthetic '+randomUUID()])).rows[0].id;
server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;});
after(async()=>{if(server)await new Promise(r=>server.close(r));await db.end();});
test('resident cannot read another resident’s records or author supervisory comments',async()=>{for(const url of ['/logs/resident/'+ids.other,'/presentations/resident/'+ids.other,'/general-comments/resident/'+ids.other,'/analytics/dashboard?residentId='+ids.other,'/analytics/resident?residentId='+ids.other,'/users/resident-years/'+ids.other])assert.equal((await request('GET',url)).status,403,url);assert.equal((await request('POST','/general-comments',{residentId:ids.other,comment:'Synthetic'})).status,403);});
test('own records expose labels and omit anonymous feedback; assigned supervisor retains exact score',async()=>{const own=await request('GET','/logs/my-logs?yearId='+years.resident);assert.equal(own.status,200);const record=own.data.find(x=>x.id===log);assert.equal(record.rating,'Good');assert.ok(!('anonymous_comment'in record));const sup=await request('GET','/logs/rated',undefined,'supervisor');assert.equal(sup.data.find(x=>x.id===log).rating,80);});
test('rated presentation cannot be edited or deleted; pending one can be updated',async()=>{assert.equal((await request('PUT','/presentations/'+rated,{title:'Changed'})).status,400);assert.equal((await request('DELETE','/presentations/'+rated)).status,400);assert.equal((await request('PUT','/presentations/'+pending,{title:'Updated synthetic',date:'2026-10-07',venue:'Y12HMC',presentationType:'SEMINAR',supervisorId:ids.supervisor})).status,200);});
test('promotion preserves historical records and cannot move backwards',async()=>{assert.equal((await request('PUT','/users/'+ids.resident+'/year',{newYear:2},'master')).status,200);assert.equal((await db.query('SELECT count(*) FROM surgical_logs WHERE id=$1',[log])).rows[0].count,'1');assert.equal((await db.query('SELECT count(*) FROM resident_years WHERE resident_id=$1',[ids.resident])).rows[0].count,'2');assert.equal((await request('PUT','/users/'+ids.resident+'/year',{newYear:1},'master')).status,400);});
test('assignment completion is idempotent even under concurrent requests',async()=>{const attempts=await Promise.all([1,2].map(()=>request('POST','/presentation-assignments/'+assignment+'/mark-presented',{yearId:years.resident,presented_date:'2026-10-07'})));assert.deepEqual(attempts.map(x=>x.status),[200,200]);assert.equal(attempts[0].data.presentation.id,attempts[1].data.presentation.id);const row=(await db.query('SELECT presentation_id,presented_date FROM presentation_assignments WHERE id=$1',[assignment])).rows[0];assert.ok(row.presentation_id);assert.ok(row.presented_date);});
test('creation rejects another resident’s year',async()=>{assert.equal((await request('POST','/presentations',{yearId:years.other,date:'2026-10-07',title:'Synthetic'})).status,400);});
function logBody(){return {yearId:years.resident,date:'2026-10-07',mrn:'SYNTHETIC',age:30,sex:'MALE',diagnosis:'Synthetic',procedure:'Synthetic',procedureType:'ELECTIVE',procedureCategory:'Minor Surgery',placeOfPractice:'Y12HMC',surgeryRole:'PRIMARY_SURGEON',supervisorId:ids.supervisor};}
test('batch creation rolls back partial writes and retries are idempotent',async()=>{const before=(await db.query('SELECT count(*) FROM surgical_logs WHERE resident_id=$1',[ids.resident])).rows[0].count;const bad={...logBody(),supervisorId:ids.resident};assert.equal((await request('POST','/logs/batch',{requestKey:randomUUID(),records:[logBody(),bad]})).status,400);assert.equal((await db.query('SELECT count(*) FROM surgical_logs WHERE resident_id=$1',[ids.resident])).rows[0].count,before);const body={requestKey:randomUUID(),records:[logBody(),logBody()]};const first=await request('POST','/logs/batch',body);const retry=await request('POST','/logs/batch',body);assert.equal(first.status,201);assert.equal(retry.status,201);assert.deepEqual(first.data.map(x=>x.id),retry.data.map(x=>x.id));});
test('ratings accept zero, reject values outside range and reject SQL-shaped month',async()=>{assert.equal((await request('POST','/presentations/'+pending+'/rate',{rating:0},'supervisor')).status,200);assert.equal((await request('POST','/logs/'+log+'/rate',{rating:101},'supervisor')).status,400);assert.equal((await request('POST','/logs/detachment-verify',{residentId:ids.resident,detachmentType:'ALERT',month:"2026-01'",rating:80},'master')).status,400);});
test('day replacement is atomic when an assignment is invalid',async()=>{const good={assignments:[{resident_id:ids.resident,category_id:category}]};assert.equal((await request('PUT','/duties/day/2099-01-01',good)).status,200);assert.equal((await request('PUT','/duties/day/2099-01-01',{assignments:[{resident_id:ids.other,category_id:category},{resident_id:ids.master,category_id:category}]})).status,400);const rows=(await db.query("SELECT resident_id FROM monthly_duties WHERE duty_date='2099-01-01'")).rows;assert.deepEqual(rows.map(x=>x.resident_id),[ids.resident]);});
test('valid image within advertised limit succeeds; wrong format fails',async()=>{assert.equal((await request('POST','/users/profile-picture',{profilePicture:'data:image/png;base64,'+'A'.repeat(150000)})).status,200);assert.equal((await request('POST','/users/profile-picture',{profilePicture:'data:image/svg+xml;base64,PHN2Zz4='})).status,400);});
test('category colors persist',async()=>{assert.equal((await request('PUT','/duties/categories/'+category,{color:'#abcdef'})).status,200);assert.equal((await db.query('SELECT color FROM duty_categories WHERE id=$1',[category])).rows[0].color,'#abcdef');});
test('role dashboards, schedules and analytics execute against the migrated schema',async()=>{
 const routes={resident:['/analytics/dashboard?yearId='+years.resident,'/analytics/resident?yearId='+years.resident,'/progress/year/'+years.resident,'/rotations/my-rotations','/rotations/','/duties/today','/duties/monthly/2026/10','/activities/today','/activities/monthly/2026/10','/presentation-assignments','/presentations/stats?yearId='+years.resident],supervisor:['/analytics/supervisor','/analytics/supervisor/residents','/analytics/supervisor/resident/'+ids.resident,'/logs/to-rate','/presentations/to-rate'],master:['/users','/rotations/academic-years','/logs/detachment-summary']};
 for(const [who,urls] of Object.entries(routes))for(const url of urls)assert.equal((await request('GET',url,undefined,who)).status,200,who+' '+url);
});
test('disabled push delivery retains a retryable outbox row',async()=>{
 const id=(await db.query("INSERT INTO notification_outbox(user_id,title,body) VALUES($1,'Synthetic','Synthetic') RETURNING id",[ids.resident])).rows[0].id;
 // Isolate the candidate from fixture notifications queued by preceding tests.
 await db.query("UPDATE notification_outbox SET next_attempt_at=now()+interval '1 day' WHERE id<>$1",[id]);
 await require('../dist/services/outbox').deliverOutbox();
 const row=(await db.query('SELECT sent_at,attempts FROM notification_outbox WHERE id=$1',[id])).rows[0];
 assert.equal(row.sent_at,null);assert.equal(row.attempts,1);
});
test('concurrent logins do not exhaust the transaction pool',{timeout:10000},async()=>{const replies=await Promise.all(Array.from({length:16},()=>request('POST','/auth/login',{email:ids.resident+'@example.invalid',password:'FixturePassword123'})));assert.ok(replies.every(x=>x.status===200));});
test('suspension blocks existing token and login; master cannot be suspended',async()=>{assert.equal((await request('PUT','/users/'+ids.other+'/suspend',{},'master')).status,200);assert.equal((await request('GET','/users/me',undefined,'other')).status,401);const login=await request('POST','/auth/login',{email:ids.other+'@example.invalid',password:'FixturePassword123'});assert.equal(login.status,401);assert.notEqual((await request('PUT','/users/'+ids.master+'/suspend',{},'master')).status,200);});
test('password reset revokes an already-issued token',async()=>{assert.equal((await request('POST','/users/reset-password/'+ids.other,{newPassword:'NewFixturePassword123'},'master')).status,200);await request('PUT','/users/'+ids.other+'/activate',{},'master');assert.equal((await request('GET','/users/me',undefined,'other')).status,401);});
test('supervisor and senior-resident surgery counts group MRN/date without losing individual ratings',async()=>{
 for(const who of ['supervisor','resident']) {
  const before=(await request('GET','/analytics/supervisor',undefined,who)).data;
  const prior=(await request('GET','/analytics/supervisor/resident/'+ids[who]+'?year=1',undefined,'master')).data.ratedLogs;
  const mrn='GROUP-'+randomUUID();
  const inserted=[];
  try {
   for(const [recordMrn,date,status,rating] of [[mrn,'2026-10-07','RATED',80],[mrn+' ','2026-10-07','RATED',0],[mrn,'2026-10-07','PENDING',null],[mrn,'2026-10-08','RATED',90],[mrn+'B','2026-10-07','RATED',70]]) {
    const row=await db.query("INSERT INTO surgical_logs(resident_id,year_id,date,mrn,age,sex,diagnosis,procedure,procedure_type,procedure_category,place_of_practice,surgery_role,supervisor_id,status,rating) VALUES($1,$2,$3,$4,30,'MALE','Synthetic','Different procedure','ELECTIVE','Minor Surgery','Y12HMC','ASSISTANT',$5,$6,$7) RETURNING id",[ids.other,years.other,date,recordMrn,ids[who],status,rating]);
    inserted.push(row.rows[0].id);
   }
   const result=(await request('GET','/analytics/supervisor',undefined,who)).data;
   assert.equal(result.uniqueProcedures-before.uniqueProcedures,3);
   assert.equal(result.totalSurgeries-before.totalSurgeries,3);
   assert.equal(result.totalResidentLogs-before.totalResidentLogs,5);
   assert.equal(result.pendingProcedures-before.pendingProcedures,1);
   const reviewed=(await request('GET','/analytics/supervisor/resident/'+ids[who]+'?year=1',undefined,'master')).data;
   if(who==='resident') assert.equal(reviewed.ratedLogs-prior,3);
   const rows=(await request('GET','/logs/rated',undefined,who)).data.filter(x=>inserted.includes(x.id));
   assert.equal(rows.length,4);
   assert.ok(rows.some(x=>x.rating===0));
  } finally {await db.query('DELETE FROM surgical_logs WHERE id=ANY($1::uuid[])',[inserted]);}
 }
});
test('patient names round-trip through creation and editing without affecting legacy updates',async()=>{
 const current=(await db.query('SELECT id FROM resident_years WHERE resident_id=$1 ORDER BY year DESC LIMIT 1',[ids.resident])).rows[0].id;
 const body={...logBody(),yearId:current,patientName:'  Synthetic Patient  '};
 const created=await request('POST','/logs',body);assert.equal(created.status,201);assert.equal(created.data.patient_name,'Synthetic Patient');
 assert.equal((await request('PUT','/logs/'+created.data.id,{...body,patientName:'Synthetic Updated'})).data.patient_name,'Synthetic Updated');
 const legacy={...body};delete legacy.patientName;
 assert.equal((await request('PUT','/logs/'+created.data.id,legacy)).data.patient_name,'Synthetic Updated');
 assert.equal((await request('POST','/logs',{...body,patientName:'x'.repeat(201)})).status,400);
 assert.equal((await request('POST','/logs',{...body,patientName:{name:'invalid'}})).status,400);
 await db.query('DELETE FROM surgical_logs WHERE id=$1',[created.data.id]);
});
test('deactivating supervisor preserves supervised records',async()=>{assert.equal((await request('DELETE','/users/'+ids.supervisor,undefined,'master')).status,200);assert.equal((await db.query('SELECT count(*) FROM surgical_logs WHERE id=$1',[log])).rows[0].count,'1');assert.equal((await request('GET','/users/me',undefined,'supervisor')).status,401);});
test('database enforces one active academic year and score bounds',async()=>{await assert.rejects(db.query("INSERT INTO academic_years(year_name,start_month,start_year,is_active) VALUES('Synthetic',7,2099,true)"),{code:'23505'});await assert.rejects(db.query('UPDATE surgical_logs SET rating=101 WHERE id=$1',[log]),{code:'23514'});});
test('readiness responds and HTTP migration surface is absent',async()=>{assert.equal((await fetch(base+'/ready')).status,200);assert.equal((await request('GET','/migrations')).status,404);});

test('resident year cards include pending counts and matching verified progress', async () => {
  const inserted = [];
  try {
    for (const [status, detachmentVerified] of [['RATED', false], ['PENDING', false], ['PENDING', true], ['NOT_WITNESSED', false]]) {
      const result = await db.query(
        `INSERT INTO surgical_logs
           (resident_id, year_id, date, mrn, age, sex, diagnosis, procedure, procedure_type,
            procedure_category, place_of_practice, surgery_role, status, detachment_verified)
         VALUES ($1, $2, '2026-10-07', 'CARD-SYNTHETIC', 30, 'MALE', 'Synthetic', 'Synthetic',
                 'ELECTIVE', 'Minor Surgery', 'Y12HMC', 'PRIMARY_SURGEON', $3, $4) RETURNING id`,
        [ids.other, years.other, status, detachmentVerified]
      );
      inserted.push(result.rows[0].id);
    }

    const response = await request('GET', '/analytics/supervisor/residents?year=1', undefined, 'master');
    assert.equal(response.status, 200);
    const card = response.data.find(row => row.id === ids.other);
    assert.equal(card.totalProcedures, 2);
    assert.equal(card.pendingProcedures, 1);
    const progress = (await request('GET', `/progress/year/${years.other}?residentId=${ids.other}`, undefined, 'master')).data;
    const { year, overallProgress, totalRequired, totalAchieved } = progress;
    assert.deepEqual(card.yearProgress, { year, overallProgress, totalRequired, totalAchieved });
  } finally {
    await db.query('DELETE FROM surgical_logs WHERE id = ANY($1::uuid[])', [inserted]);
  }
});

test('all cohorts preload without photo payloads and retain photo access by year', async () => {
  const photo = 'data:image/png;base64,c3ludGhldGlj';
  const previous = (await db.query('SELECT profile_picture FROM users WHERE id = $1', [ids.other])).rows[0];
  await db.query('UPDATE users SET profile_picture = $2 WHERE id = $1', [ids.other, photo]);
  try {
    const preload = await request('GET', '/analytics/supervisor/residents?year=all', undefined, 'master');
    assert.equal(preload.status, 200);
    assert.ok(preload.data.some(card => card.id === ids.resident && card.yearProgress.year === 2));
    assert.ok(preload.data.some(card => card.id === ids.other && card.yearProgress.year === 1));
    assert.ok(preload.data.every(card => card.profilePicture === null));
    const photos = await request('GET', '/analytics/supervisor/residents/photos?year=1', undefined, 'master');
    assert.equal(photos.status, 200);
    assert.equal(photos.data.find(row => row.id === ids.other).profilePicture, photo);
    assert.equal((await request('GET', '/analytics/supervisor/residents/photos?year=1')).status, 403);
  } finally {
    await db.query('UPDATE users SET profile_picture = $2 WHERE id = $1', [ids.other, previous.profile_picture]);
  }
});

test('only the assigned senior can edit a review within 24 hours of the original rating', async () => {
  const seniorYear = randomUUID();
  await db.query(
    'INSERT INTO resident_years(id, resident_id, year) VALUES ($1, $2, 2) ON CONFLICT (resident_id, year) DO NOTHING',
    [seniorYear, ids.resident]
  );
  const result = await db.query(
    `INSERT INTO surgical_logs
       (resident_id, year_id, date, mrn, age, sex, diagnosis, procedure, procedure_type,
        procedure_category, place_of_practice, surgery_role, supervisor_id, status)
     VALUES ($1, $2, '2026-10-07', 'REVIEW-SYNTHETIC', 30, 'MALE', 'Synthetic', 'Synthetic',
             'ELECTIVE', 'Minor Surgery', 'Y12HMC', 'PRIMARY_SURGEON', $3, 'PENDING') RETURNING id`,
    [ids.other, years.other, ids.resident]
  );
  const logId = result.rows[0].id;
  const endpoint = `/logs/${logId}/rate`;
  const edit = { rating: 0, comment: 'Updated feedback', editRating: true };
  async function seniorCard() {
    const response = await request('GET', '/analytics/supervisor/residents?year=all', undefined, 'master');
    assert.equal(response.status, 200);
    return response.data.find(row => row.id === ids.resident);
  }
  try {
    const before = await seniorCard();
    assert.ok(before.pendingReviews > 0);
    assert.equal(before.pendingReviews, (await request('GET', '/logs/to-rate/count')).data.count);
    assert.equal((await request('POST', endpoint, edit)).status, 409);
    const rated = await request('POST', endpoint, { rating: 80, comment: 'Initial feedback' });
    assert.equal(rated.status, 200);
    const after = await seniorCard();
    assert.equal(after.pendingReviews, before.pendingReviews - 1);
    assert.equal(after.ratedLogs, before.ratedLogs + 1);

    const reviews = await request('GET', '/logs/rated');
    const deadline = reviews.data.find(row => row.id === logId).rating_edit_deadline;
    assert.equal(Date.parse(deadline) - Date.parse(rated.data.rated_at), 86_400_000);
    assert.equal((await request('POST', endpoint, { rating: 90 })).status, 409);
    assert.ok((await request('POST', endpoint, edit, 'master')).status >= 400);
    const edited = await request('POST', endpoint, edit);
    assert.equal(edited.status, 200);
    assert.equal(edited.data.rating, 0);
    assert.equal(edited.data.comment, edit.comment);
    assert.equal(edited.data.rated_at, rated.data.rated_at);

    await db.query("UPDATE surgical_logs SET rated_at = NOW() - INTERVAL '24 hours' WHERE id = $1", [logId]);
    assert.equal((await request('POST', endpoint, { ...edit, rating: 60 })).status, 409);
    const stored = await db.query('SELECT rating FROM surgical_logs WHERE id = $1', [logId]);
    assert.equal(stored.rows[0].rating, 0);
  } finally {
    await db.query('DELETE FROM surgical_logs WHERE id = $1', [logId]);
    await db.query('DELETE FROM resident_years WHERE id = $1', [seniorYear]);
  }
});

test('resident activity separates own procedures from assigned ratings', async () => {
  const activity = '/activity-monitor/resident-activity';
  assert.equal((await request('GET', activity)).status, 403);
  const before = await request('GET', activity, undefined, 'master');
  assert.equal(before.status, 200);
  const priorJunior = before.data.find(row => row.id === ids.other);
  const priorSenior = before.data.find(row => row.id === ids.resident);
  const inserted = [];

  try {
    for (const [status, verified, rating] of [
      ['PENDING', false, null], ['RATED', false, 0],
      ['PENDING', true, null], ['NOT_WITNESSED', false, null]
    ]) {
      const result = await db.query(
        `INSERT INTO surgical_logs
           (resident_id, year_id, supervisor_id, date, mrn, age, sex, diagnosis, procedure, procedure_type,
            procedure_category, place_of_practice, surgery_role, status, detachment_verified, rating)
         VALUES ($1, $2, $3, '2026-10-07', 'MONITOR-SYNTHETIC', 30, 'MALE', 'Synthetic', 'Synthetic',
                 'ELECTIVE', 'Minor Surgery', 'Y12HMC', 'PRIMARY_SURGEON', $4, $5, $6) RETURNING id`,
        [ids.other, years.other, ids.resident, status, verified, rating]
      );
      inserted.push(result.rows[0].id);
    }

    const response = await request('GET', activity, undefined, 'master');
    assert.equal(response.status, 200);
    const junior = response.data.find(row => row.id === ids.other);
    const senior = response.data.find(row => row.id === ids.resident);
    assert.equal(Number(junior.procedures_total) - Number(priorJunior.procedures_total), 4);
    assert.equal(Number(junior.procedures_rated) - Number(priorJunior.procedures_rated), 2);
    assert.equal(Number(junior.procedures_pending) - Number(priorJunior.procedures_pending), 1);
    assert.equal(junior.procedures_to_rate, null);
    assert.equal(junior.procedures_rated_as_reviewer, null);
    assert.equal(Number(senior.procedures_to_rate) - Number(priorSenior.procedures_to_rate), 2);
    assert.equal(Number(senior.procedures_rated_as_reviewer) - Number(priorSenior.procedures_rated_as_reviewer), 1);
    assert.equal(senior.procedures_total, priorSenior.procedures_total);
  } finally {
    await db.query('DELETE FROM surgical_logs WHERE id = ANY($1::uuid[])', [inserted]);
  }
});

test('the API stays ready after an idle PostgreSQL connection is dropped', { timeout: 5000 }, async () => {
  const { Client } = require('pg');
  const control = new Client({ connectionString: dbUrl });
  await control.connect();
  try {
    const connection = await db.connect();
    let pid;
    try {
      const { rows } = await connection.query('SELECT pg_backend_pid() AS pid');
      pid = rows[0].pid;
    } finally {
      connection.release();
    }

    const dropped = new Promise(resolve => db.once('remove', resolve));
    const { rows } = await control.query('SELECT pg_terminate_backend($1) AS terminated', [pid]);
    assert.equal(rows[0].terminated, true);
    await dropped;
    assert.equal((await fetch(base + '/ready')).status, 200);
  } finally {
    await control.end();
  }
});

test('the assigned reviewer can dismiss once, notify the submitter, and leave the log available for reassignment', async () => {
  const auth = await request('POST', '/auth/login', {
    email: ids.other + '@example.invalid',
    password: 'NewFixturePassword123'
  });
  assert.equal(auth.status, 200);
  tokens.other = auth.data.token;
  const body = { ...logBody(), yearId: years.other, supervisorId: ids.resident };
  const created = await request('POST', '/logs', body, 'other');
  assert.equal(created.status, 201);
  const logId = created.data.id;
  const endpoint = `/logs/${logId}/dismiss-assignment`;

  try {
    assert.equal((await request('POST', endpoint, {}, 'master')).status, 403);
    assert.equal((await request('POST', endpoint, {}, 'other')).status, 409);
    const attempts = await Promise.all([request('POST', endpoint, {}), request('POST', endpoint, {})]);
    assert.deepEqual(attempts.map(attempt => attempt.status).sort(), [200, 409]);

    const ownLogs = await request('GET', '/logs/my-logs?yearId=' + years.other, undefined, 'other');
    const retained = ownLogs.data.find(row => row.id === logId);
    assert.equal(retained.status, 'PENDING');
    assert.equal(retained.supervisor_id, null);
    assert.equal((await request('GET', '/logs/to-rate')).data.some(row => row.id === logId), false);

    const notifications = await db.query(
      'SELECT user_id, notification_type, read FROM notifications WHERE log_id = $1 ORDER BY notification_type', [logId]
    );
    assert.deepEqual(notifications.rows, [
      { user_id: ids.other, notification_type: 'log_dismissed', read: false },
      { user_id: ids.resident, notification_type: 'procedure', read: true }
    ]);
    const outbox = await db.query(
      "SELECT COUNT(*)::int AS total FROM notification_outbox WHERE user_id = $1 AND url = $2", [ids.other, '/all-procedures?procedureId=' + logId]
    );
    assert.equal(outbox.rows[0].total, 1);

    const reassigned = await request('PUT', '/logs/' + logId, body, 'other');
    assert.equal(reassigned.status, 200);
    assert.equal(reassigned.data.supervisor_id, ids.resident);
    const freshNotifications = await db.query(
      "SELECT COUNT(*)::int AS total FROM notifications WHERE log_id = $1 AND user_id = $2 AND notification_type = 'procedure' AND read = FALSE",
      [logId, ids.resident]
    );
    assert.equal(freshNotifications.rows[0].total, 1);
    assert.equal((await request('POST', '/logs/' + logId + '/rate', { rating: 80, comment: 'Synthetic assigned review' })).status, 200);
    assert.equal((await request('POST', endpoint, {})).status, 409);
  } finally {
    await db.query('DELETE FROM surgical_logs WHERE id = $1', [logId]);
  }
});

test('only Test Resident can assign procedures to Test Senior', async () => {
  const { procedureTestAccounts } = require('../dist/security/policy');
  const blockedMessage = 'This account is for testing only. Please select the Senior Resident or Senior who supervised your procedure.';
  const password = await bcrypt.hash('FixturePassword123', 4);
  for (const [account, role, name] of [
    [procedureTestAccounts.resident, 'RESIDENT', 'Test Resident'],
    [procedureTestAccounts.senior, 'SUPERVISOR', 'Test Senior']
  ]) {
    await db.query(
      'INSERT INTO users(id,email,name,password,role) VALUES($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING',
      [account, account + '@example.invalid', name, password, role]
    );
  }
  await db.query(
    'INSERT INTO resident_years(resident_id,year) VALUES($1,3) ON CONFLICT(resident_id,year) DO NOTHING',
    [procedureTestAccounts.resident]
  );
  const currentYear = async id => (await db.query(
    'SELECT id FROM resident_years WHERE resident_id=$1 ORDER BY year DESC LIMIT 1', [id]
  )).rows[0].id;

  const body = { ...logBody(), yearId: await currentYear(ids.resident), mrn: 'TEST-REVIEWER-' + randomUUID() };
  const blocked = { status: 403, data: { error: blockedMessage } };
  for (const supervisorId of Object.values(procedureTestAccounts)) {
    const record = { ...body, supervisorId: supervisorId.toUpperCase() };
    assert.deepEqual(await request('POST', '/logs', record), blocked);
    assert.deepEqual(await request('POST', '/logs/batch', { requestKey: randomUUID(), records: [record] }), blocked);
  }
  const { rows: [unsaved] } = await db.query('SELECT COUNT(*)::int AS total FROM surgical_logs WHERE mrn=$1', [body.mrn]);
  assert.equal(unsaved.total, 0);

  const unassigned = await request('POST', '/logs', { ...body, supervisorId: null, isDetachment: true });
  assert.equal(unassigned.status, 201);
  assert.deepEqual(await request('PUT', '/logs/' + unassigned.data.id, {
    ...body, supervisorId: procedureTestAccounts.senior
  }), blocked);
  const existing = await db.query('SELECT supervisor_id FROM surgical_logs WHERE id=$1', [unassigned.data.id]);
  assert.equal(existing.rows[0].supervisor_id, null);

  tokens.testResident = jwt.sign({ id: procedureTestAccounts.resident, role: 'RESIDENT', version: 0 }, process.env.JWT_SECRET);
  const allowed = { ...body, mrn: 'ALLOWED-TEST-' + randomUUID(), yearId: await currentYear(procedureTestAccounts.resident), supervisorId: procedureTestAccounts.senior };
  const created = await request('POST', '/logs/batch', { requestKey: randomUUID(), records: [allowed] }, 'testResident');
  assert.equal(created.status, 201);
  assert.equal(created.data[0].supervisor_id, procedureTestAccounts.senior);
});

test('presentation test supervisor and moderator are restricted to Test Resident', async () => {
  const { procedureTestAccounts } = require('../dist/security/policy');
  const error = {
    status: 403,
    data: { error: 'This account is for testing only. Please select the correct supervisor or moderator.' }
  };
  const body = {
    yearId: years.resident, title: 'Synthetic presentation policy', date: '2026-10-07',
    venue: 'Y12HMC', presentationType: 'SEMINAR'
  };
  const scheduled = { title: body.title, type: body.presentationType, presenter_id: ids.resident };
  for (const reviewer of Object.values(procedureTestAccounts)) {
    assert.deepEqual(await request('POST', '/presentations', { ...body, supervisorId: reviewer.toUpperCase() }), error);
    assert.deepEqual(await request('PUT', '/presentations/' + pending, { ...body, supervisorId: reviewer }), error);
    assert.deepEqual(await request('POST', '/presentation-assignments', {
      ...scheduled, moderator_id: '{' + reviewer.replaceAll('-', '').toUpperCase() + '}'
    }), error);
    assert.deepEqual(await request('PUT', '/presentation-assignments/' + assignment, {
      ...scheduled, moderator_id: reviewer
    }), error);
  }

  const { rows: [testYear] } = await db.query(
    'SELECT id FROM resident_years WHERE resident_id = $1 ORDER BY year DESC LIMIT 1', [procedureTestAccounts.resident]
  );
  const direct = await request('POST', '/presentations', {
    ...body, yearId: testYear.id, supervisorId: procedureTestAccounts.senior
  }, 'testResident');
  assert.equal(direct.status, 201);

  const allowed = await request('POST', '/presentation-assignments', {
    ...scheduled, presenter_id: procedureTestAccounts.resident, moderator_id: procedureTestAccounts.senior
  });
  assert.equal(allowed.status, 201);
  const allowedPresented = await request('POST', '/presentation-assignments/' + allowed.data.id + '/mark-presented', {
    yearId: testYear.id, presented_date: body.date
  }, 'testResident');
  assert.equal(allowedPresented.status, 200);
  assert.equal(allowedPresented.data.presentation.supervisor_id, procedureTestAccounts.senior);

  const { rows: [legacy] } = await db.query(
    `INSERT INTO presentation_assignments(title, presentation_type, presenter_id, moderator_id, created_by, status)
     VALUES($1, $2, $3, $4, $5, 'assigned') RETURNING id`,
    [scheduled.title, scheduled.type, ids.resident, procedureTestAccounts.senior, ids.supervisor]
  );
  const completionUrl = '/presentation-assignments/' + legacy.id + '/mark-presented';
  const completion = { yearId: years.resident, presented_date: body.date };
  assert.deepEqual(await request('POST', completionUrl, completion), error);
  await db.query("UPDATE presentation_assignments SET status = 'cancelled' WHERE id = $1", [legacy.id]);
  assert.equal((await request('POST', completionUrl, completion)).status, 409);
});
