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
