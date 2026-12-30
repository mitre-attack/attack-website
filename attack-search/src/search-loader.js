function isMissingSearchIndexError(error) {
  // A transport failure (status 0) must not turn a partial download into a valid cached index.
  return error?.status === 404;
}

async function loadSearchDocuments(baseUrl, searchFilePaths, getJSON, requests = new Map()) {
  const settled = await Promise.all(searchFilePaths.map(async (filename) => {
    const url = `${baseUrl}${filename}`;

    try {
      // A retry can reuse the successful and still pending requests from this download.
      if (!requests.has(url)) requests.set(url, getJSON(url));
      return {
        documents: await requests.get(url),
        filename,
        loaded: true,
      };
    } catch (error) {
      if (isMissingSearchIndexError(error)) {
        console.debug(`Skipping missing search index file: ${filename}`);
        return { documents: [], filename, loaded: false };
      }
      requests.delete(url);
      throw error;
    }
  }));

  const loadedFiles = settled.filter((result) => result.loaded);
  if (loadedFiles.length === 0) {
    throw new Error('No search index files loaded.');
  }

  return loadedFiles.reduce((acc, result) => acc.concat(result.documents), []);
}

module.exports = {
  loadSearchDocuments,
};
