'use client';
import { useState } from 'react';

async function api(method: string, path: string, body?: object) {
  const res = await fetch(`/api${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok) throw new Error(data?.error ?? 'Cannot reach the server');
  return data;
}
const profileOf = (f: FormData) => ({ address: f.get('address'), city: f.get('city'), diet: f.get('diet'), budget: Number(f.get('budget')),
  ...(f.get('lat') ? { lat: Number(f.get('lat')) } : {}), ...(f.get('lng') ? { lng: Number(f.get('lng')) } : {}),
  allergens: String(f.get('allergens')).split(',').map((a) => a.trim()).filter(Boolean) });

function ProfileFields({ p }: { p?: any }) {
  return <>
    <input name="address" placeholder="Delivery address" aria-label="Delivery address" defaultValue={p?.address} />
    <input name="lat" type="number" step="any" placeholder="Latitude (optional)" aria-label="Latitude" defaultValue={p?.lat ?? ''} />
    <input name="lng" type="number" step="any" placeholder="Longitude (optional)" aria-label="Longitude" defaultValue={p?.lng ?? ''} />
    <select name="city" aria-label="City" defaultValue={p?.city}>{['Pune', 'Mumbai', 'Delhi', 'Bengaluru', 'Chennai', 'Hyderabad'].map((c) => <option key={c}>{c}</option>)}</select>
    <select name="diet" aria-label="Diet" defaultValue={p?.diet}>{['veg', 'jain', 'eggetarian', 'nonveg'].map((d) => <option key={d}>{d}</option>)}</select>
    <input name="allergens" placeholder="Allergens, e.g. peanut, dairy" aria-label="Allergens" defaultValue={p?.allergens.join(', ')} />
    <input name="budget" type="number" min="1" aria-label="Default budget in rupees" defaultValue={p?.budget ?? 500} />
  </>;
}

type Line = { who: string; text: string };
export default function Page() {
  const [token, setToken] = useState(''), [profile, setProfile] = useState<any>(null), [error, setError] = useState('');
  const [busy, setBusy] = useState(false), [text, setText] = useState(''), [lines, setLines] = useState<Line[]>([]);
  const [cart, setCart] = useState<any>(null), [pending, setPending] = useState<any>(null), [orders, setOrders] = useState<any[]>([]);
  const add = (who: string, t: string) => setLines((l) => [...l, { who, text: t }]);
  const guard = async (fn: () => Promise<unknown>) => { setError(''); setBusy(true); try { await fn(); } catch (e: any) { setError(e.message); } setBusy(false); };

  async function enter() {
    setProfile(await api('GET', '/profile'));
    setToken((await api('POST', '/auth/mcp-token')).token);
    setCart(await api('GET', '/cart'));
    setOrders((await api('GET', '/orders')).orders);
  }
  async function chat(message: string) {
    add('user', message); setPending(null); setText('');
    const res = await fetch('/api/genie/chat', { method: 'POST', body: JSON.stringify({ message }),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` } });
    if (!res.ok || !res.body) throw new Error('Request failed. Check your orders before retrying.');
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '', approval = false;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const events = (buffer + value).split('\n\n'); buffer = events.pop()!;
      for (const raw of events) {
        const e = JSON.parse(raw.slice(6));
        if (e.type === 'tool') add('trace', `→ ${e.name}`);
        if (e.type === 'result' && !e.ok) add('trace', `✗ ${e.name}: ${e.error}`);
        if (e.type === 'reply') { add('genie', e.text); approval = /Reply "yes" (to order|again)|Press Confirm order/.test(e.text); }
        if (e.type === 'cart') setCart(e.cart);
      }
    }
    if (approval) { const p = await api('GET', '/orders/pending'); setPending(p.id ? p : null); }
    setOrders((await api('GET', '/orders')).orders);
  }
  // The approval call carries the login cookie; Genie cannot make it.
  const confirm = () => guard(async () => { await api('POST', '/orders/approve', { id: pending.id }); await chat('yes'); });

  if (!token) return (
    <main><h1>Twiggy Genie</h1>
      <section className="full">
        <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
          const signup = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'signup';
          void guard(async () => { await api('POST', `/auth/${signup ? 'signup' : 'login'}`,
            { email: f.get('email'), password: f.get('password'), ...(signup ? profileOf(f) : {}) }); await enter(); }); }}>
          <input name="email" type="email" placeholder="Email" aria-label="Email" required />
          <input name="password" type="password" placeholder="Password (8+ characters)" aria-label="Password" minLength={8} required />
          <button value="login" disabled={busy}>Log in</button>
          <p>New here? Fill these in too, then sign up.</p>
          <ProfileFields />
          <button value="signup" disabled={busy}>Sign up</button>
        </form><p role="alert">{error}</p></section></main>);
  return (
    <main><h1>Twiggy Genie</h1>
      <section>
        <div aria-live="polite">{lines.map((l, i) => <p key={i} className={l.who}>{l.text}</p>)}</div>
        <p role="alert">{error}</p>
        {pending && <p><button disabled={busy} onClick={confirm}>Confirm order: ₹{pending.total} to {pending.address}</button></p>}
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) void guard(() => chat(text)); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Something spicy under 300" aria-label="Message" />{' '}
          <button disabled={busy}>{busy ? 'Working…' : 'Send'}</button>
        </form>
      </section>
      <aside><h2>Cart</h2>
        {!cart?.items.length ? <p>Your cart is empty.</p> : <>
          {cart.items.map((i: any) => <p key={i.dish_id}>{i.quantity} × {i.name} (₹{i.unit_price})</p>)}
          <strong>Total ₹{cart.total}</strong></>}
        <h2>Orders</h2>
        {!orders.length && <p>No orders yet.</p>}
        {orders.map((o) => <p key={o.order_id}>₹{o.total}: {o.status}</p>)}
        <button disabled={busy} onClick={() => guard(async () => setOrders((await api('GET', '/orders')).orders))}>Refresh</button>
        <details><summary>Profile</summary>
          <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
            void guard(async () => { await api('PUT', '/profile', profileOf(f)); setProfile(await api('GET', '/profile')); setCart(null); setPending(null); }); }}>
            <ProfileFields p={profile} /><button disabled={busy}>Save (empties cart)</button>
          </form></details>
        <p><button onClick={() => guard(async () => { await api('POST', '/auth/logout'); location.reload(); })}>Log out</button></p>
      </aside>
    </main>);
}
