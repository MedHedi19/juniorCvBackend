const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');
const mongoose = require('mongoose');
const { EJSON } = require('bson');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

function formatTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-') + '_' + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('-');
}

function parseOutDir() {
  const outArg = process.argv.find((arg) => arg.startsWith('--out='));
  if (outArg) {
    return path.resolve(process.cwd(), outArg.slice('--out='.length));
  }
  return path.resolve(__dirname, '../backups', `backup-${formatTimestamp()}`);
}

async function exportCollection(db, collectionInfo, outDir) {
  const name = collectionInfo.name;
  const collection = db.collection(name);
  const indexes = await collection.indexes();

  const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileName = `${safeName}.ejson.gz`;
  const filePath = path.join(outDir, fileName);

  const cursor = collection.find({}).batchSize(500);
  let documentCount = 0;

  async function* generateLines() {
    for await (const doc of cursor) {
      documentCount += 1;
      yield `${EJSON.stringify(doc, { relaxed: false })}\n`;
    }
  }

  await pipeline(
    Readable.from(generateLines()),
    zlib.createGzip({ level: zlib.constants.Z_BEST_SPEED }),
    fs.createWriteStream(filePath)
  );

  const { size } = fs.statSync(filePath);
  return {
    name,
    type: collectionInfo.type || 'collection',
    file: fileName,
    documentCount,
    compressedBytes: size,
    indexes,
  };
}

async function runBackup() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set in juniorCvBackend/.env');
  }

  const outDir = parseOutDir();

  console.log('Connecting to MongoDB...');
  await mongoose.connect(uri);

  fs.mkdirSync(outDir, { recursive: true });

  try {
    const db = mongoose.connection.db;
    const dbName = db.databaseName;
    console.log(`Connected to database: ${dbName}`);
    console.log(`Backup directory: ${outDir}\n`);

    const allCollections = await db.listCollections({}, { nameOnly: false }).toArray();
    const collections = allCollections
      .filter((col) => !col.name.startsWith('system.') && col.type !== 'view')
      .sort((a, b) => a.name.localeCompare(b.name));

    const manifestCollections = [];
    let totalDocuments = 0;
    let totalBytes = 0;

    for (const colInfo of collections) {
      const result = await exportCollection(db, colInfo, outDir);
      manifestCollections.push(result);
      totalDocuments += result.documentCount;
      totalBytes += result.compressedBytes;
      console.log(
        `  [OK] ${result.name}: ${result.documentCount} docs (${(result.compressedBytes / 1024).toFixed(1)} KB)`
      );
    }

    const manifest = {
      format: 'ndjson-ejson-gzip-v1',
      createdAt: new Date().toISOString(),
      database: dbName,
      collectionCount: manifestCollections.length,
      totalDocuments,
      totalCompressedBytes: totalBytes,
      collections: manifestCollections,
    };

    fs.writeFileSync(
      path.join(outDir, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf8'
    );

    console.log(
      `\nBackup complete: ${manifest.collectionCount} collections, ${totalDocuments} documents, ${(totalBytes / 1024).toFixed(1)} KB compressed.`
    );
    console.log(`Saved to: ${outDir}`);
  } finally {
    await mongoose.disconnect();
  }
}

runBackup().catch((err) => {
  console.error('Backup failed:', err);
  process.exit(1);
});
