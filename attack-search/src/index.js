// Require necessary libraries
const $ = require('jquery');

/**
 * It is important that the `.js` file extension be included for local imports, otherwise webpack won't be able to
 * resolve it. i.e., webpack will throw an error like the following:
 *
 * ERROR in ./src/search.js 12:0-20
 * Module not found: Error: Can't resolve './settings' in '/foo/bar/attack-website/attack-search/src'
 */

// Import required modules with the correct file extension
const {
  baseURL,
  searchCacheCompatibilityVersion,
  searchCacheSchemaVersion,
  searchFilePaths,
} = require('./settings.js');
const Debouncer = require('./debouncer.js');
const SearchService = require('./search-service.js');
const { loadSearchDocuments } = require('./search-loader.js');

// Import required components
const {
  searchBody,
  searchResultsFooter,
  searchOverlay,
  searchInput,
  searchParsingIcon,
  searchButton,
  searchIcon,
  closeButton,
} = require('./components.js');

const searchCacheVersion = `${searchCacheSchemaVersion}-${searchCacheCompatibilityVersion}`;
const searchCacheKey = `saved_uuid_search_schema_${searchCacheVersion}`;
let searchService;
let searchReady;
let inputVersion = 0;

// Put the search controls into their unavailable state and explain why on hover.
function markSearchUnavailable(reason) {
  searchResultsFooter.text(reason);
  searchBody.show();
  $('#search-filters :input').prop('disabled', true);
  searchInput.prop('disabled', true);
  searchButton.prop('disabled', true);
  searchIcon.removeClass('search-icon');
  searchIcon.addClass('error-icon');
  searchButton.prop('title', reason);
}

// Remove a failed cached index so the next page load rebuilds it instead of retrying
// the same restore path. Cache cleanup is best-effort and must not mask the original
// initialization failure or prevent the unavailable UI state from being shown.
async function invalidateSearchCache() {
  try {
    localStorage.removeItem(searchCacheKey);
  } catch (error) {
    console.error('Failed to remove the search cache marker:', error);
  }

  try {
    await searchService.db.indexeddb.delete();
  } catch (error) {
    console.error('Failed to delete the cached search index:', error);
  }
}

const SEARCH_INDEX_FAILED_MESSAGE = 'The search index could not be built. Reload the page to try again.';

// Start once on the first open. Create the service before fetching documents so filter
// selections made while the index is loading also apply to the first query.
async function initializeSearchService() {
  if (!('indexedDB' in window)) {
    markSearchUnavailable('Search requires a browser with IndexedDB support.');
    return null;
  }

  searchParsingIcon.show();
  let restoring = false;
  try {
    const cachedBuildId = `${build_uuid}-search-${searchCacheVersion}`;
    restoring = localStorage.getItem(searchCacheKey) === cachedBuildId;
    searchService = new SearchService('search-results', cachedBuildId);
    searchService.clearSession();

    const documents = restoring ? null : await loadSearchDocuments(`${baseURL}/search/`, searchFilePaths, $.getJSON);
    await searchService.initializeAsync(documents);
    if (!restoring) {
      localStorage.setItem(searchCacheKey, cachedBuildId);
      localStorage.removeItem('saved_uuid');
    }
    return searchService;
  } catch (error) {
    console.error('Failed to initialize SearchService:', error);
    markSearchUnavailable(SEARCH_INDEX_FAILED_MESSAGE);
    if (restoring) await invalidateSearchCache();
    return null;
  } finally {
    searchParsingIcon.hide();
  }
}

function openSearch() {
  searchBody.hide();
  searchOverlay.show();
  searchOverlay.removeClass('hidden');
  searchInput.focus();
  if (!searchReady) searchReady = initializeSearchService();
}

function closeSearch() {
  inputVersion += 1;
  searchInput.val('');
  searchService?.clearSession();
  searchOverlay.hide();
  searchOverlay.addClass('hidden');
}

// Instantiate a debouncer
const debounce = new Debouncer(300);
let lastTouchActivation = 0;

const shouldHandleActivation = function (e) {
  if (e.type === 'touchend') {
    lastTouchActivation = Date.now();
    e.preventDefault();
    e.stopPropagation();
    return true;
  }

  if (Date.now() - lastTouchActivation < 700) return false;

  e.stopPropagation();
  return true;
};

// Set up event handlers for closing search
searchOverlay.on('click', function (e) {
  if (e.target != this) return; // don't close for children
  closeSearch();
});
$(document).keyup((e) => {
  if (e.key !== 'Escape') return;
  if (searchService?.closeFilterDropdowns()) return;
  closeSearch();
});

// Set up event handler for close button
closeButton.on('click', closeSearch);

// Set up event handlers for opening search
searchButton.on('click', openSearch);

// Set up event handler for search input
searchInput.on('input', (e) => {
  inputVersion += 1;
  const version = inputVersion;
  const query = e.target.value;
  const isCurrent = () => version === inputVersion;
  debounce.debounce(async () => {
    const service = await searchReady;
    if (service && isCurrent()) await service.query(query, isCurrent);
  });
});

$('[data-search-filter-dropdown-toggle]').on('touchend click', (e) => {
  if (!shouldHandleActivation(e)) return;
  searchService?.toggleFilterDropdown($(e.currentTarget).data('search-filter-dropdown-toggle'));
});

$('[data-search-filter-dropdown]').on('touchend click', (e) => {
  e.stopPropagation();
});

$(document).on('touchend click', () => {
  searchService?.closeFilterDropdowns();
});

$('[data-search-filter-page-type]').on('touchend change', (e) => {
  if (!shouldHandleActivation(e)) return;
  if (searchService) searchService.togglePageType($(e.currentTarget).data('search-filter-page-type'));
});

$('[data-search-filter-domain]').on('touchend change', (e) => {
  if (!shouldHandleActivation(e)) return;
  if (searchService) searchService.toggleDomain($(e.currentTarget).data('search-filter-domain'));
});

$('[data-search-filter-domain-action]').on('touchend click', (e) => {
  if (!shouldHandleActivation(e)) return;
  if (!searchService) return;
  const action = $(e.currentTarget).data('search-filter-domain-action');

  if (action === 'all') searchService.selectAllDomains();
  if (action === 'none') searchService.clearDomains();
});

$('[data-search-filter-group-action]').on('touchend click', (e) => {
  if (!shouldHandleActivation(e)) return;
  if (!searchService) return;
  const button = $(e.currentTarget);
  searchService.setPageTypeGroupSelected(
    button.data('search-filter-group'),
    button.data('search-filter-group-action') === 'all',
  );
});

$('[data-search-filter-reset]').on('touchend click', (e) => {
  if (!shouldHandleActivation(e)) return;
  if (searchService) searchService.resetFilters();
});

$(document).on('click', '[data-search-page]', (e) => {
  if (searchService) searchService.goToPage(Number($(e.currentTarget).data('search-page')));
});

// Add compatibility patches for Internet Explorer
if (!String.prototype.includes) {
  String.prototype.includes = function (search, start) {
    if (typeof start !== 'number') {
      start = 0;
    }
    if (start + search.length > this.length) {
      return false;
    }
    return this.indexOf(search, start) !== -1;
  };
}
if (typeof String.prototype.endsWith !== 'function') {
  String.prototype.endsWith = function (suffix) {
    return this.indexOf(suffix, this.length - suffix.length) !== -1;
  };
}
