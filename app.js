const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ugx = n => 'UGX ' + Math.round(n).toLocaleString();
const say = t => $('#msg').textContent = t;
const db = supabase.createClient(URL_, KEY);
let user = null, page = 'home', joining = false, landing = true;

const field = (name, label, type = 'text', extra = 'required') => `<label>${label}<input name="${name}" type="${type}" ${extra}></label>`;
const row = (title, note, right = '') => `<div class="row"><div><b>${esc(title)}</b><small>${note}</small></div>${right}</div>`;
const days = d => d ? Math.ceil((new Date(d) - Date.now()) / 864e5) : Infinity;

async function render() {
  if (!user && landing) {
    $('#app').innerHTML = `<div class="site"><header><b>Smartbuz</b><button data-start="in">Sign in</button></header>
      <section class="hero"><div><h1>Run your wholesale business from your phone</h1>
      <p>Record sales, watch your stock, catch goods before they expire and see the profit you made today.</p>
      <button class="cta" data-start="new">Create your account</button></div>
      <figure><figcaption>Example day</figcaption>${row('Sugar 50kg', '12 bags sold', '<b>UGX 2,280,000</b>')}${row('Cooking oil 20L', '<span class="bad">3 left, restock soon</span>')}${row('Wheat flour', 'Expires in 18 days')}</figure></section>
      <section class="features">${[['Stock','Know what you have and what is running low.'],['Sales','Each sale lowers your stock automatically.'],['Profit','Buying and selling prices show what you really earn.']].map(([t, d]) => `<div><h2>${t}</h2><p>${d}</p></div>`).join('')}</section></div>`;
    return;
  }
  if (!user) {
    $('#app').innerHTML = `<div class="auth"><h1>${joining ? 'Create your account' : 'Sign in to Smartbuz'}</h1><form id="auth">
      ${joining ? field('business', 'Business name') : ''}
      ${field('email', 'Email', 'email', 'required autocomplete="email"')}
      ${field('password', 'Password', 'password', 'required minlength="8"')}
      <button type="button" data-show>Show password</button>
      <button class="go">${joining ? 'Create account' : 'Sign in'}</button></form>
      <button class="link" data-switch>${joining ? 'I already have an account' : 'Create a new account'}</button><button class="link" data-home>Back to homepage</button></div>`;
    return;
  }
  const [a, b] = await Promise.all([
    db.from('sm_products').select('*').order('name'),
    db.from('sm_sales').select('*').order('created_at', { ascending:false }).limit(1000)
  ]);
  const err = a.error || b.error;
  if (err) say(err.message + '. Have you run setup.sql?');
  const items = a.data || [], sales = b.data || [];
  const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
  const today = sales.filter(s => new Date(s.created_at).toDateString() === new Date().toDateString());
  let html;
  if (page === 'home') {
    const low = items.filter(p => p.qty <= p.low), exp = items.filter(p => p.qty && days(p.expiry) <= 30);
    const stats = [['Sales today', sum(today, s => s.qty * s.price)], ['Profit today', sum(today, s => s.qty * (s.price - s.cost))], ['Stock value at cost', sum(items, p => p.qty * p.cost)]];
    html = `<h1>${esc(user.user_metadata.business || 'Your business')}</h1><div class="stats">${stats.map(([l, v]) => `<div class="stat"><span>${l}</span><b>${ugx(v)}</b></div>`).join('')}</div>
      <h2>Running low</h2>${low.map(p => row(p.name, `${p.qty} left`)).join('') || '<small>Nothing is running low.</small>'}
      <h2>Expiring within 30 days</h2>${exp.map(p => row(p.name, days(p.expiry) <= 0 ? '<span class="bad">Expired</span>' : `${days(p.expiry)} days left`)).join('') || '<small>Nothing is expiring soon.</small>'}`;
  } else if (page === 'stock') {
    html = `<h1>Stock</h1><div class="panel"><form id="add">${field('name', 'Product')}${field('qty', 'Quantity', 'number', 'required min="0"')}
      ${field('cost', 'Buying price', 'number', 'required min="0"')}${field('price', 'Selling price', 'number', 'required min="0"')}
      ${field('low', 'Warn me at', 'number', 'required min="0" value="5"')}${field('expiry', 'Expiry date', 'date', '')}<button class="go">Add product</button></form></div>`
      + (items.map(p => row(p.name, `${p.qty} in stock, sells at ${ugx(p.price)}`, `<div class="act"><input type="number" min="1" value="1" aria-label="Quantity"><button class="go" data-act="sell" data-id="${p.id}">Sell</button><button data-act="restock" data-id="${p.id}" data-qty="${p.qty}">Restock</button></div>`)).join('') || '<small>Add your first product above.</small>');
  } else {
    html = '<h1>Sales</h1>' + (sales.map(s => row(`${s.qty} × ${s.name}`, `${new Date(s.created_at).toLocaleString()}, profit ${ugx(s.qty * (s.price - s.cost))}`, `<b>${ugx(s.qty * s.price)}</b>`)).join('') || '<small>No sales yet. Sell an item from Stock.</small>');
  }
  $('#app').innerHTML = `<aside><b>Smartbuz</b>${[['home','Overview'],['stock','Stock'],['sales','Sales']].map(([p, l]) => `<button data-page="${p}" class="${p === page ? 'on' : ''}">${l}</button>`).join('')}<button data-out>Sign out</button></aside><main>${html}</main>`;
}

document.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if ('show' in d) { const i = $('[name=password]'); i.type = i.type === 'password' ? 'text' : 'password'; return; }
  if (d.start) { landing = false; joining = d.start === 'new'; return render(); }
  if ('home' in d) { landing = true; say(''); return render(); }
  if ('switch' in d) { joining = !joining; say(''); return render(); }
  if ('out' in d) return db.auth.signOut();
  if (d.page) { page = d.page; say(''); return render(); }
  if (!d.act) return;
  const input = t.parentElement.querySelector('input'), n = Number(input.value);
  if (!Number.isInteger(n) || n < 1) return say('Enter a whole number, 1 or more.');
  t.disabled = true;
  const { error } = d.act === 'sell'
    ? await db.rpc('sm_sell', { pid:Number(d.id), n })
    : await db.from('sm_products').update({ qty:Number(d.qty) + n }).eq('id', d.id);
  say(error ? error.message : d.act === 'sell' ? 'Sale recorded.' : 'Stock added.');
  render();
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, f = Object.fromEntries(new FormData(form)), btn = form.querySelector('.go');
  btn.disabled = true; say('Working…');
  let res;
  if (form.id === 'add') res = await db.from('sm_products').insert({ ...f, expiry:f.expiry || null });
  else if (joining) res = await db.auth.signUp({ email:f.email, password:f.password, options:{ data:{ business:f.business } } });
  else res = await db.auth.signInWithPassword({ email:f.email, password:f.password });
  btn.disabled = false;
  if (res.error) {
    const m = res.error.message;
    return say(/not confirmed/i.test(m) ? 'This email is not confirmed. Confirm the user in Supabase, or delete it and sign up again.'
      : /invalid login/i.test(m) ? 'Wrong email or password. New here? Create an account.' : m);
  }
  if (form.id === 'add') { say('Product added.'); return render(); }
  say(res.data.session ? '' : 'Account not active yet. Check your email, or turn off Confirm email in Supabase.');
});

db.auth.onAuthStateChange((_, session) => {
  const next = session?.user || null;
  if (next?.id === user?.id && $('#app').innerHTML) return;
  user = next; page = 'home';
  setTimeout(render);
});
