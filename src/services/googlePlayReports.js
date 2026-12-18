const { GoogleAuth } = require('google-auth-library');

const REPORT_BUCKET = process.env.GOOGLE_PLAY_BUCKET;
const INSTALLS_PREFIX = process.env.GOOGLE_PLAY_REPORT_PREFIX || 'stats/installs/';
const STORE_PERF_PREFIX =
  process.env.GOOGLE_PLAY_STORE_PERF_PREFIX || 'stats/store_performance/';

function parseCsvLine(line) {
  const values = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];

    if (char === '"' && quoted && next === '"') {
      value += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      values.push(value);
      value = '';
    } else {
      value += char;
    }
  }

  values.push(value);
  return values;
}

function parseCsv(text) {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');

  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]).map((header) => header.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    return headers.reduce((row, header, index) => {
      row[header] = values[index] ?? '';
      return row;
    }, {});
  });
}

function numberFromRow(row, names) {
  const key = Object.keys(row).find((candidate) =>
    names.some((name) => candidate === name || candidate.includes(name))
  );

  if (!key) return 0;
  const value = Number(String(row[key]).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(value) ? value : 0;
}

function dateFromRow(row) {
  const dateKey = Object.keys(row).find((key) => key === 'date' || key.includes('date'));
  if (!dateKey || !row[dateKey]) return null;
  const parsed = new Date(row[dateKey]);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function decodeReport(buffer) {
  if (buffer.length > 1 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.toString('utf16le');
  }
  return buffer.toString('utf8');
}

async function getStorageClient() {
  const inlineCredentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!inlineCredentials || !REPORT_BUCKET) return null;

  let credentials;
  try {
    credentials = JSON.parse(inlineCredentials);
    if (credentials.private_key) {
      credentials.private_key = credentials.private_key.replace(/\\n/g, '\n');
    }
  } catch (error) {
    throw new Error(`GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON: ${error.message}`);
  }

  const auth = new GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/devstorage.read_only'],
  });
  return auth.getClient();
}

async function listCsvObjects(accessToken, prefix) {
  const listUrl = new URL(
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(REPORT_BUCKET)}/o`
  );
  listUrl.searchParams.set('prefix', prefix);
  listUrl.searchParams.set('maxResults', '1000');

  const listResponse = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listResponse.ok) {
    throw new Error(`Google Play report listing failed (${listResponse.status})`);
  }

  const list = await listResponse.json();
  const csvs = (list.items || []).filter((item) => /\.csv$/i.test(item.name));
  // Prefer _overview.csv to avoid double-counting dimension breakdowns (country/device/os)
  const overviews = csvs.filter((item) => /overview\.csv$/i.test(item.name));
  return overviews.length > 0 ? overviews : csvs;
}

async function fetchCsvRows(accessToken, objectName) {
  const reportResponse = await fetch(
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(REPORT_BUCKET)}/o/${encodeURIComponent(objectName)}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!reportResponse.ok) return [];
  return parseCsv(decodeReport(Buffer.from(await reportResponse.arrayBuffer())));
}

function pctChange(current, previous) {
  if (!previous) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

function summarizePlay28Days(dailyEntries) {
  const sorted = [...dailyEntries].sort((a, b) => a.date.localeCompare(b.date));
  const recent28 = sorted.slice(-28);
  const prev28 = sorted.slice(-56, -28);

  const sum = (arr, field) => arr.reduce((acc, item) => acc + (item[field] || 0), 0);
  const latestActive = recent28.at(-1)?.activeDevices || 0;
  const prevActive = prev28.at(-1)?.activeDevices || 0;

  const impressions = sum(recent28, 'impressions');
  const prevImpressions = sum(prev28, 'impressions');
  const acquisitions = sum(recent28, 'acquisitions');
  const prevAcquisitions = sum(prev28, 'acquisitions');
  const installs = sum(recent28, 'installs');
  const prevInstalls = sum(prev28, 'installs');
  const updates = sum(recent28, 'updates');
  const prevUpdates = sum(prev28, 'updates');

  return {
    impressions,
    impressionsChangePct: pctChange(impressions, prevImpressions),
    acquisitions: acquisitions || installs,
    acquisitionsChangePct: pctChange(acquisitions || installs, prevAcquisitions || prevInstalls),
    installs,
    installsChangePct: pctChange(installs, prevInstalls),
    activeDevices: latestActive,
    activeDevicesChangePct: pctChange(latestActive, prevActive),
    updates,
    updatesChangePct: pctChange(updates, prevUpdates),
    conversionRate:
      impressions > 0 ? Number((((acquisitions || installs) / impressions) * 100).toFixed(1)) : 0,
    daily: recent28,
  };
}

async function fetchPlayInstallStats() {
  const client = await getStorageClient();
  if (!client) {
    return { configured: false, monthly: [], summary28d: null, lastImportedAt: null };
  }

  const tokenResponse = await client.getAccessToken();
  const accessToken = typeof tokenResponse === 'string' ? tokenResponse : tokenResponse.token;
  if (!accessToken) throw new Error('Google Play service account did not return an access token');

  const [installObjects, storeObjects] = await Promise.all([
    listCsvObjects(accessToken, INSTALLS_PREFIX),
    listCsvObjects(accessToken, STORE_PERF_PREFIX).catch(() => []),
  ]);

  const dailyMap = new Map();
  const ensureDay = (date) => {
    const existing = dailyMap.get(date) || {
      date,
      installs: 0,
      uninstalls: 0,
      updates: 0,
      activeDevices: 0,
      impressions: 0,
      acquisitions: 0,
    };
    dailyMap.set(date, existing);
    return existing;
  };

  for (const object of installObjects) {
    const rows = await fetchCsvRows(accessToken, object.name);
    for (const row of rows) {
      const date = dateFromRow(row);
      if (!date) continue;
      const entry = ensureDay(date);
      entry.installs += numberFromRow(row, [
        'daily device installs',
        'daily user installs',
        'install events',
        'new installs',
      ]);
      entry.uninstalls += numberFromRow(row, [
        'daily device uninstalls',
        'daily user uninstalls',
        'uninstall events',
        'uninstalls',
      ]);
      entry.updates += numberFromRow(row, [
        'daily device upgrades',
        'update events',
        'updates',
      ]);
      const active = numberFromRow(row, ['active device installs', 'active devices']);
      if (active > entry.activeDevices) entry.activeDevices = active;
    }
  }

  for (const object of storeObjects) {
    const rows = await fetchCsvRows(accessToken, object.name);
    for (const row of rows) {
      const date = dateFromRow(row);
      if (!date) continue;
      const entry = ensureDay(date);
      entry.impressions += numberFromRow(row, [
        'store listing visitors',
        'impressions',
        'device impressions',
      ]);
      entry.acquisitions += numberFromRow(row, [
        'store listing acquisitions',
        'acquisitions',
      ]);
    }
  }

  const monthlyMap = new Map();
  for (const day of dailyMap.values()) {
    const month = day.date.slice(0, 7);
    const current = monthlyMap.get(month) || {
      month,
      installs: 0,
      uninstalls: 0,
      updates: 0,
      activeDevices: 0,
      impressions: 0,
      acquisitions: 0,
    };
    current.installs += day.installs;
    current.uninstalls += day.uninstalls;
    current.updates += day.updates;
    current.impressions += day.impressions;
    current.acquisitions += day.acquisitions;
    if (day.activeDevices > current.activeDevices) current.activeDevices = day.activeDevices;
    monthlyMap.set(month, current);
  }

  return {
    configured: true,
    monthly: [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
    summary28d: summarizePlay28Days(dailyMap.values()),
    lastImportedAt: new Date().toISOString(),
  };
}

module.exports = { fetchPlayInstallStats, summarizePlay28Days };
