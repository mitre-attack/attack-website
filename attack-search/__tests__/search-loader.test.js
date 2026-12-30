const { loadSearchDocuments } = require('../src/search-loader');

describe('search loader', () => {
  test('skips missing optional search files and returns loaded documents', async () => {
    const getJSON = jest.fn((url) => {
      if (url.endsWith('misc.json')) return Promise.reject({ status: 404 });
      return Promise.resolve([{ id: url, title: 'Loaded' }]);
    });

    const documents = await loadSearchDocuments('/search/', ['techniques.json', 'misc.json'], getJSON);

    expect(documents).toEqual([{ id: '/search/techniques.json', title: 'Loaded' }]);
  });

  test('fails when every optional search file is missing', async () => {
    const getJSON = jest.fn(() => Promise.reject({ status: 404 }));

    await expect(loadSearchDocuments('/search/', ['misc.json'], getJSON)).rejects.toThrow('No search index files');
  });

  test('rejects a partial download when a connection drops', async () => {
    const getJSON = jest.fn().mockResolvedValueOnce([{ id: 1 }]).mockRejectedValueOnce({ status: 0 });

    await expect(loadSearchDocuments('/search/', ['techniques.json', 'misc.json'], getJSON))
      .rejects.toEqual({ status: 0 });
  });

  test('retry reuses in-flight and completed files, restoring the original order', async () => {
    const requests = new Map();
    const paths = ['techniques.json', 'software.json', 'groups.json'];
    let finish;
    const getJSON = jest.fn()
      .mockResolvedValueOnce([{ id: 1 }])
      .mockRejectedValueOnce({ status: 0 })
      .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce([{ id: 2 }]);
    await expect(loadSearchDocuments('/search/', paths, getJSON, requests)).rejects.toEqual({ status: 0 });

    const retry = loadSearchDocuments('/search/', paths, getJSON, requests);
    expect(getJSON).toHaveBeenCalledTimes(4);
    expect(getJSON).toHaveBeenLastCalledWith('/search/software.json');
    finish([{ id: 3 }]);
    await expect(retry).resolves.toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
  });

  test('fails malformed existing search files', async () => {
    const getJSON = jest.fn(() => Promise.reject(new SyntaxError('Unexpected token')));

    await expect(loadSearchDocuments('/search/', ['techniques.json'], getJSON)).rejects.toThrow('Unexpected token');
  });
});
