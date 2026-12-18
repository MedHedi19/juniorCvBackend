const jwt = require('jsonwebtoken');
const zlib = require('zlib');

const APPLE_API = 'https://api.appstoreconnect.apple.com/v1';

function getAppleToken() {
  const issuerId = process.env.APPLE_ISSUER_ID;
  const keyId = process.env.APPLE_KEY_ID;
  const privateKey = (process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

  if (!issuerId || !keyId || !privateKey) return null;

  const now = Math.floor(Date.now() / 1000);
  return jwt.sign(
    { iss: issuerId, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' },
    privateKey,
    { algorithm: 'ES256', header: { kid: keyId, typ: 'JWT' } },
  );
}

async function appleRequest(path, token, options = {}) {
  const response = await fetch(`${APPLE_API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text.slice(0, 500) };
  }

  if (!response.ok) {
    const message = body.errors?.[0]?.detail || `Apple API returned ${response.status}`;
    throw new Error(message);
  }

  return body;
}

function parseNumber(value) {
  const number = Number(String(value ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(number) ? number : 0;
}

function parseReport(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const split = (line) => line.split(delimiter).map((value) => value.replace(/^"|"$/g, '').trim());
  const headers = split(lines[0]).map((header) => header.toLowerCase());

  return lines.slice(1).map((line) => {
    const values = split(line);
    return headers.reduce((row, header, index) => {
      row[header] = values[index] || '';
      return row;
    }, {});
  });
}

function valueFromRow(row, names) {
  const key = Object.keys(row).find((candidate) =>
    names.some((name) => candidate === name || candidate.includes(name)),
  );
  return key ? parseNumber(row[key]) : 0;
}

function monthFromRow(row) {
  const key = Object.keys(row).find((candidate) => candidate === 'date' || candidate.includes('date'));
  if (!key) return null;
  const date = new Date(row[key]);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 7);
}

function decodeReport(buffer) {
  try {
    return zlib.gunzipSync(buffer).toString('utf8');
  } catch {
    return buffer.toString('utf8');
  }
}

async function resolveAppId(token) {
  if (/^\d+$/.test(process.env.APPLE_APP_ID || '')) return process.env.APPLE_APP_ID;

  const bundleId = process.env.APPLE_BUNDLE_ID || process.env.APPLE_CLIENT_ID;
  if (!bundleId) return null;

  const apps = await appleRequest(`/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&limit=10`, token);
  return apps.data?.[0]?.id || null;
}

async function getOngoingRequest(token, appId) {
  const response = await appleRequest(
    `/apps/${appId}/analyticsReportRequests?filter[accessType]=ONGOING&limit=50`,
    token,
  );
  return response.data?.[0] || null;
}

async function createOngoingRequest(token, appId) {
  return appleRequest('/analyticsReportRequests', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: {
        type: 'analyticsReportRequests',
        attributes: { accessType: 'ONGOING' },
        relationships: { app: { data: { type: 'apps', id: appId } } },
      },
    }),
  });
}

async function downloadLatestUsageReport(token, requestId) {
  const reports = await appleRequest(`/analyticsReportRequests/${requestId}/reports?limit=200`, token);
  const report = (reports.data || []).find((item) => item.attributes?.category === 'APP_USAGE');
  if (!report) return { status: 'report-pending', monthly: [] };

  const instances = await appleRequest(
    `/analyticsReports/${report.id}/instances?filter[granularity]=MONTHLY&limit=12`,
    token,
  );
  const instance = instances.data?.[0];
  if (!instance) return { status: 'report-pending', monthly: [] };

  const segments = await appleRequest(`/analyticsReportInstances/${instance.id}/segments?limit=200`, token);
  const monthly = new Map();

  for (const segment of segments.data || []) {
    const url = segment.attributes?.url;
    if (!url) continue;
    const response = await fetch(url);
    if (!response.ok) continue;

    const rows = parseReport(decodeReport(Buffer.from(await response.arrayBuffer())));
    for (const row of rows) {
      const month = monthFromRow(row) || instance.attributes?.processingDate?.slice(0, 7);
      if (!month) continue;
      const current = monthly.get(month) || { month, appleInstalls: 0, appleActiveUsers: 0, appleSessions: 0 };
      current.appleInstalls += valueFromRow(row, ['installations', 'app installations', 'first time installs']);
      current.appleActiveUsers += valueFromRow(row, ['active devices', 'active users']);
      current.appleSessions += valueFromRow(row, ['sessions', 'app sessions']);
      monthly.set(month, current);
    }
  }

  return { status: 'connected', monthly: [...monthly.values()].sort((a, b) => a.month.localeCompare(b.month)) };
}

async function fetchAppleAnalytics() {
  const token = getAppleToken();
  if (!token) return { configured: false, status: 'not-configured', monthly: [], appId: null };

  try {
    const appId = await resolveAppId(token);
    if (!appId) return { configured: true, status: 'app-not-found', monthly: [], appId: null };

    let request = await getOngoingRequest(token, appId);
    if (!request && process.env.APPLE_CREATE_ANALYTICS_REQUEST === 'true') {
      request = (await createOngoingRequest(token, appId)).data;
    }
    if (!request) return { configured: true, status: 'report-request-required', monthly: [], appId };

    const report = await downloadLatestUsageReport(token, request.id);
    return { configured: true, ...report, appId, requestId: request.id };
  } catch (error) {
    return { configured: true, status: 'error', monthly: [], appId: null, error: error.message };
  }
}

module.exports = { fetchAppleAnalytics };
