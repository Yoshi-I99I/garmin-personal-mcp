// Checks that each tool turns Garmin's answer shapes into the rows it promises.
// All values are invented test data.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const worker = (await import('../src/index.js')).default;

class KV { m = new Map(); async get(k, t) { const v = this.m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; } async put(k, v) { this.m.set(k, v); } async delete(k) { this.m.delete(k); } }
const env = {OAUTH_KV: new KV(), GARMIN_API_KEY: 'k', OWNER_PASSPHRASE: 'p', TIMEZONE: 'Europe/Copenhagen'};

// One invented day, 2025-03-10. Garmin sends UTC epoch-ms; local time is UTC+1 that day.
const utc = (h, m = 0) => Date.UTC(2025, 2, 9, 23) + (h * 60 + m) * 60_000; // h = local hour
const START = {startTimestampGMT: '2025-03-09T23:00:00.0', startTimestampLocal: '2025-03-10T00:00:00.0'};

const fake = {
  '/wellness-service/wellness/bodyBattery/reports/daily': [{date: '2025-03-10', charged: 60, drained: 70, ...START,
    bodyBatteryValuesArray: [[utc(0), 40], [utc(6, 30), 90], [utc(22), 30]], bodyBatteryDynamicFeedbackEvent: {feedbackLongType: 'TEST_FEEDBACK'}}],
  '/wellness-service/wellness/dailyHeartRate': {calendarDate: '2025-03-10', ...START, maxHeartRate: 140, minHeartRate: 50, restingHeartRate: 55, lastSevenDaysAvgRestingHeartRate: 54,
    heartRateValues: [[utc(0), 60], [utc(12), null], [utc(21), 70]]},
  '/hrv-service/hrv/2025-03-10': {hrvSummary: {calendarDate: '2025-03-10', weeklyAvg: 55, lastNightAvg: 58, baseline: {balancedLow: 50, balancedUpper: 62}, status: 'BALANCED'},
    hrvReadings: [{hrvValue: 60, readingTimeLocal: '2025-03-10T01:00:00.0'}], sleepStartTimestampLocal: '2025-03-10T00:30:00.0'},
  '/wellness-service/wellness/daily/spo2acclimation/2025-03-10': {...START, averageSpO2: 96, lowestSpO2: 90, latestSpO2: 97, avgSleepSpO2: 95, lastSevenDaysAvgSpO2: 96.24,
    spO2HourlyAverages: [[utc(0), 96, 10], [utc(1), 97, 10]]},
  '/goal-service/goal/user/effective/weightgoal/2025-03-10/2025-03-10': {userGoals: [{userGoalCategory: 'MANUAL', startDate: '2025-01-01', endDate: null, goalValue: 75000}]},
  '/activity-service/activity/1234567/workouts': [{workoutName: 'Easy Run', sport: 'RUNNING', steps: [{stepIndex: 1, intensity: 'INTERVAL', durationType: 'TIME', durationValue: 300, targetType: 'HEART_RATE', targetValue: 0, targetValueLow: 120, targetValueHigh: 140}]}],
  '/weight-service/weight/range/2025-03-10/2025-03-11': {dailyWeightSummaries: [
    {summaryDate: '2025-03-11', numOfWeightEntries: 1, minWeight: 80200, maxWeight: 80200, latestWeight: {weight: 80200}},
    {summaryDate: '2025-03-10', numOfWeightEntries: 1, minWeight: 80600, maxWeight: 80600, latestWeight: {weight: 80600}}], totalAverage: {weight: 80400}},
  '/usersummary-service/stats/stress/daily/2025-03-10/2025-03-11': [{calendarDate: '2025-03-10', values: {highStressDuration: 600, lowStressDuration: 20000, overallStressLevel: 20, restStressDuration: 40000, mediumStressDuration: 5000}}],
  '/usersummary-service/stats/steps/daily/2025-03-10/2025-03-11': [{calendarDate: '2025-03-10', totalSteps: 8000, totalDistance: 6400, stepGoal: 10000}],
  // readiness check for 2025-03-10 (HRV/sleep dated by wake-up day)
  '/hrv-service/hrv/daily/2025-03-04/2025-03-10': {hrvSummaries: [
    {calendarDate: '2025-03-09', lastNightAvg: 60, weeklyAvg: 56, baseline: {balancedLow: 50, balancedUpper: 62}, status: 'BALANCED'},
    {calendarDate: '2025-03-10', lastNightAvg: 45, weeklyAvg: 48, baseline: {balancedLow: 50, balancedUpper: 62}, status: 'UNBALANCED'}]},
  '/usersummary-service/v2/dailysummaries': {data: [
    ...['2025-03-06', '2025-03-07', '2025-03-08'].map((d, i) => ({calendarDate: d, heartRate: {restingValue: 50 + i}, stress: {avgLevel: 20}, bodyBattery: {maxValue: 80, minValue: 20}})),
    {calendarDate: '2025-03-09', heartRate: {restingValue: 52}, stress: {avgLevel: 40}, bodyBattery: {maxValue: 75, minValue: 15}},
    {calendarDate: '2025-03-10', heartRate: {restingValue: 56}, stress: {avgLevel: 25}, bodyBattery: {maxValue: 60, minValue: 55}}]},
  '/sleep-service/sleep/dailySleepSummariesByDate': [
    {calendarDate: '2025-03-08', sleepTimeSeconds: 28800, sleepScores: {overall: {value: 85}}, averageRespirationValue: 13, avgHeartRate: 53, averageSpO2Value: 96},
    {calendarDate: '2025-03-09', sleepTimeSeconds: 25200, sleepScores: {overall: {value: 75}}, averageRespirationValue: 13.4, avgHeartRate: 55, averageSpO2Value: 97},
    {calendarDate: '2025-03-10', sleepTimeSeconds: 21600, deepSleepSeconds: 3600, sleepScores: {overall: {value: 60}}, averageRespirationValue: 14.5, avgHeartRate: 58, averageSpO2Value: 95}],
  '/activitylist-service/activities/search/activities': [
    {activityId: 1, activityName: 'Sweet Spot', activityType: {typeKey: 'virtual_ride'}, startTimeLocal: '2025-03-09 18:00:00', duration: 3600, activityTrainingLoad: 120,
      avgPower: 210, normPower: 228, maxPower: 410, maxAvgPower_1200: 243, totalWork: 756000, trainingStressScore: 71.4, intensityFactor: 0.8444, functionalThresholdPower: 270,
      averageBikingCadenceInRevPerMinute: 89.6, maxBikingCadenceInRevPerMinute: 112, maxSpeed: 12.5, avgLeftBalance: 49.2},
    {activityId: 2, activityName: 'Padel', activityType: {typeKey: 'padel'}, startTimeLocal: '2025-03-06 19:00:00', duration: 5400, activityTrainingLoad: 80},
    {activityId: 3, activityName: 'Gravel', activityType: {typeKey: 'gravel_cycling'}, startTimeLocal: '2025-02-20 10:00:00', duration: 7200, activityTrainingLoad: 200, avgPower: 180, functionalThresholdPower: 270},
    {activityId: 4, activityName: 'Walk', activityType: {typeKey: 'walking'}, startTimeLocal: '2025-02-15 10:00:00', duration: 1800}],
};
// Ride details: one metrics row per second. Ride 1: warm-up, 3 x 8 min at 240 W with rising heart rate, cool-down. Ride 3: steady 180 W.
const detail = (secs) => ({metricDescriptors: [{metricsIndex: 0, key: 'sumDuration'}, {metricsIndex: 1, key: 'directPower'}, {metricsIndex: 2, key: 'directHeartRate'}],
  activityDetailMetrics: secs.map(([t, p, hr]) => ({metrics: [t, p, hr]}))});
const ride1 = [];
for (let t = 0; t < 3600; t++) {
  const k = t - 600, block = Math.floor(k / 600), inWork = k >= 0 && block < 3 && k % 600 < 480;
  ride1.push([t, inWork ? 240 : 140, inWork ? 150 + block * 4 : 125]);
}
fake['/activity-service/activity/1/details'] = detail(ride1);
fake['/activity-service/activity/3/details'] = detail(Array.from({length: 7200}, (_, t) => [t, 180, t < 600 ? 120 : t < 3900 ? 130 : 136]));
fake['/activity-service/activity/1'] = {activityId: 1, activityName: 'Sweet Spot', activityTypeDTO: {typeKey: 'virtual_ride'},
  summaryDTO: {startTimeLocal: '2025-03-09T18:00:00.0', duration: 3600, averagePower: 177, normalizedPower: 200, averageHR: 135}, userProfileDTO: {functionalThresholdPower: 270}};
globalThis.fetch = async (url) => {
  const u = new URL(url);
  if (u.pathname.endsWith('/token')) return Response.json({access_token: 't'});
  if (!(u.pathname in fake)) return new Response('missing ' + u.pathname, {status: 500});
  return Response.json(fake[u.pathname]);
};

const tok = 'tok';
await env.OAUTH_KV.put('at:' + createHash('sha256').update(tok).digest('base64url'), JSON.stringify({client_id: 'c', v: '1'}));
const call = async (name, args) => {
  const res = await worker.fetch(new Request('https://x.dev/mcp', {method: 'POST', headers: {authorization: 'Bearer ' + tok},
    body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name, arguments: args}})}), env);
  const r = (await res.json()).result;
  assert.ok(!r.isError, name + ' ' + JSON.stringify(r.content));
  return r.structuredContent;
};
const D = {date: '2025-03-10'}, R = {start_date: '2025-03-10', end_date: '2025-03-11'};

let r = await call('garmin_body_battery', {start_date: '2025-03-10', end_date: '2025-03-10'});
assert.deepEqual(r.rows[0], {date: '2025-03-10', charged: 60, drained: 70, highest: 90, lowest: 30, latest: 30, feedback: 'TEST_FEEDBACK'});
assert.equal(r.readings[0].time_local, '2025-03-10 00:00:00');
assert.equal(r.readings.at(-1).time_local, '2025-03-10 22:00:00');

r = await call('garmin_heart_rate_day', D);
assert.equal(r.rows.length, 2); // null reading dropped
assert.deepEqual(r.rows.at(-1), {time_local: '2025-03-10 21:00:00', bpm: 70});
assert.deepEqual(r.summary, {date: '2025-03-10', resting_bpm: 55, min_bpm: 50, max_bpm: 140, resting_7d_avg_bpm: 54});

r = await call('garmin_hrv_readings', D);
assert.deepEqual(r.rows, [{time_local: '2025-03-10 01:00:00', hrv_ms: 60}]);
assert.equal(r.summary.baseline_balancedLow, 50);

r = await call('garmin_spo2_day', D);
assert.deepEqual(r.rows[0], {time_local: '2025-03-10 00:00:00', spo2_pct: 96});
assert.equal(r.summary.seven_day_average_pct, 96.2);

r = await call('garmin_weight_goal', D);
assert.deepEqual(r.rows, [{goal_kg: 75, since: '2025-01-01', until: null, category: 'MANUAL'}]);

r = await call('garmin_activity_workouts', {activity_id: 1234567});
assert.equal(r.rows[0].workoutName, 'Easy Run');
assert.equal(r.steps[0].target_low, 120);
assert.equal(r.steps[0].target_high, 140);

r = await call('garmin_weight_summary', R);
assert.deepEqual(r.rows.map((x) => [x.date, x.latest_kg]), [['2025-03-10', 80.6], ['2025-03-11', 80.2]]); // sorted, grams to kg
assert.equal(r.average_kg, 80.4);

r = await call('garmin_stress', R);
assert.deepEqual(r.rows[0], {date: '2025-03-10', stress_level: 20, rest_s: 40000, low_s: 20000, medium_s: 5000, high_s: 600});

r = await call('garmin_steps', R);
assert.deepEqual(r.rows[0], {date: '2025-03-10', steps: 8000, distance_m: 6400, goal: 10000});

r = await call('garmin_activities', {start_date: '2025-02-11', end_date: '2025-03-10'});
const ride = r.rows.find((x) => x.activity_id === 1);
assert.deepEqual([ride.avg_power_w, ride.normalized_power_w, ride.max_power_w, ride.max_avg_power_20min_w, ride.work_kj, ride.training_stress_score, ride.intensity_factor,
  ride.avg_bike_cadence_rpm, ride.max_bike_cadence_rpm, ride.max_speed_kmh, ride.power_left_balance_pct], [210, 228, 410, 243, 756, 71.4, 0.844, 90, 112, 45, 49.2]);
assert.equal(r.rows.find((x) => x.activity_id === 2).normalized_power_w, null);

r = await call('garmin_readiness', {date: '2025-03-10', baseline_days: 7});
const q = r.rows[0];
assert.equal(q.hrv_last_night_ms, 45);
assert.equal(q.hrv_7d_avg_ms, 48);
assert.equal(q.hrv_7d_vs_baseline, 'below');
assert.equal(q.hrv_last_night_vs_7d_pct, -6.3);
assert.equal(q.hrv_status, 'UNBALANCED');
assert.equal(q.resting_hr_bpm, 56);
assert.equal(q.resting_hr_baseline_bpm, 51.5); // median of 50, 51, 52, 52
assert.equal(q.resting_hr_delta_bpm, 4.5);
assert.equal(q.sleep_last_night_h, 6);
assert.equal(q.sleep_score_last_night, 60);
assert.equal(q.sleep_3_nights_avg_h, 7);
assert.equal(q.nights_under_7h_of_last_3, 1);
assert.equal(q.body_battery_high_today, 60);
assert.equal(q.body_battery_low_yesterday, 15);
assert.equal(q.stress_avg_yesterday, 40);
assert.equal(q.training_load_7d, 200);
assert.equal(q.training_load_28d_weekly_avg, 100); // 400 / 4
assert.equal(q.training_load_ratio_7d_to_28d, 2);
assert.equal(q.activities_7d, 2);
assert.equal(q.training_hours_7d, 2.5);
assert.equal(q.rest_days_7d, 5);
assert.equal(q.last_activity_date, '2025-03-09');
assert.deepEqual(r.recent_activities.map((a) => a.name), ['Padel', 'Sweet Spot']);
assert.equal(r.recent_activities[1].normalized_power_w, 228);
assert.equal(r.recent_nights[0].date, '2025-03-10');
assert.deepEqual(r.missing, []);
assert.ok(r.notes.some((n) => /1 activity has no Garmin training load/.test(n)));

// one part failing still answers, and says what is missing
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (new URL(url).pathname.startsWith('/hrv-service/') ? new Response('boom', {status: 500}) : realFetch(url));
r = await call('garmin_readiness', {date: '2025-03-09'}); // new day, so no cached HRV answer
globalThis.fetch = realFetch;
assert.equal(r.rows[0].hrv_7d_avg_ms, null);
assert.ok(r.missing.includes('hrv'));
assert.equal(r.errors[0].part, 'hrv');
assert.equal(r.rows[0].resting_hr_bpm, 52);

// morning check: only the first call that finds the night says first
r = await call('garmin_readiness', {date: '2025-03-10', morning_check: true});
assert.equal(r.rows[0].morning_check_first, true);
r = await call('garmin_readiness', {date: '2025-03-10', morning_check: true});
assert.equal(r.rows[0].morning_check_first, false);
r = await call('garmin_readiness', {date: '2025-03-10'});
assert.equal(r.rows[0].morning_check_first, undefined);

// FTP check: indoor rides only, FTP taken from Garmin's ride
r = await call('garmin_ftp_check', {date: '2025-03-10'});
assert.equal(r.rows[0].ftp_w, 270);
assert.equal(r.rows[0].ftp_source, 'garmin');
assert.equal(r.rows[0].rides_with_power, 1);
assert.equal(r.rows[0].best_20min_w, 243);
assert.equal(r.rows[0].ftp_estimate_20min_w, 231);
assert.equal(r.rows[0].best_20min_pct_ftp, 90);
assert.equal(r.rows[0].signal, 'efforts_below_ftp');
assert.equal(r.rides[0].intensity_vs_ftp, 0.84);
r = await call('garmin_ftp_check', {date: '2025-03-10', ftp_w: 220});
assert.equal(r.rows[0].ftp_source, 'argument');
assert.equal(r.rows[0].signal, 'ftp_likely_too_low');
r = await call('garmin_ftp_check', {date: '2025-03-10', ftp_w: 300});
assert.equal(r.rows[0].signal, 'no_threshold_effort');

// illness early-warning signs from last night's sleep against the nights before
r = await call('garmin_readiness', {date: '2025-03-10', baseline_days: 7});
assert.equal(r.rows[0].sleep_respiration_delta_brpm, 1.3); // 14.5 against median 13.2
assert.equal(r.rows[0].sleep_hr_delta_bpm, 4);
assert.equal(r.rows[0].sleep_spo2_delta_pct, -1.5);
assert.deepEqual(r.rows[0].illness_signs, ['resting_hr_up', 'hrv_low', 'sleep_hr_up', 'respiration_up']);
assert.equal(r.rows[0].illness_sign_count, 4);

// ride analysis: intervals of one ride
r = await call('garmin_ride_analysis', {activity_id: 1});
let ra = r.rows[0];
assert.equal(ra.kind, 'intervals');
assert.equal(ra.ftp_w, 270);
assert.equal(ra.intervals_count, 3);
assert.equal(ra.intervals_avg_power_w, 240);
assert.equal(ra.intervals_pct_ftp, 89);
assert.equal(ra.interval_hr_rise_bpm, 8);
assert.equal(ra.decoupling_pct, null);
assert.equal(r.intervals.length, 3);
assert.ok(Math.abs(r.intervals[0].duration_s - 480) <= 2, String(r.intervals[0].duration_s));
assert.equal(r.intervals[2].avg_hr_bpm, 158);
// every ride with power on a day range: the steady ride gets its decoupling
r = await call('garmin_ride_analysis', {start_date: '2025-02-11', end_date: '2025-03-10'});
assert.deepEqual(r.rows.map((x) => x.activity_id), [3, 1]);
ra = r.rows[0];
assert.equal(ra.kind, 'steady');
assert.equal(ra.decoupling_pct, 4.6); // (180/130) / (180/136) - 1
assert.equal(r.intervals.length, 0);

// a misspelled column is an error that names the real columns, not a silent null
const bad = await worker.fetch(new Request('https://x.dev/mcp', {method: 'POST', headers: {authorization: 'Bearer ' + tok},
  body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name: 'garmin_steps', arguments: {...R, fields: ['date', 'restingHeartRate']}}})}), env);
const br = (await bad.json()).result;
assert.equal(br.isError, true);
assert.match(br.content[0].text, /Unknown column: restingHeartRate\. Columns in this answer: date, steps/);

console.log('SHAPE TESTS PASSED');
