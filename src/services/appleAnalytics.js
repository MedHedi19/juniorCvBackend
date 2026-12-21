const fs = require('fs');
const jwt = require('jsonwebtoken');
const zlib = require('zlib');

const APPLE_API = 'https://api.appstoreconnect.apple.com/v1';

function normalizePem(raw) {
  const cleaned = String(raw || '').replace(/\\n/g, '\n').trim();
  if (!cleaned || cleaned.includes('\n')) return cleaned;
  const match = cleaned.match(
    /^-----BEGIN ([A-Z0-9 ]+)-----(.+?)-----END ([A-Z0-9 ]+)-----$/
  );
  if (!match) return cleaned;
  const body = match[2].replace(/\s+/g, '').replace(/(.{64})/g, '$1\n').trim();
  return `-----BEGIN ${match[1]}-----\n${body}\n-----END ${match[3]}-----`;
}

function getApplePrivateKey() {
  if (process.env.APPLE_PRIVATE_KEY) {
    return normalizePem(process.env.APPLE_PRIVATE_KEY);
  }
  if (process.env.APPLE_PRIVATE_KEY_PATH && fs.existsSync(process.env.APPLE_PRIVATE_KEY_PATH)) {
    return normalizePem(fs.readFileSync(process.env.APPLE_PRIVATE_KEY_PATH, 'utf8'));
  }
  return '';
}

function getAppleToken() {
  const issuerId = process.env.APPLE_ISSUER_ID;
  const keyId = process.env.APPLE_KEY_ID;
  const privateKey = getApplePrivateKey();

  if (!issuerId || !keyId || !privateKey) return null;

  const now = Math.floor(Date.now() / 1000);
  return jwt.sign(
    { iss: issuerId, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' },
    privateKey,
    { algorithm: 'ES256', header: { kid: keyId, typ: 'JWT' } }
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
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter(Boolean);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const split = (line) =>
    line.split(delimiter).map((value) => value.replace(/^"|"$/g, '').trim());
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
    names.some((name) => candidate === name || candidate.includes(name))
  );
  return key ? parseNumber(row[key]) : 0;
}

function dateFromRow(row) {
  const key = Object.keys(row).find(
    (candidate) => candidate === 'date' || candidate.includes('date')
  );
  if (!key || !row[key]) return null;
  const date = new Date(row[key]);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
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

  const bundleId =
    process.env.APPLE_BUNDLE_ID ||
    (process.env.APPLE_APP_ID && !/^\d+$/.test(process.env.APPLE_APP_ID)
      ? process.env.APPLE_APP_ID
      : null) ||
    process.env.APPLE_CLIENT_ID;
  if (!bundleId) return null;

  const apps = await appleRequest(
    `/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&limit=10`,
    token
  );
  return apps.data?.[0]?.id || null;
}

async function getOngoingRequest(token, appId) {
  const response = await appleRequest(
    `/apps/${appId}/analyticsReportRequests?filter[accessType]=ONGOING&limit=50`,
    token
  );
  return response.data?.[0] || null;
}

async function getOnceReports(token, appId) {
  const response = await appleRequest(
    `/apps/${appId}/analyticsReportRequests?filter[accessType]=ONE_TIME_SNAPSHOT&limit=200`,
    token
  );
  return response.data || [];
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

async function createOnceReport(token, appId, startDate, endDate) {
  return appleRequest('/analyticsReportRequests', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: {
        type: 'analyticsReportRequests',
        attributes: {
          accessType: 'ONE_TIME_SNAPSHOT',
          startDate,
          endDate,
        },
        relationships: { app: { data: { type: 'apps', id: appId } } },
      },
    }),
  });
}

async function readReportRows(token, report, granularity, limit) {
  if (!report) return [];
  const instances = await appleRequest(
    `/analyticsReports/${report.id}/instances?filter[granularity]=${granularity}&limit=${limit}`,
    token
  );
  const items = instances.data || [];
  if (!items.length) return [];

  const allRows = [];
  for (const instance of items) {
    const segments = await appleRequest(
      `/analyticsReportInstances/${instance.id}/segments?limit=200`,
      token
    );
    for (const segment of segments.data || []) {
      const url = segment.attributes?.url;
      if (!url) continue;
      const response = await fetch(url);
      if (!response.ok) continue;
      const rows = parseReport(decodeReport(Buffer.from(await response.arrayBuffer())));
      allRows.push(
        ...rows.map((row) => ({
          row,
          fallbackDate: instance.attributes?.processingDate?.slice(0, 10) || null,
        }))
      );
    }
  }
  return allRows;
}

function pctChange(current, previous) {
  if (!previous) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

function summarizeApple28Days(dailyMap) {
  const sorted = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  const recent28 = sorted.slice(-28);
  const prev28 = sorted.slice(-56, -28);

  const sum = (arr, field) => arr.reduce((acc, item) => acc + (item[field] || 0), 0);

  const firstTimeDownloads = sum(recent28, 'firstTimeDownloads');
  const prevFirstTimeDownloads = sum(prev28, 'firstTimeDownloads');
  const redownloads = sum(recent28, 'redownloads');
  const prevRedownloads = sum(prev28, 'redownloads');
  const updates = sum(recent28, 'updates');
  const prevUpdates = sum(prev28, 'updates');
  const impressions = sum(recent28, 'impressions');
  const prevImpressions = sum(prev28, 'impressions');
  const productPageViews = sum(recent28, 'productPageViews');
  const prevProductPageViews = sum(prev28, 'productPageViews');
  const activeDevices = sum(recent28, 'activeUsers');
  const sessions = sum(recent28, 'sessions');

  const conversionRate =
    impressions > 0 ? Number(((firstTimeDownloads / impressions) * 100).toFixed(1)) : 0;
  const prevConversionRate =
    prevImpressions > 0
      ? Number(((prevFirstTimeDownloads / prevImpressions) * 100).toFixed(1))
      : 0;

  return {
    firstTimeDownloads,
    firstTimeDownloadsChangePct: pctChange(firstTimeDownloads, prevFirstTimeDownloads),
    redownloads,
    redownloadsChangePct: pctChange(redownloads, prevRedownloads),
    updates,
    updatesChangePct: pctChange(updates, prevUpdates),
    impressions,
    impressionsChangePct: pctChange(impressions, prevImpressions),
    productPageViews,
    productPageViewsChangePct: pctChange(productPageViews, prevProductPageViews),
    conversionRate,
    conversionRateChangePct: pctChange(conversionRate, prevConversionRate),
    activeDevices,
    sessions,
    daily: recent28,
  };
}

async function downloadReports(token, requestId) {
  const reports = await appleRequest(
    `/analyticsReportRequests/${requestId}/reports?limit=200`,
    token
  );
  const reportList = reports.data || [];

  const usageReport = reportList.find((item) => item.attributes?.category === 'APP_USAGE');
  const engagementReport = reportList.find(
    (item) => item.attributes?.category === 'APP_STORE_ENGAGEMENT'
  );
  const downloadsReport = reportList.find(
    (item) =>
      item.attributes?.category === 'APP_DOWNLOAD' ||
      /download/i.test(item.attributes?.name || '')
  );

  if (!usageReport && !engagementReport && !downloadsReport) {
    return { status: 'report-pending', monthly: [], summary28d: null };
  }

  const [usageDaily, engagementDaily, downloadsDaily, usageMonthly] = await Promise.all([
    readReportRows(token, usageReport, 'DAILY', 56),
    readReportRows(token, engagementReport, 'DAILY', 56),
    readReportRows(token, downloadsReport, 'DAILY', 56),
    readReportRows(token, usageReport, 'MONTHLY', 12),
  ]);

  if (
    usageDaily.length === 0 &&
    engagementDaily.length === 0 &&
    downloadsDaily.length === 0 &&
    usageMonthly.length === 0
  ) {
    return { status: 'report-pending', monthly: [], summary28d: null };
  }

  const dailyMap = new Map();
  const ensureDay = (date) => {
    const existing = dailyMap.get(date) || {
      date,
      firstTimeDownloads: 0,
      redownloads: 0,
      updates: 0,
      impressions: 0,
      productPageViews: 0,
      activeUsers: 0,
      sessions: 0,
    };
    dailyMap.set(date, existing);
    return existing;
  };

  for (const { row, fallbackDate } of usageDaily) {
    const date = dateFromRow(row) || fallbackDate;
    if (!date) continue;
    const day = ensureDay(date);
    day.firstTimeDownloads += valueFromRow(row, [
      'first time downloads',
      'first time installs',
      'installations',
      'app installations',
    ]);
    day.redownloads += valueFromRow(row, ['redownloads']);
    day.updates += valueFromRow(row, ['updates', 'app updates']);
    day.activeUsers += valueFromRow(row, ['active devices', 'active users']);
    day.sessions += valueFromRow(row, ['sessions', 'app sessions']);
  }

  for (const { row, fallbackDate } of downloadsDaily) {
    const date = dateFromRow(row) || fallbackDate;
    if (!date) continue;
    const day = ensureDay(date);
    const ftd = valueFromRow(row, ['first time downloads', 'first-time downloads']);
    const redl = valueFromRow(row, ['redownloads']);
    const upd = valueFromRow(row, ['updates']);
    if (ftd && day.firstTimeDownloads === 0) day.firstTimeDownloads = ftd;
    if (redl && day.redownloads === 0) day.redownloads = redl;
    if (upd && day.updates === 0) day.updates = upd;
  }

  for (const { row, fallbackDate } of engagementDaily) {
    const date = dateFromRow(row) || fallbackDate;
    if (!date) continue;
    const day = ensureDay(date);
    day.impressions += valueFromRow(row, ['impressions', 'total impressions']);
    day.productPageViews += valueFromRow(row, ['page views', 'product page views']);
  }

  const monthlyMap = new Map();
  for (const { row, fallbackDate } of usageMonthly) {
    const date = dateFromRow(row) || fallbackDate;
    if (!date) continue;
    const month = date.slice(0, 7);
    const current = monthlyMap.get(month) || {
      month,
      appleInstalls: 0,
      appleActiveUsers: 0,
      appleSessions: 0,
    };
    current.appleInstalls += valueFromRow(row, [
      'installations',
      'app installations',
      'first time installs',
    ]);
    current.appleActiveUsers += valueFromRow(row, ['active devices', 'active users']);
    current.appleSessions += valueFromRow(row, ['sessions', 'app sessions']);
    monthlyMap.set(month, current);
  }

  return {
    status: 'connected',
    monthly: [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
    summary28d: summarizeApple28Days(dailyMap),
  };
}

async function fetchAppleAnalytics() {
  const token = getAppleToken();
  if (!token) {
    return { configured: false, status: 'not-configured', monthly: [], summary28d: null, appId: null };
  }

  try {
    const appId = await resolveAppId(token);
    if (!appId) {
      return { configured: true, status: 'app-not-found', monthly: [], summary28d: null, appId: null };
    }

    // Fetch ongoing request for recent data
    let ongoingRequest = await getOngoingRequest(token, appId);
    if (!ongoingRequest && process.env.APPLE_CREATE_ANALYTICS_REQUEST === 'true') {
      ongoingRequest = (await createOngoingRequest(token, appId)).data;
    }

    // Fetch existing ONCE reports for historical data
    const onceReports = await getOnceReports(token, appId);

    // Check if we need to create historical reports
    const now = new Date();
    const appLaunchDate = new Date(process.env.APPLE_LAUNCH_DATE || '2024-03-01');
    const monthsToCover = Math.floor((now - appLaunchDate) / (30 * 24 * 60 * 60 * 1000));
    
    let dailyMap = new Map();
    let monthlyMap = new Map();
    let reportsProcessed = 0;

    // Process ONGOING report for recent data
    if (ongoingRequest) {
      try {
        const ongoingData = await downloadReports(token, ongoingRequest.id);
        if (ongoingData.status === 'connected' && ongoingData.summary28d) {
          for (const day of ongoingData.summary28d.daily) {
            dailyMap.set(day.date, day);
          }
        }
        if (ongoingData.status === 'connected') {
          for (const month of ongoingData.monthly) {
            monthlyMap.set(month.month, month);
          }
        }
        reportsProcessed += 1;
      } catch (err) {
        console.warn('Failed to process ongoing report:', err.message);
      }
    }

    // Process ONCE reports for historical data
    for (const onceReport of onceReports) {
      try {
        const onceData = await downloadReports(token, onceReport.id);
        if (onceData.status === 'connected' && onceData.summary28d) {
          for (const day of onceData.summary28d.daily) {
            if (!dailyMap.has(day.date)) {
              dailyMap.set(day.date, day);
            }
          }
        }
        if (onceData.status === 'connected') {
          for (const month of onceData.monthly) {
            if (!monthlyMap.has(month.month)) {
              monthlyMap.set(month.month, month);
            }
          }
        }
        reportsProcessed += 1;
      } catch (err) {
        console.warn('Failed to process ONCE report:', err.message);
      }
    }

    // If no historical reports exist and auto-create is enabled, create them
    if (onceReports.length === 0 && process.env.APPLE_AUTO_CREATE_HISTORICAL === 'true') {
      const createdReports = [];
      for (let i = 0; i < Math.min(monthsToCover, 12); i++) {
        const monthStart = new Date(now.getFullYear(), now.getMonth() - i - 1, 1);
        const monthEnd = new Date(now.getFullYear(), now.getMonth() - i, 0);
        const startDate = monthStart.toISOString().slice(0, 10);
        const endDate = monthEnd.toISOString().slice(0, 10);
        
        try {
          const created = await createOnceReport(token, appId, startDate, endDate);
          createdReports.push(created.data);
        } catch (err) {
          console.warn(`Failed to create report for ${startDate} - ${endDate}:`, err.message);
        }
      }
      
      if (createdReports.length > 0) {
        return {
          configured: true,
          status: 'historical-reports-created',
          monthly: [],
          summary28d: null,
          appId,
          requestId: ongoingRequest?.id,
          createdReportsCount: createdReports.length,
          message: `Created ${createdReports.length} historical reports. Please wait 24-48 hours for data to populate.`,
        };
      }
    }

    // Build summary from combined data
    const allDaily = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));
    const allMonthly = [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month));

    const summary28d = allDaily.length > 0 ? summarizeApple28Days(dailyMap) : null;

    return {
      configured: true,
      status: allDaily.length > 0 || allMonthly.length > 0 ? 'connected' : 'no-data',
      monthly: allMonthly,
      summary28d,
      appId,
      requestId: ongoingRequest?.id,
      onceReportsCount: onceReports.length,
      ongoingReportExists: !!ongoingRequest,
    };
  } catch (error) {
    return {
      configured: true,
      status: 'error',
      monthly: [],
      summary28d: null,
      appId: null,
      error: error.message,
    };
  }
}

module.exports = { fetchAppleAnalytics, summarizeApple28Days };
