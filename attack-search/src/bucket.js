// Share the exact partition assignment between the generator and browser.
module.exports = function bucket(key, word) {
  const hash = Array.from(word).reduce((value, letter) => (
    // eslint-disable-next-line no-bitwise
    (Math.imul(value, 31) + letter.codePointAt(0)) >>> 0
  ), 0);
  return key.endsWith('.ctx') ? `pairs-${hash % 512}` : `words-${hash % 128}`;
};

module.exports.reference = (id) => Number(id.match(/\d+/)[0]) % 64;
