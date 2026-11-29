const offers = await fetch('./offers.json').then(response => {
  if (!response.ok) throw new Error('Price register unavailable');
  return response.json();
});
const byId = id => document.getElementById(id);
const money = cents => (cents / 100).toLocaleString('en-US', {style:'currency', currency:'USD'});
const percent = deal => Math.round((1 - deal.price / deal.usual) * 100);
const saving = deal => deal.usual - deal.price;
const sortBy = {
  percent: (a,b) => percent(b) - percent(a) || saving(b) - saving(a),
  saving: (a,b) => saving(b) - saving(a),
  price: (a,b) => a.price - b.price
};
for (const key of ['category','store']) {
  for (const name of [...new Set(offers.map(d => d[key]))].sort()) byId(key).add(new Option(name,name));
}
byId('stats').textContent = offers.length + ' offers';

function makeCard(deal) {
  const card = byId('card').content.firstElementChild.cloneNode(true);
  const set = (selector,value) => { card.querySelector(selector).textContent = value; };
  set('.category',deal.category);
  set('.off',percent(deal) + '% off');
  set('h3',deal.product);
  set('.variant',deal.variant === 'Default Title' ? deal.store : deal.variant);
  set('.pricing b',money(deal.price));
  set('del',money(deal.usual));
  set('.assessment',money(saving(deal)) + ' below store reference. Price history unverified.');
  const shop = card.querySelector('.shop');
  shop.href = deal.url;
  shop.textContent = 'Shop ' + deal.store + ' ↗';
  const source = card.querySelector('.source');
  source.href = deal.source;
  const checked = new Date(deal.checked).toISOString();
  source.textContent = 'Source · ' + checked.slice(5,10) + ' ' + checked.slice(11,16) + ' UTC';
  return card;
}
function render() {
  const q = byId('search').value.toLowerCase().trim();
  const filtered = offers.filter(d => [d.product,d.variant,d.store,d.category].join(' ').toLowerCase().includes(q)
    && (!byId('category').value || d.category === byId('category').value)
    && (!byId('store').value || d.store === byId('store').value)
    && percent(d) >= Number(byId('discount').value)).sort(sortBy[byId('sort').value]);
  byId('count').textContent = filtered.length + (filtered.length === 1 ? ' offer' : ' offers');
  byId('list').replaceChildren(...filtered.map(makeCard));
  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No matching offers.';
    const reset = document.createElement('button');
    reset.textContent = 'Clear filters';
    reset.onclick = () => { byId('controls').reset(); render(); };
    empty.append(reset);
    byId('list').append(empty);
  }
}
byId('controls').addEventListener('input',render);
byId('controls').addEventListener('submit',e => e.preventDefault());
byId('sort').addEventListener('change',render);
render();
