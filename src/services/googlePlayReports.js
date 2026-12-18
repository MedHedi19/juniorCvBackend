const { GoogleAuth } = require('google-auth-library');

const REPORT_BUCKET = process.env.GOOGLE_PLAY_BUCKET;
const REPORT_PREFIX = process.env.GOOGLE_PLAY_REPORT_PREFIX;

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
    names.some((name) => candidate === name || candidate.includes(name)),
  );

  if (!key) return 0;
  const value = Number(String(row[key]).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(value) ? value : 0;
}

function monthFromRow(row, fallback) {
  const dateKey = Object.keys(row).find((key) => key === 'date' || key.includes('date'));
  const dateValue = dateKey ? row[dateKey] : fallback;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toISOString().slice(0, 7);
}

function decodeReport(buffer) {
  // Google Play reports may be UTF-16LE and can include a BOM.
  if (buffer.length > 1 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.toString('utf16le');
  }
  return buffer.toString('utf8');
}

async function getStorageClient() {
  const inlineCredentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!inlineCredentials || !REPORT_BUCKET || !REPORT_PREFIX) return null;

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

async function fetchPlayInstallStats() {
  const client = await getStorageClient();
  if (!client) {
    return { configured: false, monthly: [], lastImportedAt: null };
  }

  const tokenResponse = await client.getAccessToken();
  const accessToken = typeof tokenResponse === 'string' ? tokenResponse : tokenResponse.token;
  if (!accessToken) throw new Error('Google Play service account did not return an access token');

  const listUrl = new URL(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(REPORT_BUCKET)}/o`);
  listUrl.searchParams.set('prefix', REPORT_PREFIX);
  listUrl.searchParams.set('maxResults', '1000');

  const listResponse = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listResponse.ok) {
    throw new Error(`Google Play report listing failed (${listResponse.status})`);
  }

  const list = await listResponse.json();
  const objects = (list.items || []).filter((item) => /\.csv$/i.test(item.name));
  const monthly = new Map();

  for (const object of objects) {
    const reportResponse = await fetch(
      `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(REPORT_BUCKET)}/o/${encodeURIComponent(object.name)}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!reportResponse.ok) continue;

    const rows = parseCsv(decodeReport(Buffer.from(await reportResponse.arrayBuffer())));
    const fallbackMonth = object.name.match(/(20\d{2})(\d{2})/)?.slice(1).join('-') || 'unknown';

    for (const row of rows) {
      const month = monthFromRow(row, fallbackMonth);
      const current = monthly.get(month) || { month, installs: 0, uninstalls: 0 };
      current.installs += numberFromRow(row, ['daily device installs', 'daily user installs', 'new installs']);
      current.uninstalls += numberFromRow(row, ['daily device uninstalls', 'daily user uninstalls', 'uninstalls']);
      monthly.set(month, current);
    }
  }

  return {
    configured: true,
    monthly: [...monthly.values()].filter((item) => item.month !== 'unknown').sort((a, b) => a.month.localeCompare(b.month)),
    lastImportedAt: new Date().toISOString(),
  };
}

module.exports = { fetchPlayInstallStats };
