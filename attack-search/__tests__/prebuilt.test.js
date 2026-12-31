const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const build = require('../scripts/build-index.cjs');
const load = require('../src/prebuilt');
const AttackIndex = require('../src/attack-index');

const docs = [
  { id: 0, attackId: 'T1059', title: 'Command T1059', content: 'Windows PowerShell' },
  { id: 1, attackId: 'T1059.001', title: 'PowerShell', content: 'Uses T1059.001.' },
  { id: 2, title: 'Other', content: 'Windows alpha beta gamma delta PowerShell T1059.' },
];
let directory;
let filename;
let catalog;

beforeAll(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'search-index-'));
  filename = await build(directory, docs);
});
afterAll(() => fs.rmSync(directory, { recursive: true }));
beforeEach(async () => {
  global.fetch = jest.fn(async (url) => {
    expect(url).toMatch(/^\/versions\/20\/search\/parts\//);
    const data = fs.readFileSync(path.join(directory, 'parts', path.basename(url)));
    return { ok: true, json: () => JSON.parse(data) };
  });
  catalog = await load('/versions/20/', filename);
});
afterEach(() => { delete global.fetch; });

test('the same input produces the same catalog and partition URLs', async () => {
  expect(await build(directory, docs)).toBe(filename);
});

test.each(['windows', 'windows powershell', 'powershell', 'T1059', 'T1059.001', 'missing'])(
  'prebuilt matching agrees with a complete index for %s', async (query) => {
    const index = new AttackIndex();
    await index.addBulk(docs);
    const results = await index.search(query, ['title', 'content'], docs.length);
    const { complete } = await catalog.find(query);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const hits = await complete();
    expect(hits.map(doc => doc.id)).toEqual([...new Set(results.flatMap(hit => hit.result))]);
    expect(global.fetch.mock.calls.some(([url]) => url.includes('/doc-'))).toBe(false);
  },
);

test('direct IDs are available before the full search and reference buckets preserve sub-techniques', async () => {
  const { early, complete } = await catalog.find('T1059');
  expect(early.map(doc => doc.id)).toEqual([0]);
  expect((await complete()).find(doc => doc.id === 1).content).toContain('T1059.001');
});

test('failed previews are retryable and concurrent reads share a request', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 503 });
  await expect(catalog.preview(0)).rejects.toThrow('503');
  const results = await Promise.all([catalog.preview(0), catalog.preview(0)]);
  expect(results).toEqual([docs[0], docs[0]]);
  expect(global.fetch).toHaveBeenCalledTimes(3);
});

test('rejects document IDs that cannot be used in a generated filename', async () => {
  await expect(build(directory, [{ ...docs[0], id: '../other' }])).rejects.toThrow('Invalid search document ID');
});

test('a release changes affected URLs while retaining unchanged previews', async () => {
  const updated = docs.map(doc => (doc.id === 0 ? { ...doc, content: 'replacement text' } : doc));
  const next = await build(directory, updated);
  const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'parts', name)));
  const previous = read(filename);
  const current = read(next);
  expect(next).not.toBe(filename);
  expect(current.files['doc-0']).not.toBe(previous.files['doc-0']);
  expect(current.files['doc-1']).toBe(previous.files['doc-1']);
  const fresh = await load('/versions/20/', next);
  expect((await fresh.preview(0)).content).toBe('replacement text');
  expect((await catalog.preview(0)).content).toBe(docs[0].content);
  expect(await (await fresh.find('windows')).complete()).toEqual([expect.objectContaining({ id: 2 })]);
});

test('the generator writes only in the build working directory and reports failures', () => {
  const { spawnSync } = require('node:child_process');
  const script = require.resolve('../scripts/build-index.cjs');
  const run = documents => spawnSync(process.execPath, [script, 'ignored-output'], {
    cwd: directory,
    input: JSON.stringify({ techniques: documents }),
    encoding: 'utf8',
  });
  const success = run(docs);
  expect(success.status).toBe(0);
  expect(success.stdout).toBe(filename);
  expect(fs.existsSync(path.join(directory, 'ignored-output'))).toBe(false);
  const failure = run([{ ...docs[0], id: -1 }]);
  expect(failure.status).toBe(1);
  expect(failure.stderr).toContain('Invalid search document ID');
});
