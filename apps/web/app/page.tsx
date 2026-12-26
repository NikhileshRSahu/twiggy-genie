'use client';
import { useEffect, useRef, useState } from 'react';

async function api(method: string, path: string, body?: object) {
  const res = await fetch(`/api${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok) throw new Error(data?.error ?? 'Cannot reach the server');
  return data;
}

const profileOf = (f: FormData) => ({
  address: f.get('address'), city: f.get('city'), diet: f.get('diet'), budget: Number(f.get('budget')),
  ...(f.get('lat') ? { lat: Number(f.get('lat')) } : {}),
  ...(f.get('lng') ? { lng: Number(f.get('lng')) } : {}),
  allergens: String(f.get('allergens')).split(',').map((a) => a.trim()).filter(Boolean)
});

function Icon({ name }: { name: 'leaf' | 'cart' | 'orders' | 'profile' | 'send' | 'spark' }) {
  const paths = {
    leaf: <><path d="M20 4c-8 0-14 4-14 10 0 3 2 5 5 5 6 0 9-7 9-15Z"/><path d="M5 19c3-5 7-8 12-11"/></>,
    cart: <><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.6L21 8H6"/></>,
    orders: <><path d="M6 2h9l4 4v16H6Z"/><path d="M14 2v5h5M9 13h7M9 17h5"/></>,
    profile: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
    send: <><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></>,
    spark: <><path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6Z"/><path d="m5 16 .8 2.2L8 19l-2.2.8L5 22l-.8-2.2L2 19l2.2-.8Z"/></>
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function ProfileFields({ p }: { p?: any }) {
  return (
    <div className="profile-fields">
      <label className="field wide"><span>Delivery address</span><input name="address" placeholder="House, street, area" aria-label="Delivery address" defaultValue={p?.address} required /></label>
      <label className="field"><span>City</span><select name="city" aria-label="City" defaultValue={p?.city}>{['Pune', 'Mumbai', 'Delhi', 'Bengaluru', 'Chennai', 'Hyderabad'].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="field"><span>Diet</span><select name="diet" aria-label="Diet" defaultValue={p?.diet}>{['veg', 'jain', 'eggetarian', 'nonveg'].map((d) => <option key={d}>{d}</option>)}</select></label>
      <label className="field wide"><span>Allergens</span><input name="allergens" placeholder="peanut, dairy" aria-label="Allergens" defaultValue={p?.allergens?.join(', ')} /></label>
      <label className="field"><span>Default budget</span><div className="money-input"><b>₹</b><input name="budget" type="number" min="1" aria-label="Default budget in rupees" defaultValue={p?.budget ?? 500} /></div></label>
      <label className="field"><span>Coordinates <em>optional</em></span><div className="coordinate-input"><input name="lat" type="number" step="any" placeholder="Lat" aria-label="Latitude" defaultValue={p?.lat ?? ''} /><input name="lng" type="number" step="any" placeholder="Lng" aria-label="Longitude" defaultValue={p?.lng ?? ''} /></div></label>
    </div>
  );
}

type Line = { who: 'user' | 'genie' | 'trace'; text: string };
const traceLabels: Record<string, string> = {
  view_cart: 'Checking your cart',
  search_restaurants: 'Looking for a good match',
  get_menu: 'Checking the menu',
  add_to_cart: 'Adding it to your cart',
  preview_order: 'Preparing your order preview',
  place_order: 'Placing your order',
  track_order: 'Checking your order status',
  cancel_order: 'Cancelling your order'
};

export default function Page() {
  const [token, setToken] = useState(''), [profile, setProfile] = useState<any>(null), [error, setError] = useState('');
  const [busy, setBusy] = useState(false), [text, setText] = useState(''), [lines, setLines] = useState<Line[]>([]);
  const [cart, setCart] = useState<any>(null), [pending, setPending] = useState<any>(null), [orders, setOrders] = useState<any[]>([]);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const chatEnd = useRef<HTMLDivElement>(null);
  const add = (who: Line['who'], t: string) => setLines((l) => [...l, { who, text: t }]);
  const guard = async (fn: () => Promise<unknown>) => {
    setError(''); setBusy(true);
    try { await fn(); } catch (e: any) { setError(e.message); }
    setBusy(false);
  };

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines, busy]);

  async function enter() {
    setProfile(await api('GET', '/profile'));
    setToken((await api('POST', '/auth/mcp-token')).token);
    setCart(await api('GET', '/cart'));
    setOrders((await api('GET', '/orders')).orders);
  }

  async function chat(message: string) {
    add('user', message); setPending(null); setText('');
    const res = await fetch('/api/genie/chat', {
      method: 'POST', body: JSON.stringify({ message }),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }
    });
    if (!res.ok || !res.body) throw new Error('Request failed. Check your orders before retrying.');
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '', approval = false;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const events = (buffer + value).split('\n\n'); buffer = events.pop()!;
      for (const raw of events) {
        const e = JSON.parse(raw.slice(6));
        if (e.type === 'tool') add('trace', traceLabels[e.name] ?? `Using ${e.name.replaceAll('_', ' ')}`);
        if (e.type === 'result' && !e.ok) add('trace', `${traceLabels[e.name] ?? e.name.replaceAll('_', ' ')} failed: ${e.error}`);
        if (e.type === 'reply') {
          add('genie', e.text);
          approval = /Reply "yes" (to order|again)|Press Confirm order/.test(e.text);
        }
        if (e.type === 'cart') setCart(e.cart);
      }
    }
    if (approval) { const p = await api('GET', '/orders/pending'); setPending(p.id ? p : null); }
    setOrders((await api('GET', '/orders')).orders);
  }

  const confirm = () => guard(async () => {
    await api('POST', '/orders/approve', { id: pending.id });
    await chat('yes');
  });

  if (!token) return (
    <main className="auth-page">
      <section className="auth-brand">
        <div className="brand-mark"><Icon name="leaf" /></div>
        <span className="eyebrow">Your food, understood</span>
        <h1>Meet your food<br/><em>genie.</em></h1>
        <p>Ask naturally. Genie finds the right meal, respects your preferences, and keeps every order safe.</p>
        <div className="trust-row"><span><b>6</b> cities</span><span><b>120</b> restaurants</span><span><b>3K</b> dishes</span></div>
      </section>
      <section className="auth-card">
        <div className="auth-head">
          <div className="mini-brand"><Icon name="spark" /><span>Twiggy Genie</span></div>
          <div className="auth-tabs">
            <button className={authMode === 'login' ? 'active' : ''} onClick={() => setAuthMode('login')}>Log in</button>
            <button className={authMode === 'signup' ? 'active' : ''} onClick={() => setAuthMode('signup')}>Create account</button>
          </div>
        </div>
        <form onSubmit={(e) => {
          e.preventDefault(); const f = new FormData(e.currentTarget);
          void guard(async () => {
            await api('POST', `/auth/${authMode}`, {
              email: f.get('email'), password: f.get('password'),
              ...(authMode === 'signup' ? profileOf(f) : {})
            });
            await enter();
          });
        }}>
          <div className="auth-title">
            <h2>{authMode === 'login' ? 'Welcome back' : 'Create your profile'}</h2>
            <p>{authMode === 'login' ? 'Sign in to continue your food journey.' : 'Set your preferences once. Genie remembers.'}</p>
          </div>
          <label className="field wide"><span>Email</span><input name="email" type="email" placeholder="you@example.com" aria-label="Email" required /></label>
          <label className="field wide"><span>Password</span><input name="password" type="password" placeholder="8+ characters" aria-label="Password" minLength={8} required /></label>
          {authMode === 'signup' && <ProfileFields />}
          <button className="primary wide" disabled={busy}>{busy ? 'Please wait…' : authMode === 'login' ? 'Log in' : 'Create account'}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        <p className="privacy">Your profile is used only to keep your orders safe and relevant.</p>
      </section>
    </main>
  );

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="mini-brand"><Icon name="spark" /><span>Twiggy Genie</span></div>
        <div className="profile-pill"><span>{profile?.city}</span><i>{profile?.diet}</i></div>
      </header>
      <section className="chat-panel">
        <div className="chat-heading">
          <div><span className="status-dot"/><b>Genie is ready</b></div>
          <span>Powered by your preferences</span>
        </div>
        <div className="messages" aria-live="polite">
          {lines.length === 0 && (
            <div className="welcome">
              <div className="welcome-icon"><Icon name="spark"/></div>
              <h2>What are you craving?</h2>
              <p>Tell me the dish, mood, budget or timing. I’ll take care of the details.</p>
              <div className="suggestions">
                {['Something spicy under ₹300', 'A light vegetarian lunch', 'Surprise me with a dessert'].map((s) =>
                  <button key={s} onClick={() => !busy && void guard(() => chat(s))}>{s}</button>)}
              </div>
            </div>
          )}
          {lines.map((l, i) => (
            <div key={i} className={`message ${l.who}`}>
              {l.who === 'genie' && <span className="avatar"><Icon name="spark"/></span>}
              <p>{l.text}</p>
            </div>
          ))}
          {busy && <div className="message genie"><span className="avatar"><Icon name="spark"/></span><p className="typing"><i/><i/><i/></p></div>}
          <div ref={chatEnd}/>
        </div>
        {error && <p className="error chat-error" role="alert">{error}</p>}
        {pending && <div className="approval">
          <div><b>Ready to order</b><span>₹{pending.total} · {pending.address}</span></div>
          <button disabled={busy} onClick={confirm}>Confirm order</button>
        </div>}
        <form className="composer" onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !busy) void guard(() => chat(text));
        }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask for something delicious…" aria-label="Message" />
          <button aria-label="Send message" disabled={busy || !text.trim()}><Icon name="send"/></button>
        </form>
      </section>
      <aside className="side-panel">
        <section className="side-card">
          <div className="side-title"><span><Icon name="cart"/></span><div><h2>Your cart</h2><p>{cart?.items?.length ? `${cart.items.length} item${cart.items.length === 1 ? '' : 's'}` : 'Nothing added yet'}</p></div></div>
          {!cart?.items?.length ? <div className="empty-state"><Icon name="cart"/><p>Your cart is waiting for something delicious.</p></div> :
            <div className="cart-list">{cart.items.map((i: any) => <div className="cart-item" key={i.dish_id}><span>{i.quantity}×</span><p>{i.name}<small>₹{i.unit_price} each</small></p><b>₹{i.unit_price * i.quantity}</b></div>)}</div>}
          {!!cart?.items?.length && <div className="cart-total"><span>Total</span><b>₹{cart.total}</b></div>}
        </section>
        <section className="side-card">
          <div className="side-title"><span><Icon name="orders"/></span><div><h2>Orders</h2><p>{orders.length ? `${orders.length} recent` : 'No recent orders'}</p></div></div>
          {!orders.length ? <p className="muted">Your order history will appear here.</p> :
            <div className="order-list">{orders.map((o) => <div className="order-item" key={o.order_id}><span className={`order-status ${o.status.toLowerCase()}`}/><p><b>₹{o.total}</b><small>{o.status.replaceAll('_', ' ')}</small></p></div>)}</div>}
          <button className="text-button" disabled={busy} onClick={() => guard(async () => setOrders((await api('GET', '/orders')).orders))}>Refresh orders</button>
        </section>
        <details className="side-card profile-card">
          <summary><span><Icon name="profile"/></span><div><h2>Preferences</h2><p>{profile?.diet} · ₹{profile?.budget}</p></div><b>⌄</b></summary>
          <form onSubmit={(e) => {
            e.preventDefault(); const f = new FormData(e.currentTarget);
            void guard(async () => {
              await api('PUT', '/profile', profileOf(f));
              setProfile(await api('GET', '/profile')); setCart(null); setPending(null);
            });
          }}>
            <ProfileFields p={profile}/>
            <button className="primary wide" disabled={busy}>Save preferences</button>
          </form>
        </details>
        <button className="logout" onClick={() => guard(async () => { await api('POST', '/auth/logout'); location.reload(); })}>Log out</button>
      </aside>
    </main>
  );
}
