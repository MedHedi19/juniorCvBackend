const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const readline = require('readline');
const mongoose = require('mongoose');
const { EJSON } = require('bson');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

function parseArgs(argv) {
  const args = { dir: null, drop: false, dbName: null, latest: false };
  for (const arg of argv) {
    if (arg === '--drop') args.drop = true;
    else if (arg === '--latest') args.latest = true;
    else if (arg.startsWith('--db=')) args.dbName = arg.slice('--db='.length);
    else if (!arg.startsWith('--')) args.dir = arg;
  }
  return args;
}

function resolveBackupDir(args) {
  if (args.dir) {
    return path.resolve(process.cwd(), args.dir);
  }
  if (!args.latest) {
    throw new Error(
      'Usage: node scripts/restoreDatabase.js <backup-dir> [--drop] [--db=<targetDb>]  OR  --latest'
    );
  }
  const backupsRoot = path.resolve(__dirname, '../backups');
  if (!fs.existsSync(backupsRoot)) {
    throw new Error(`No backups directory found at ${backupsRoot}`);
  }
  const dirs = fs
    .readdirSync(backupsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('backup-'))
    .map((entry) => entry.name)
    .sort()
    .reverse();

  if (dirs.length === 0) {
    throw new Error(`No backup-* directories found in ${backupsRoot}`);
  }
  return path.join(backupsRoot, dirs[0]);
}

async function restoreCollection(db, backupDir, colMeta, dropExisting) {
  const collection = db.collection(colMeta.name);

  if (dropExisting) {
    try {
      await collection.drop();
    } catch (err) {
      if (err.codeName !== 'NamespaceNotFound') throw err;
    }
  } else {
    const existingCount = await collection.estimatedDocumentCount();
    if (existingCount > 0) {
      throw new Error(
        `Collection "${colMeta.name}" already contains ${existingCount} documents. Re-run with --drop to replace existing data, or --db=<otherDb> to restore into a separate database.`
      );
    }
  }

  const filePath = path.join(backupDir, colMeta.file);
  const gunzip = zlib.createGunzip();
  const stream = fs.createReadStream(filePath).pipe(gunzip);
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  const BATCH_SIZE = 500;
  let batch = [];
  let inserted = 0;

  for await (const line of rl) {
    if (!line.trim()) continue;
    batch.push(EJSON.parse(line, { relaxed: false }));
    if (batch.length >= BATCH_SIZE) {
      await collection.insertMany(batch, { ordered: true });
      inserted += batch.length;
      batch = [];
    }
  }

  if (batch.length > 0) {
    await collection.insertMany(batch, { ordered: true });
    inserted += batch.length;
  }

  const customIndexes = (colMeta.indexes || []).filter((idx) => idx.name !== '_id_');
  for (const idx of customIndexes) {
    const { key, v, ns, ...options } = idx;
    await collection.createIndex(key, options);
  }

  return inserted;
}

async function runRestore() {
  const args = parseArgs(process.argv.slice(2));
  const backupDir = resolveBackupDir(args);
  const manifestPath = path.join(backupDir, 'manifest.json');

  if (!fs.existsSync(manifestPath)) {
    throw new Error(`manifest.json not found in ${backupDir}`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set in juniorCvBackend/.env');
  }

  console.log(`Restoring from: ${backupDir}`);
  console.log(`Backup created: ${manifest.createdAt} (source DB: ${manifest.database})`);

  await mongoose.connect(uri, args.dbName ? { dbName: args.dbName } : {});

  try {
    const db = mongoose.connection.db;
    console.log(`Target database: ${db.databaseName}\n`);

    let totalRestored = 0;
    for (const colMeta of manifest.collections) {
      const count = await restoreCollection(db, backupDir, colMeta, args.drop);
      totalRestored += count;
      console.log(`  [OK] ${colMeta.name}: restored ${count} docs`);
    }

    console.log(`\nRestore complete: ${totalRestored} total documents.`);
  } finally {
    await mongoose.disconnect();
  }
}

runRestore().catch((err) => {
  console.error('Restore failed:', err.message || err);
  process.exit(1);
});
