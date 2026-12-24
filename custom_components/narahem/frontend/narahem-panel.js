// Nära Hem's page in Home Assistant's sidebar: the household like Nära Hem's web app. Everyone
// on a map, their trips with routes, and the member list, where a key allowed to manage members
// can invite, re-invite and revoke them. It talks to Home Assistant's websocket (panel.py), never
// to the Nära Hem server directly.

const TABS = [
  ['map', 'Map'],
  ['trips', 'Trips'],
  ['members', 'Members'],
];

const RANGES = [
  [1, 'Today'],
  [7, 'Last 7 days'],
  [14, 'Last 14 days'],
];

const REFRESH_MS = 30000;

const STYLE = `
  :host { display: block; height: 100%; background: var(--primary-background-color);
    color: var(--primary-text-color); font-family: var(--ha-font-family-body, Roboto, sans-serif); }
  header { display: flex; align-items: center; gap: 8px; height: 56px; padding: 0 12px;
    background: var(--app-header-background-color, var(--primary-color));
    color: var(--app-header-text-color, #fff); font-size: 20px; }
  header .title { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  header select { font: inherit; font-size: 14px; }
  nav { display: flex; gap: 4px; padding: 8px 12px 0; border-bottom: 1px solid var(--divider-color); }
  nav button { border: 0; background: none; padding: 10px 16px; font: inherit; cursor: pointer;
    color: var(--secondary-text-color); border-bottom: 2px solid transparent; }
  nav button.on { color: var(--primary-color); border-bottom-color: var(--primary-color); }
  main { padding: 12px; box-sizing: border-box; height: calc(100% - 105px); overflow: auto; }
  .split { display: grid; grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr); gap: 12px;
    height: calc(100vh - 150px); min-height: 420px; }
  :host(.narrow) .split { grid-template-columns: 1fr; grid-template-rows: 50vh auto; }
  .map { min-height: 320px; border-radius: 12px; overflow: hidden; padding: 0; }
  .list { display: flex; flex-direction: column; gap: 8px; overflow: auto; }
  .card { background: var(--card-background-color); border-radius: 12px; padding: 12px;
    box-shadow: var(--ha-card-box-shadow, 0 1px 3px rgba(0,0,0,.15)); }
  .person { display: grid; grid-template-columns: 44px 1fr auto; gap: 10px; align-items: center; }
  .avatar { width: 44px; height: 44px; border-radius: 50%; background: var(--primary-color) center/cover;
    color: #fff; display: grid; place-items: center; font-weight: 600; }
  .name { font-weight: 600; }
  .sub { color: var(--secondary-text-color); font-size: 13px; }
  .chip { display: inline-block; font-size: 12px; padding: 2px 8px; border-radius: 10px;
    background: var(--secondary-background-color); margin-right: 4px; }
  .chip.drive { background: var(--warning-color, #ff9800); color: #000; }
  .chip.bad { background: var(--error-color, #db4437); color: #fff; }
  button.act { font: inherit; font-size: 13px; padding: 6px 12px; border-radius: 16px; cursor: pointer;
    border: 1px solid var(--primary-color); background: none; color: var(--primary-color); }
  button.act.danger { border-color: var(--error-color, #db4437); color: var(--error-color, #db4437); }
  button.act:disabled { opacity: .4; cursor: default; }
  .controls { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
  select, input { font: inherit; padding: 6px 8px; border-radius: 8px;
    border: 1px solid var(--divider-color); background: var(--card-background-color);
    color: var(--primary-text-color); }
  .trip { cursor: pointer; }
  .trip.on { outline: 2px solid var(--primary-color); }
  .message { margin: 0 0 8px; padding: 10px 12px; border-radius: 8px;
    background: var(--secondary-background-color); }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; justify-content: space-between; }
  .pin { width: 36px; height: 36px; border-radius: 50%; border: 3px solid #fff;
    box-shadow: 0 1px 4px rgba(0,0,0,.5); background: #03a9f4 center/cover; color: #fff;
    display: grid; place-items: center; font: 600 15px sans-serif; }
  .avatar, .pin { position: relative; overflow: hidden; }
  .face { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .empty { color: var(--secondary-text-color); padding: 20px; text-align: center; }
`;

let leaflet = null;

/** Escapes text for HTML. */
function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

/** Loads Leaflet once, as the global L, from the integration's own copy. */
function loadLeaflet(base) {
  if (!leaflet) {
    leaflet = new Promise((resolve, reject) => {
      if (window.L) return resolve(window.L);
      const script = document.createElement('script');
      script.src = `${base}/vendor/leaflet/leaflet.js`;
      script.onload = () => resolve(window.L);
      script.onerror = reject;
      document.head.append(script);
    });
  }
  return leaflet;
}

/** Returns "5 min ago" for a time in milliseconds. */
function ago(ms) {
  if (!ms) return 'never';
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : new Date(ms).toLocaleDateString();
}

class NaraHemPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.view = { tab: 'map', days: 7, member: null, trip: null };
    this.households = [];
    this.data = null;
    this.trips = null;
    this.accounts = null;
    this.message = '';
    this.markers = [];
    this.lines = [];
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.start();
  }

  set narrow(narrow) {
    this._narrow = narrow;
    this.shadowRoot.host.classList.toggle('narrow', Boolean(narrow));
  }

  set panel(panel) {
    this.base = panel?.config?.static || '/narahem_frontend';
  }

  connectedCallback() {
    // The member list isn't redrawn on its own, so a half-typed invitation isn't lost.
    this.timer = setInterval(() => this.refresh(this.view.tab !== 'members'), REFRESH_MS);
  }

  disconnectedCallback() {
    clearInterval(this.timer);
  }

  /** Miles or kilometres, as Home Assistant is set up. */
  get imperial() {
    return this._hass?.config?.unit_system?.length === 'mi';
  }

  distance(meters) {
    if (meters == null) return '';
    return this.imperial
      ? `${(meters / 1609.344).toFixed(1)} mi`
      : `${(meters / 1000).toFixed(1)} km`;
  }

  speed(mps) {
    if (mps == null) return '';
    return this.imperial ? `${Math.round(mps * 2.23694)} mph` : `${Math.round(mps * 3.6)} km/h`;
  }

  /** Calls one of the integration's websocket commands for the chosen household. */
  ws(type, extra = {}) {
    return this._hass.callWS({ type, entry_id: this.entry, ...extra });
  }

  async start() {
    this.base = this.base || '/narahem_frontend';
    this.shadowRoot.innerHTML =
      `<style>${STYLE}</style>` +
      `<link rel="stylesheet" href="${this.base}/vendor/leaflet/leaflet.css">` +
      '<div id="root"><div class="empty">Loading…</div></div>';
    this.shadowRoot.addEventListener('click', (event) => this.click(event));
    this.shadowRoot.addEventListener('change', (event) => this.change(event));
    this.shadowRoot.addEventListener('submit', (event) => this.submit(event));
    // Members without a photo still have a photo entity, whose picture fails to load.
    this.shadowRoot.addEventListener(
      'error',
      (event) => event.target.classList?.contains('face') && event.target.remove(),
      true,
    );
    this.households = await this._hass.callWS({ type: 'narahem/households' });
    if (!this.households.length) {
      this.root.innerHTML =
        '<div class="empty">Add the Nära Hem integration first: Settings → Devices &amp; ' +
        'services.</div>';
      return;
    }
    this.entry = this.households[0].entry_id;
    await this.refresh();
  }

  get root() {
    return this.shadowRoot.getElementById('root');
  }

  async refresh(draw = true) {
    if (!this.entry) return;
    try {
      this.data = await this.ws('narahem/household');
    } catch (error) {
      this.message = error.message;
    }
    if (draw) this.render();
  }

  member(id) {
    return this.data?.members.find((m) => m.id === id);
  }

  photo(member) {
    const id = member.entities?.photo;
    return id ? this._hass.states[id]?.attributes?.entity_picture : null;
  }

  /** The member's initial, covered by their photo; a photo that fails to load is removed. */
  avatar(member, cls = 'avatar') {
    const url = this.photo(member);
    const face = url ? `<img class="face" alt="" src="${esc(url)}">` : '';
    return `<div class="${cls}">${esc(member.name[0] || '?')}${face}</div>`;
  }

  render() {
    if (!this.data) return;
    const picker =
      this.households.length > 1
        ? `<select data-change="entry">${this.households
            .map(
              (h) =>
                `<option value="${h.entry_id}"${h.entry_id === this.entry ? ' selected' : ''}>` +
                `${esc(h.title)}</option>`,
            )
            .join('')}</select>`
        : '';
    const tabs = TABS.map(
      ([id, label]) =>
        `<button data-tab="${id}" class="${this.view.tab === id ? 'on' : ''}">${label}</button>`,
    ).join('');
    const message = this.message ? `<p class="message">${esc(this.message)}</p>` : '';
    this.root.innerHTML =
      `<header><ha-menu-button></ha-menu-button><span class="title">Nära Hem · ` +
      `${esc(this.data.household.name)}</span>${picker}</header>` +
      `<nav>${tabs}</nav><main>${message}${this.content()}</main>`;
    const menu = this.root.querySelector('ha-menu-button');
    if (menu) {
      menu.hass = this._hass;
      menu.narrow = this._narrow;
    }
    if (this.view.tab !== 'members') this.drawMap();
  }

  content() {
    if (this.view.tab === 'trips') return this.tripsView();
    if (this.view.tab === 'members') return this.membersView();
    const people = this.data.members.length
      ? this.data.members.map((m) => this.personCard(m)).join('')
      : '<div class="empty">Home Assistant doesn\'t see anyone yet. Pick who it shows on the ' +
        "Members tab, or on the key in Nära Hem's Admin settings.</div>";
    return (
      `<div class="split"><div class="map card" id="map-slot"></div>` +
      `<div class="list">${people}</div></div>`
    );
  }

  personCard(m) {
    const where = !m.sharing
      ? 'Not sharing location'
      : m.place?.name || (m.location ? 'Away' : 'No location yet');
    const chips = [];
    if (m.driving) {
      chips.push(`<span class="chip drive">Driving ${this.speed(m.location?.speed_mps)}</span>`);
    }
    if (m.location?.battery != null) {
      chips.push(`<span class="chip">🔋 ${Math.round(m.location.battery)}%</span>`);
    }
    if (m.last_trip) {
      chips.push(`<span class="chip">Last trip ${this.distance(m.last_trip.distance_m)}</span>`);
    }
    const ring = m.phone?.can_ring ? `<button class="act" data-ring="${m.id}">Ring</button>` : '';
    return (
      `<div class="card person" data-focus="${m.id}">${this.avatar(m)}<div>` +
      `<div class="name">${esc(m.name)}</div><div class="sub">${esc(where)} · ` +
      `${ago(m.location?.captured_at)}</div><div>${chips.join('')}</div></div>${ring}</div>`
    );
  }

  tripsView() {
    const members = this.data.members;
    if (!members.length) return '<div class="empty">No one to show trips for yet.</div>';
    if (!this.view.member || !this.member(this.view.member)) {
      this.view.member = members[0].id;
      this.loadTrips();
    }
    const who = members
      .map(
        (m) =>
          `<option value="${m.id}"${m.id === this.view.member ? ' selected' : ''}>` +
          `${esc(m.name)}</option>`,
      )
      .join('');
    const range = RANGES.map(
      ([days, label]) =>
        `<option value="${days}"${days === this.view.days ? ' selected' : ''}>${label}</option>`,
    ).join('');
    let list = '<div class="empty">Loading trips…</div>';
    if (this.trips) {
      list = this.trips.length
        ? this.trips.map((t) => this.tripCard(t)).join('')
        : '<div class="empty">No trips in this time.</div>';
    }
    return (
      `<div class="controls"><select data-change="member">${who}</select>` +
      `<select data-change="days">${range}</select></div>` +
      `<div class="split"><div class="map card" id="map-slot"></div>` +
      `<div class="list">${list}</div></div>`
    );
  }

  tripCard(t) {
    const start = new Date(t.started_at);
    const minutes = Math.max(1, Math.round((t.ended_at - t.started_at) / 60000));
    const from = t.start || 'Somewhere';
    const to = t.end || 'somewhere';
    return (
      `<div class="card trip${this.view.trip === t.id ? ' on' : ''}" data-trip="${t.id}">` +
      `<div class="name">${esc(from)} → ${esc(to)}</div>` +
      `<div class="sub">${start.toLocaleDateString()} ${start.toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      })} · ${minutes} min · ${this.distance(t.distance_m)} · top ` +
      `${this.speed(t.max_speed_mps)}</div></div>`
    );
  }

  membersView() {
    if (!this.data.manage) {
      return (
        '<div class="card">Home Assistant can show members but not manage them. To invite ' +
        "and remove members from here, open Nära Hem's <b>Admin settings → Home Assistant</b> " +
        'and tick <b>Can invite and remove members</b> on this key.</div>'
      );
    }
    if (!this.accounts) {
      this.loadAccounts();
      return '<div class="empty">Loading members…</div>';
    }
    const rows = this.accounts.map((a) => this.accountCard(a)).join('');
    return (
      `<form class="card controls" data-form="invite"><input name="contact" required ` +
      `placeholder="Email address or phone number" size="30">` +
      `<button class="act">Invite</button></form><div class="list">${rows}</div>`
    );
  }

  accountCard(a) {
    const name = a.name || a.email || a.phone || 'Member';
    const contact = [a.email, a.phone].filter(Boolean).join(' · ');
    let status = '<span class="chip">Active</span>';
    if (a.role === 'admin') status = '<span class="chip">Administrator</span>';
    else if (a.status === 'pending') status = '<span class="chip">Invitation sent</span>';
    else if (a.status === 'revoked') status = '<span class="chip bad">Removed</span>';
    else if (!a.confirmed) status = '<span class="chip">Waiting for their code</span>';
    const phones = a.phones
      .filter((p) => p.status !== 'revoked')
      .map((p) => `${p.platform === 'ios' ? 'iPhone' : 'Android'} · seen ${ago(p.seen * 1000)}`)
      .join(', ');
    const actions = [];
    // Someone without a name yet (no profile from their phone) can't be shown in Home Assistant.
    if (a.status === 'active' && a.name) {
      actions.push(
        `<label class="sub"><input type="checkbox" data-show="${a.id}"` +
          `${a.shown ? ' checked' : ''}> Show in Home Assistant</label>`,
      );
    }
    if (a.status === 'pending') {
      actions.push(`<button class="act" data-resend="${a.id}">Resend invitation</button>`);
    }
    if (a.role !== 'admin' && a.status !== 'revoked') {
      actions.push(`<button class="act danger" data-revoke="${a.id}">Remove</button>`);
    }
    return (
      `<div class="card"><div class="row"><div><div class="name">${esc(name)} ${status}</div>` +
      `<div class="sub">${esc(contact)}${phones ? ' · ' + esc(phones) : ''}</div></div>` +
      `<div class="row">${actions.join('')}</div></div></div>`
    );
  }

  async loadTrips() {
    this.trips = null;
    try {
      const result = await this.ws('narahem/trips', {
        member_id: this.view.member,
        days: this.view.days,
      });
      this.trips = result.trips;
    } catch (error) {
      this.trips = [];
      this.message = error.message;
    }
    this.view.trip = this.trips[0]?.id || null;
    this.render();
  }

  async loadAccounts() {
    try {
      this.accounts = await this.ws('narahem/accounts');
    } catch (error) {
      this.accounts = [];
      this.message = error.message;
    }
    this.render();
  }

  /** Puts the map in its slot, creating it once, then draws people or the chosen trips. */
  async drawMap() {
    const slot = this.shadowRoot.getElementById('map-slot');
    if (!slot) return;
    const L = await loadLeaflet(this.base);
    if (!this.mapElement) {
      this.mapElement = document.createElement('div');
      this.mapElement.style.cssText = 'width:100%;height:100%;min-height:320px';
    }
    slot.append(this.mapElement);
    if (!this.map) {
      this.map = L.map(this.mapElement, { zoomControl: true });
      // Home Assistant pages send no referrer, which OpenStreetMap's tile servers refuse.
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        referrerPolicy: 'strict-origin-when-cross-origin',
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
      }).addTo(this.map);
      this.map.setView([this._hass.config.latitude, this._hass.config.longitude], 12);
    }
    this.map.invalidateSize();
    for (const layer of [...this.markers, ...this.lines]) layer.remove();
    this.markers = [];
    this.lines = [];
    if (this.view.tab === 'trips') this.drawTrips(L);
    else this.drawPeople(L);
  }

  drawPeople(L) {
    const points = [];
    for (const m of this.data.members) {
      if (!m.location) continue;
      const html = this.avatar(m, 'pin');
      const icon = L.divIcon({ html, className: '', iconSize: [36, 36], iconAnchor: [18, 18] });
      const where = [m.location.lat, m.location.lon];
      this.markers.push(L.marker(where, { icon, title: m.name }).addTo(this.map));
      if (m.location.accuracy > 30) {
        this.markers.push(
          L.circle(where, { radius: m.location.accuracy, weight: 1, fillOpacity: 0.1 }).addTo(
            this.map,
          ),
        );
      }
      points.push(where);
    }
    if (points.length && !this.fitted) {
      this.map.fitBounds(points, { padding: [60, 60], maxZoom: 15 });
      this.fitted = true;
    }
  }

  drawTrips(L) {
    let chosen = null;
    if (!this.trips?.length) return;
    for (const t of this.trips) {
      if (!t.route?.length) continue;
      const on = t.id === this.view.trip;
      const line = L.polyline(t.route, {
        color: on ? '#03a9f4' : '#888',
        weight: on ? 5 : 2,
        opacity: on ? 0.9 : 0.4,
      }).addTo(this.map);
      if (on) chosen = line;
      this.lines.push(line);
    }
    if (chosen) {
      chosen.bringToFront();
      this.map.fitBounds(chosen.getBounds(), { padding: [40, 40] });
    }
  }

  async act(work, done) {
    this.message = 'Working…';
    this.render();
    try {
      const result = await work();
      this.message = done(result);
    } catch (error) {
      this.message = error.message;
    }
    this.accounts = null;
    await this.refresh();
  }

  click(event) {
    const target = event.target.closest(
      '[data-tab],[data-ring],[data-trip],[data-resend],[data-revoke],[data-focus]',
    );
    if (!target) return;
    const { tab, ring, trip, resend, revoke, focus } = target.dataset;
    if (tab) {
      this.view.tab = tab;
      this.message = '';
      this.fitted = false;
      if (tab === 'members') this.accounts = null;
      this.render();
    } else if (ring) {
      const name = this.member(ring)?.name;
      this.act(
        () => this.ws('narahem/ring', { member_id: ring }),
        () => `Ringing ${name}'s phone.`,
      );
    } else if (trip) {
      this.view.trip = trip;
      this.render();
    } else if (resend) {
      this.act(
        () => this.ws('narahem/resend', { account_id: resend }),
        () => 'Invitation sent again.',
      );
    } else if (revoke) {
      const account = this.accounts?.find((a) => a.id === revoke);
      const name = account?.name || account?.email || account?.phone || 'this member';
      const question =
        `Remove ${name}? Their sign-in and phones stop working straight away. You can invite ` +
        'them again later.';
      if (!confirm(question)) return;
      this.act(
        () => this.ws('narahem/revoke', { account_id: revoke }),
        () =>
          `${name} was removed and their phones stopped working. Next time you open Nära Hem ` +
          'in a browser as the administrator, it offers to tidy up the encryption list too.',
      );
    } else if (focus) {
      const where = this.member(focus)?.location;
      if (where && this.map) this.map.setView([where.lat, where.lon], 16);
    }
  }

  change(event) {
    const { change, show } = event.target.dataset;
    if (change === 'entry') {
      this.entry = event.target.value;
      this.view.member = null;
      this.fitted = false;
      this.accounts = null;
      this.refresh();
    } else if (change === 'member') {
      this.view.member = event.target.value;
      this.loadTrips();
    } else if (change === 'days') {
      this.view.days = Number(event.target.value);
      this.loadTrips();
    } else if (show) {
      const members = this.accounts
        .filter((a) => (a.id === show ? event.target.checked : a.shown))
        .map((a) => a.id);
      this.act(
        () => this.ws('narahem/show', { members }),
        () => 'Saved. Home Assistant updates its devices in a moment.',
      );
    }
  }

  submit(event) {
    event.preventDefault();
    if (event.target.dataset.form !== 'invite') return;
    const contact = new FormData(event.target).get('contact').trim();
    this.act(
      () => this.ws('narahem/invite', { contact }),
      () =>
        `Invitation sent to ${contact}. When they've joined with their phone, they show up ` +
        'here and on the map.',
    );
  }
}

customElements.define('narahem-panel', NaraHemPanel);
