const mockJqueryCalls = [];
const mockJqueryApis = {};

const mockJquery = jest.fn((selector) => {
  if (typeof selector === 'object' && selector.dataset) {
    return {
      data: jest.fn((key) => selector.dataset?.[toCamelCase(key)]),
    };
  }

  const api = {
    addClass: jest.fn(() => api),
    append: jest.fn(() => api),
    hasClass: jest.fn(() => false),
    trigger: jest.fn(() => api),
    attr: jest.fn(() => api),
    data: jest.fn(),
    focus: jest.fn(() => api),
    hide: jest.fn(() => api),
    on: jest.fn((events, delegatedSelector, handler) => {
      mockJqueryCalls.push({
        delegatedSelector: typeof delegatedSelector === 'string' ? delegatedSelector : null,
        events,
        handler: typeof delegatedSelector === 'function' ? delegatedSelector : handler,
        selector,
      });
      return api;
    }),
    prop: jest.fn(() => api),
    removeClass: jest.fn(() => api),
    show: jest.fn(() => api),
    text: jest.fn(() => api),
    toggle: jest.fn(() => api),
    toggleClass: jest.fn(() => api),
    val: jest.fn(() => ''),
    keyup: jest.fn((handler) => {
      mockJqueryCalls.push({
        delegatedSelector: null,
        events: 'keyup',
        handler,
        selector,
      });
      return api;
    }),
  };
  mockJqueryApis[selector] = api;
  return api;
});

mockJquery.getJSON = jest.fn();

jest.mock('jquery', () => mockJquery);

console.debug = jest.fn();
console.error = jest.fn();

describe('search event bindings', () => {
  let service;
  let loadSearchDocuments;
  let cacheKey;
  let cachedBuildId;

  function openSearch() {
    handlerForSelector('#search-button')();
  }

  function type(query) {
    handlerForSelector('#search-input')({ target: { value: query } });
  }

  const settle = () => new Promise(resolve => setImmediate(resolve));

  beforeEach(() => {
    jest.resetModules();
    mockJqueryCalls.length = 0;
    Object.keys(mockJqueryApis).forEach(key => delete mockJqueryApis[key]);
    global.build_uuid = 'test-build';
    global.document = {};
    global.localStorage = {
      getItem: jest.fn(),
      removeItem: jest.fn(),
      setItem: jest.fn(),
    };
    global.window = { indexedDB: {} };
    const { searchCacheCompatibilityVersion, searchCacheSchemaVersion } = require('../src/settings');
    const version = `${searchCacheSchemaVersion}-${searchCacheCompatibilityVersion}`;
    cacheKey = `saved_uuid_search_schema_${version}`;
    cachedBuildId = `${global.build_uuid}-search-${version}`;
    service = {
      clearSession: jest.fn(),
      db: { indexeddb: { delete: jest.fn().mockResolvedValue(undefined) } },
      initializeAsync: jest.fn().mockResolvedValue(undefined),
      query: jest.fn(),
      toggleFilterDropdown: jest.fn(),
      toggleDomain: jest.fn(),
    };
    loadSearchDocuments = jest.fn().mockResolvedValue([{ id: 1 }]);
    jest.doMock('../src/search-loader.js', () => ({ loadSearchDocuments }));
    jest.doMock('../src/search-service.js', () => jest.fn(() => service));
    jest.doMock('../src/debouncer.js', () => class {
      debounce(callback) {
        callback();
      }
    });
  });

  afterEach(() => {
    delete global.build_uuid;
    delete global.document;
    delete global.localStorage;
    delete global.window;
  });

  test('filter controls listen for touch activation events', () => {
    require('../src/index');

    expect(eventsForSelector('[data-search-filter-dropdown-toggle]')).toContain('touchend');
    expect(eventsForSelector('[data-search-filter-page-type]')).toContain('touchend');
    expect(eventsForSelector('[data-search-filter-domain]')).toContain('touchend');
    expect(eventsForSelector('[data-search-filter-domain-action]')).toContain('touchend');
    expect(eventsForSelector('[data-search-filter-group-action]')).toContain('touchend');
    expect(eventsForSelector('[data-search-filter-reset]')).toContain('touchend');
  });

  test('leaves search data and storage untouched until the first open', async () => {
    require('../src/index');
    await settle();

    expect(global.localStorage.getItem).not.toHaveBeenCalled();
    expect(loadSearchDocuments).not.toHaveBeenCalled();
    expect(require('../src/search-service')).not.toHaveBeenCalled();
    expect(mockJqueryApis['#search-parsing-icon'].show).not.toHaveBeenCalled();

    openSearch();
    await settle();

    expect(global.localStorage.getItem).toHaveBeenCalledWith(cacheKey);
    expect(loadSearchDocuments).toHaveBeenCalledTimes(1);
    expect(service.initializeAsync).toHaveBeenCalledWith([{ id: 1 }]);
    expect(global.localStorage.setItem).toHaveBeenCalledWith(cacheKey, cachedBuildId);
  });

  test('restores a compatible cached index only once across sessions', async () => {
    global.localStorage.getItem.mockReturnValue(cachedBuildId);
    require('../src/index');
    expect(service.initializeAsync).not.toHaveBeenCalled();

    openSearch();
    await settle();
    handlerForSelector('#close-search-icon')();
    openSearch();
    type('data');
    await settle();

    expect(loadSearchDocuments).not.toHaveBeenCalled();
    expect(service.initializeAsync).toHaveBeenCalledTimes(1);
    expect(service.initializeAsync).toHaveBeenCalledWith(null);
    expect(service.query).toHaveBeenCalledWith('data', expect.any(Function));
  });

  test('keeps filters active and runs only the latest input while a shared download finishes', async () => {
    let finish;
    loadSearchDocuments.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    require('../src/index');
    openSearch();
    type('closed');
    handlerForSelector('#close-search-icon')();
    openSearch();
    handlerForSelector('[data-search-filter-dropdown-toggle]')({
      currentTarget: { dataset: { searchFilterDropdownToggle: 'domains' } },
      stopPropagation: jest.fn(),
      type: 'click',
    });
    handlerForSelector('[data-search-filter-domain]')({
      currentTarget: { dataset: { searchFilterDomain: 'mobile' } },
      stopPropagation: jest.fn(),
      type: 'change',
    });
    expect(service.toggleFilterDropdown).toHaveBeenCalledWith('domains');
    expect(service.toggleDomain).toHaveBeenCalledWith('mobile');
    service.clearSession.mockClear();
    type('win');
    type('windows');
    expect(service.query).not.toHaveBeenCalled();
    expect(mockJqueryApis['#search-parsing-icon'].show).toHaveBeenCalledTimes(1);

    finish([{ id: 1 }]);
    await settle();

    expect(loadSearchDocuments).toHaveBeenCalledTimes(1);
    expect(service.clearSession).not.toHaveBeenCalled();
    expect(service.query).toHaveBeenCalledTimes(1);
    expect(service.query).toHaveBeenCalledWith('windows', expect.any(Function));
    expect(mockJqueryApis['#search-parsing-icon'].hide).toHaveBeenCalledTimes(1);
    const isCurrent = service.query.mock.calls[0][1];
    expect(isCurrent()).toBe(true);
    handlerForSelector('#close-search-icon')();
    expect(isCurrent()).toBe(false);
  });

  test('closing while the index builds discards pending input even after reopening', async () => {
    require('../src/index');
    openSearch();
    type('closed');
    handlerForSelector('#close-search-icon')();
    openSearch();
    await settle();
    expect(service.query).not.toHaveBeenCalled();
    expect(service.initializeAsync).toHaveBeenCalledTimes(1);
  });

  test('an unavailable IndexedDB produces an explanation inside the overlay', () => {
    global.window = {};
    require('../src/index');
    openSearch();
    expect(mockJqueryApis['#search-results-footer'].text).toHaveBeenCalledWith(expect.stringContaining('IndexedDB'));
    expect(mockJqueryApis['#search-body'].show).toHaveBeenCalled();
    expect(loadSearchDocuments).not.toHaveBeenCalled();
  });

  test('a failed restore invalidates the cache instead of querying an empty index', async () => {
    global.localStorage.getItem.mockReturnValue(cachedBuildId);
    service.initializeAsync.mockRejectedValue(new Error('cached index is unreadable'));
    require('../src/index');
    openSearch();
    type('windows');
    await settle();

    expect(service.query).not.toHaveBeenCalled();
    expect(mockJqueryApis['#search-input'].prop).toHaveBeenCalledWith('disabled', true);
    expect(mockJqueryApis['#search-icon'].addClass).toHaveBeenCalledWith('error-icon');
    expect(global.localStorage.removeItem).toHaveBeenCalledWith(cacheKey);
    expect(service.db.indexeddb.delete).toHaveBeenCalledTimes(1);
  });

  test('a dropped connection allows an in-place retry of the current input', async () => {
    loadSearchDocuments.mockRejectedValueOnce({ status: 0 });
    require('../src/index');
    openSearch();
    type('windows');
    await settle();
    expect(service.query).not.toHaveBeenCalled();
    expect(global.localStorage.setItem).not.toHaveBeenCalled();
    expect(mockJqueryApis['#search-results-footer'].append).toHaveBeenCalledWith(expect.stringContaining('Retry'));
    expect(mockJqueryApis['#search-parsing-icon'].hide).toHaveBeenCalledTimes(1);
    expect(mockJqueryApis['#search-button'].prop).not.toHaveBeenCalledWith('disabled', true);

    mockJqueryApis['#search-input'].trigger.mockImplementation(() => type('windows'));
    handlerForSelector('#retry-search')();
    await settle();
    expect(mockJqueryApis['#search-input'].prop).toHaveBeenLastCalledWith('disabled', false);
    expect(loadSearchDocuments).toHaveBeenCalledTimes(2);
    expect(loadSearchDocuments.mock.calls[1][3]).toBe(loadSearchDocuments.mock.calls[0][3]);
    expect(require('../src/search-service')).toHaveBeenCalledTimes(1);
    expect(service.initializeAsync).toHaveBeenCalledTimes(1);
    expect(service.query).toHaveBeenCalledTimes(1);
    expect(service.query).toHaveBeenCalledWith('windows', expect.any(Function));
    expect(global.localStorage.setItem).toHaveBeenCalledWith(cacheKey, cachedBuildId);
  });

  test('closing after a connection loss releases partial data and reopens with a fresh download', async () => {
    loadSearchDocuments.mockRejectedValueOnce({ status: 0 });
    require('../src/index');
    openSearch();
    type('windows');
    await settle();
    handlerForSelector('#close-search-icon')();
    openSearch();
    await settle();
    expect(loadSearchDocuments.mock.calls[1][3]).not.toBe(loadSearchDocuments.mock.calls[0][3]);
    expect(service.query).not.toHaveBeenCalled();
    expect(service.initializeAsync).toHaveBeenCalledTimes(1);
  });

  test('a failed download stops pending searches and shows a reload message', async () => {
    loadSearchDocuments.mockRejectedValue(new Error('documents unavailable'));
    require('../src/index');
    openSearch();
    type('windows');
    await settle();

    expect(mockJqueryApis['#search-parsing-icon'].hide).toHaveBeenCalledTimes(1);
    expect(service.query).not.toHaveBeenCalled();
    expect(service.initializeAsync).not.toHaveBeenCalled();
    expect(global.localStorage.setItem).not.toHaveBeenCalled();
    expect(mockJqueryApis['#search-results-footer'].text).toHaveBeenCalledWith(expect.stringContaining('Reload'));
    expect(mockJqueryApis['#search-body'].show).toHaveBeenCalled();
    expect(mockJqueryApis['#search-input'].prop).toHaveBeenCalledWith('disabled', true);
    expect(mockJqueryApis['#search-button'].prop).toHaveBeenCalledWith('disabled', true);
    expect(mockJqueryApis['#search-icon'].removeClass).toHaveBeenCalledWith('search-icon');
    expect(mockJqueryApis['#search-icon'].addClass).toHaveBeenCalledWith('error-icon');
    expect(mockJqueryApis['#search-button'].prop)
      .toHaveBeenCalledWith('title', expect.stringContaining('search index could not be built'));
  });
});

function eventsForSelector(selector) {
  return mockJqueryCalls
    .filter(call => call.selector === selector || call.delegatedSelector === selector)
    .flatMap(call => call.events.split(/\s+/));
}

function handlerForSelector(selector) {
  return mockJqueryCalls.find(call => call.selector === selector || call.delegatedSelector === selector).handler;
}

function toCamelCase(key) {
  return key.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
}
