const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ugx = n => 'UGX ' + Number(n).toLocaleString();
const say = t => $('#msg').textContent = t;
let db, me = null, page = 'market';

async function render() {
  const nav = [['market','Market']];
  if (me) nav.push(['orders','Orders'], ...(me.role === 'supplier' ? [['stock','My products']] : []), ['out','Sign out']);
  else nav.push(['login','Sign in'], ['join','Create account']);
  $('#nav').innerHTML = nav.map(([p,l]) => `<button data-page="${p}">${l}</button>`).join('');
  const v = $('#view'), at = page;
  if (at === 'login' || at === 'join') {
    const join = at === 'join';
    v.innerHTML = `<h1>${join ? 'Create your account' : 'Sign in'}</h1><form id="${at}">
      ${join ? `<input name="business" placeholder="Business name" required>
      <input name="phone" type="tel" placeholder="Phone number" required>
      <select name="role"><option value="buyer">I buy in bulk</option><option value="supplier">I supply goods</option></select>` : ''}
      <input name="email" type="email" placeholder="Email" required>
      <input name="password" type="password" placeholder="Password" minlength="8" required>
      <button class="go">${join ? 'Create account' : 'Sign in'}</button></form>`;
  } else if (at === 'orders') {
    const { data, error } = await db.from('sb_orders').select('*').order('created_at', { ascending:false });
    if (error) return say(error.message);
    const next = { pending:[['accepted','Accept'],['rejected','Reject']], accepted:[['delivered','Mark delivered']] };
    v.innerHTML = '<h1>Orders</h1>' + (data.map(o => `<div class="row"><div><b>${esc(o.qty)} ${esc(o.unit)} of ${esc(o.product_name)}</b>
      <small>${ugx(o.qty * o.price)}, ${esc(o.status)}</small>
      ${me.role === 'supplier' ? `<small>${esc(o.buyer_name)}, ${esc(o.buyer_phone)}</small>` : ''}</div>
      <div class="act">${me.role === 'supplier' ? (next[o.status] || []).map(([s,l]) => `<button data-status="${s}" data-id="${o.id}">${l}</button>`).join('') : ''}</div></div>`).join('') || '<p>No orders yet.</p>');
  } else {
    const mine = at === 'stock';
    let q = db.from('sb_products').select('*').order('name');
    q = mine ? q.eq('supplier_id', me.id) : q.eq('active', true);
    const { data, error } = await q;
    if (error) return say(error.message);
    v.innerHTML = (mine ? `<h1>My products</h1><form id="add">
      <input name="name" placeholder="Product, e.g. Sugar 50kg" required>
      <input name="unit" placeholder="Unit, e.g. bags" required>
      <input name="price" type="number" min="1" placeholder="Price per unit (UGX)" required>
      <input name="min_qty" type="number" min="1" placeholder="Minimum order" required>
      <button class="go">Add product</button></form>`
      : '<h1>Order stock in bulk from Kampala wholesalers</h1><input id="find" placeholder="Search products or suppliers">')
    + (data.map(p => `<div class="row item"><div><b>${esc(p.name)}</b><small>${esc(p.supplier_name)}, minimum ${p.min_qty} ${esc(p.unit)}${p.active ? '' : ', hidden'}</small></div>
      <span class="price">${ugx(p.price)}</span>
      ${mine ? `<button data-toggle="${p.id}" data-on="${p.active}">${p.active ? 'Hide' : 'Show'}</button>`
      : me?.role === 'supplier' ? '' : `<div class="act"><input type="number" aria-label="Quantity" min="${p.min_qty}" value="${p.min_qty}"><button class="go" data-order="${p.id}">Order</button></div>`}</div>`).join('') || '<p>No products yet.</p>');
  }
}

async function load(session) {
  me = null;
  if (session) {
    const { data, error } = await db.from('sb_profiles').select('*').eq('id', session.user.id).single();
    if (error) { say(error.message); me = null; }
    else me = data;
  }
  render();
}

document.addEventListener('click', async e => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  say('');
  if (d.page === 'out') { await db.auth.signOut(); page = 'market'; return; }
  if (d.page) { page = d.page; return render(); }
  let res;
  if (d.order) {
    if (!me) { page = 'login'; say('Sign in to place an order.'); return render(); }
    const input = e.target.previousElementSibling;
    if (!input.reportValidity()) return;
    res = await db.from('sb_orders').insert({ product_id:d.order, qty:input.value });
    say(res.error?.message || 'Order sent to the supplier.');
  } else if (d.status) res = await db.from('sb_orders').update({ status:d.status }).eq('id', d.id);
  else if (d.toggle) res = await db.from('sb_products').update({ active:d.on !== 'true' }).eq('id', d.toggle);
  else return;
  if (res.error) return say(res.error.message);
  if (!d.order) render();
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), id = e.target.id;
  say('Working…');
  let res;
  if (id === 'add') res = await db.from('sb_products').insert(f);
  else if (id === 'join') {
    const { email, password, ...meta } = f;
    res = await db.auth.signUp({ email, password, options:{ data:meta } });
  } else res = await db.auth.signInWithPassword(f);
  if (res.error) return say(res.error.message);
  if (id === 'join' && !res.data.session) return say('Check your email to confirm, then sign in.');
  say(id === 'add' ? 'Product added.' : '');
  if (id !== 'add') page = 'market';
  id === 'add' ? render() : load(res.data.session);
});

document.addEventListener('input', e => {
  if (e.target.id !== 'find') return;
  const t = e.target.value.toLowerCase();
  document.querySelectorAll('.item').forEach(r => r.style.display = r.textContent.toLowerCase().includes(t) ? '' : 'none');
});

if (!URL_ || !KEY || URL_.startsWith('YOUR') || KEY.startsWith('YOUR')) say('Set your Supabase project URL and publishable/anon key in config.js before using Smartbuz.');
else {
  db = supabase.createClient(URL_, KEY);
  db.auth.getSession().then(({ data }) => load(data.session));
  db.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') load(null); });
}
