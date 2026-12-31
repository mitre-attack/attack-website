const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const AttackIndex = require('../src/attack-index');
const bucket = require('../src/bucket');

async function buildIndex(directory, documents) {
  const index = new AttackIndex();
  const files = {};
  const titles = [];
  const refs = Array.from({ length: 64 }, () => ({}));
  const output = path.join(directory, 'parts');
  fs.mkdirSync(output, { recursive: true });

  function write(name, data) {
    const body = JSON.stringify(data);
    const hash = createHash('sha256').update(body).digest('hex').slice(0, 24);
    const filename = name + '-' + hash + '.json';
    fs.writeFileSync(path.join(output, filename), body);
    return filename;
  }

  // Synchronous insertion preserves posting order (and file hashes) for equal scores.
  const docs = documents.map((doc) => {
    if (!Number.isSafeInteger(doc.id) || doc.id < 0) throw new Error('Invalid search document ID');
    index.index.add(doc);
    const { content, ...metadata } = doc;
    files['doc-' + doc.id] = write('doc-' + doc.id, doc);
    // Keep the service's ID boundary rules. Parents and sub-techniques share a bucket.
    const mentions = content.match(/(?<![A-Z0-9.])[A-Z]+\d+(?:\.\d+)?(?=$|[^A-Z0-9.]|\.(?!\d))/gi) || [];
    for (const id of new Set(mentions)) {
      const group = refs[bucket.reference(id)];
      group[doc.id] ||= [];
      group[doc.id].push(id);
    }
    return metadata;
  });
  refs.forEach((group, i) => { files['refs-' + i] = write('refs-' + i, group); });

  await index.index.export((key, data) => {
    if (!data) return;
    if (key.startsWith('title.')) titles.push([key, JSON.parse(data)]);
    if (!key.startsWith('content.')) return;
    const bins = new Map();
    for (const row of JSON.parse(data)) {
      const name = bucket(key, row[0]);
      if (!bins.has(name)) bins.set(name, []);
      bins.get(name).push(row);
    }
    for (const [name, rows] of bins) files[name] = write(name, rows);
  });
  return write('catalog', { docs, titles, files });
}

if (require.main === module) {
  const { searchFilePaths } = require('../src/settings');
  const groups = JSON.parse(fs.readFileSync(0, 'utf8'));
  const documents = searchFilePaths.flatMap(file => groups[path.basename(file, '.json')] || []);
  // The site generator sets the working directory to the generated search folder.
  buildIndex('.', documents)
    .then(filename => process.stdout.write(filename))
    .catch((error) => {
      console.error('Failed to build search partitions', error);
      process.exitCode = 1;
    });
}
module.exports = buildIndex;
