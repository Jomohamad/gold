let cache = { data: null, timestamp: 0 };
const CACHE_TTL = 10000;

function getCache() {
  if (cache.data && Date.now() - cache.timestamp < CACHE_TTL) {
    return cache.data;
  }
  return null;
}

function setCache(data) {
  cache.data = data;
  cache.timestamp = Date.now();
}

function invalidateCache() {
  cache.data = null;
  cache.timestamp = 0;
}

module.exports = { getCache, setCache, invalidateCache };
