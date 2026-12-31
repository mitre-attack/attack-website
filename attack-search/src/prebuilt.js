const AttackIndex = require('./attack-index');
const bucket = require('./bucket');

// FlexSearch uses UTF-16 code-unit order for contextual keys, independent of the user's locale.
function compareTokens(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

async function loadCatalog(base, filename) {
  async function read(file) {
    const response = await fetch(`${base}search/parts/${file}`, { cache: 'force-cache' });
    if (!response.ok) throw new Error(`Search data unavailable (HTTP ${response.status})`);
    return response.json();
  }

  const { docs, titles, files } = await read(filename);
  const byId = new Map(docs.map((doc) => [doc.id, doc]));
  const index = new AttackIndex();
  await Promise.all(titles.map(([key, rows]) => index.import(key, JSON.stringify(rows))));
  const cache = new Map();

  function get(name) {
    if (!cache.has(name)) {
      const request = read(files[name]).catch((error) => {
        cache.delete(name);
        throw error;
      });
      cache.set(name, request);
      if (cache.size > 64) cache.delete(cache.keys().next().value);
    }
    return cache.get(name);
  }

  async function find(query) {
    const results = await index.search(query, ['title'], docs.length);
    const matches = (results[0]?.result || []).map((id) => byId.get(id));
    const exact = /^([a-z]+\d+(?:\.\d+)?|\d{4})$/i.test(query);
    const normalized = query.toUpperCase();
    const early = exact ? docs.filter((doc) => doc.attackId && (doc.attackId === normalized
      || (/^\d{4}$/.test(normalized) && doc.attackId.replace(/^[A-Z]+/, '') === normalized))) : matches;

    async function complete() {
      // FlexSearch stores bidirectional pairs under the lexically larger token.
      // Import only the rows used by this query into an isolated index.
      const content = new AttackIndex();
      const words = content.index.index.get('content').encoder.encode(query, false);
      const pairs = words.slice(1).map((word, i) => [word, words[i]].sort(compareTokens)[1]);
      const key = pairs.length ? 'content.1.ctx' : 'content.1.map';
      const wanted = new Set(pairs.length ? pairs : words);
      const names = new Set([...wanted].map((word) => bucket(key, word)));
      const [parts, refs] = await Promise.all([
        Promise.all([...names].filter((name) => files[name]).map(get)),
        exact ? get(`refs-${bucket.reference(query)}`) : null,
      ]);
      const rows = parts.flat().filter(([word]) => wanted.has(word));
      await content.import(key, JSON.stringify(rows));
      const hits = await content.search(query, ['content'], docs.length);
      const ids = new Set([...matches.map((doc) => doc.id), ...(hits[0]?.result || [])]);
      return [...ids].map((id) => (refs
        ? { ...byId.get(id), content: (refs[id] || []).join(' ') } : byId.get(id)));
    }
    return { early, complete };
  }

  return { find, preview: (id) => get(`doc-${id}`) };
}

module.exports = loadCatalog;
