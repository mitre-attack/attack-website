const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../../attack-theme/static/scripts/search-presentation.js'), 'utf8');

function archive() {
  const year = new Date().getFullYear();
  const card = (innerText, date = year) => ({
    innerText,
    style: {},
    querySelector: () => ({ innerText: `October ${date}` }),
  });
  const cards = [
    card('PowerShell Recording'),
    card('PowerShell Slide Deck'),
    card('PowerShell Recording', year - 4),
    card('Linux Recording'),
  ];
  const count = {};
  const materials = [{ id: 'Recording', checked: true }, { id: 'Slide-Deck', checked: true }];
  const controls = {
    searchPresentation: { value: 'powerShell' },
    filterMenu: { querySelectorAll: () => materials.filter(input => input.checked) },
    'Last-1-year': { checked: false },
    'Last-3-years': { checked: false },
  };
  const document = {
    getElementById: id => controls[id],
    querySelectorAll: () => cards,
    querySelector: () => count,
  };
  const page = { document, $: () => ({ ready: callback => callback() }) };
  vm.runInNewContext(script, page);
  return {
    page, controls, materials, count,
    visible: () => cards.map(card => card.style.display !== 'none'),
  };
}

test('changing the year keeps the typed presentation query active', () => {
  const { page, controls, count, visible } = archive();
  page.searchPresentation();
  controls['Last-3-years'].checked = true;
  page.filterMenu();
  expect(visible()).toEqual([true, true, false, false]);
  expect(count.textContent).toBe('2 of 4 Presentations');
});

test('changing material keeps the query and clearing text keeps the filters', () => {
  const { page, controls, materials, count, visible } = archive();
  controls['Last-1-year'].checked = true;
  page.searchPresentation();
  materials[1].checked = false;
  page.filterMenu();
  expect(visible()).toEqual([true, false, false, false]);
  expect(count.textContent).toBe('1 of 4 Presentations');

  controls.searchPresentation.value = '';
  page.searchPresentation();
  expect(visible()).toEqual([true, false, false, true]);
  expect(count.textContent).toBe('2 of 4 Presentations');
});
