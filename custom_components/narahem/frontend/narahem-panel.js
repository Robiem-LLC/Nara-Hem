// Nära Hem's page in Home Assistant's sidebar: the household like Nära Hem's web app. Everyone
// on a map, their trips with routes, and the member list, where a key allowed to manage members
// can invite, re-invite and revoke them. It talks to Home Assistant's websocket (panel.py), never
// to the Nära Hem server directly.

const TABS = [
  ['map', 'Map'],
  ['trips', 'Trips'],
  ['places', 'Places'],
  ['members', 'Members'],
  ['settings', 'Settings'],
];

// Tabs with a map.
const MAP_TABS = ['map', 'trips', 'places'];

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
  header a.open { color: inherit; font-size: 14px; text-decoration: none; white-space: nowrap;
    border: 1px solid currentColor; border-radius: 16px; padding: 4px 12px; opacity: .9; }
  header a.open:hover { opacity: 1; }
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
  form.place { display: grid; gap: 8px; }
  form.place input { font: inherit; padding: 6px 8px; }
  form.place .row input { flex: 1; }
  .card.on { outline: 2px solid var(--primary-color); }
  .settings { display: grid; gap: 12px; max-width: 760px; }
  .settings h3 { margin: 0 0 4px; font-size: 16px; }
  .settings form { display: grid; gap: 8px; grid-template-columns: max-content 1fr; align-items: center; }
  .settings form > .row, .settings form > p { grid-column: 1 / -1; margin: 0; }
  .settings input, .settings select { font: inherit; padding: 6px 8px; }
  .ok { color: var(--success-color, #43a047); }
  .bad { color: var(--error-color, #db4437); }
`;

// The same dark style as Nära Hem's web app, used when Home Assistant is in dark mode.
const GOOGLE_DARK = [
  { elementType: 'geometry', stylers: [{ color: '#1f2a36' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1f2a36' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a96a8' }] },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#c3ccd8' }],
  },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#7c8797' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1d3330' }] },
  {
    featureType: 'landscape.man_made',
    elementType: 'geometry.fill',
    stylers: [{ color: '#2a3646' }],
  },
  {
    featureType: 'landscape.man_made',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#3b4859' }],
  },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#334155' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#1a2330' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#9aa6b6' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#475569' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#cbd5e1' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#263241' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f1b2b' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#4b5b70' }] },
];

const ROUTE_COLOR = '#03a9f4';
const PLACE_COLOR = '#ff9800';
let leaflet = null;
let googleLoad = null;
let googleRefused = null;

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

/**
 * Loads Google Maps once and returns the google.maps namespace. refused is called if Google
 * later turns the key down, for example because this address isn't in its website restrictions.
 */
function loadGoogle(key, refused) {
  googleRefused = refused;
  if (!googleLoad) {
    googleLoad = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const url = new URL('https://maps.googleapis.com/maps/api/js');
      url.search = new URLSearchParams({ key, callback: 'naraHemGoogleReady', v: 'quarterly' });
      window.naraHemGoogleReady = () => resolve(window.google.maps);
      window.gm_authFailure = () => googleRefused?.();
      script.src = url.href;
      script.async = true;
      script.onerror = () => {
        googleLoad = null;
        script.remove();
        reject(new Error('Google Maps could not load.'));
      };
      document.head.append(script);
    });
  }
  return googleLoad;
}

/**
 * Lets Google see which address uses the key, so its website restrictions work. Home Assistant
 * sends no referrer; this sends only the address, without the page, and only while the page is
 * open. Returns a function that puts Home Assistant's own setting back.
 */
function sendOrigin() {
  const own = document.querySelector('meta[name="referrer"]')?.content || 'same-origin';
  const meta = document.createElement('meta');
  meta.name = 'referrer';
  meta.content = 'strict-origin-when-cross-origin';
  document.head.append(meta);
  return () => {
    meta.remove();
    const back = document.createElement('meta');
    back.name = 'referrer';
    back.content = own;
    document.head.append(back);
    back.remove();
  };
}

/** Returns an element made from HTML. */
function element(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content.firstElementChild;
}

/** An OpenStreetMap map, drawn with Leaflet, with the few things the page needs. */
function leafletMap(L, container, center) {
  const map = L.map(container, { zoomControl: true });
  // Home Assistant pages send no referrer, which OpenStreetMap's tile servers refuse.
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    referrerPolicy: 'strict-origin-when-cross-origin',
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
  }).addTo(map);
  map.setView(center, 12);
  return {
    person(where, html, title) {
      const icon = L.divIcon({ html, className: '', iconSize: [36, 36], iconAnchor: [18, 18] });
      return L.marker(where, { icon, title }).addTo(map);
    },
    circle(where, radius) {
      return L.circle(where, { radius, weight: 1, fillOpacity: 0.1 }).addTo(map);
    },
    line(points, on) {
      const line = L.polyline(points, {
        color: on ? ROUTE_COLOR : '#888',
        weight: on ? 5 : 2,
        opacity: on ? 0.9 : 0.4,
      }).addTo(map);
      if (on) line.bringToFront();
      return line;
    },
    place(where, radius, label, on, color = PLACE_COLOR) {
      const circle = L.circle(where, {
        radius,
        color,
        weight: on ? 3 : 1,
        fillOpacity: on ? 0.25 : 0.1,
      }).addTo(map);
      if (label) circle.bindTooltip(label);
      return circle;
    },
    marker(where) {
      return L.circleMarker(where, { radius: 6, color: PLACE_COLOR, fillOpacity: 1 }).addTo(map);
    },
    onClick(callback) {
      map.on('click', (event) => callback([event.latlng.lat, event.latlng.lng]));
    },
    fit(points, padding, maxZoom) {
      map.fitBounds(points, { padding: [padding, padding], maxZoom });
    },
    focus(where, zoom) {
      map.setView(where, zoom);
    },
    resize() {
      map.invalidateSize();
    },
    remove() {
      map.remove();
    },
  };
}

/** A Google map with the same few things as leafletMap. */
function googleMap(maps, container, center, dark) {
  const at = (p) => ({ lat: p[0], lng: p[1] });
  const map = new maps.Map(container, {
    center: at(center),
    zoom: 12,
    maxZoom: 19,
    gestureHandling: 'greedy',
    mapTypeControl: false,
    streetViewControl: false,
    styles: dark ? GOOGLE_DARK : null,
    backgroundColor: dark ? '#1f2a36' : undefined,
  });
  /** A member's photo on the map; the classic API has no HTML markers. */
  class Person extends maps.OverlayView {
    constructor(where, html, title) {
      super();
      this.where = new maps.LatLng(where[0], where[1]);
      this.pin = element(html);
      this.pin.title = title;
      this.pin.style.position = 'absolute';
      this.pin.style.transform = 'translate(-50%, -50%)';
      this.setMap(map);
    }

    onAdd() {
      this.getPanes().overlayMouseTarget.append(this.pin);
    }

    draw() {
      const pixel = this.getProjection().fromLatLngToDivPixel(this.where);
      if (pixel) {
        this.pin.style.left = `${pixel.x}px`;
        this.pin.style.top = `${pixel.y}px`;
      }
    }

    onRemove() {
      this.pin.remove();
    }

    remove() {
      this.setMap(null);
    }
  }
  const removable = (shape) => ({ remove: () => shape.setMap(null) });
  return {
    person(where, html, title) {
      return new Person(where, html, title);
    },
    circle(where, radius) {
      return removable(
        new maps.Circle({
          map,
          center: at(where),
          radius,
          strokeColor: ROUTE_COLOR,
          strokeWeight: 1,
          fillColor: ROUTE_COLOR,
          fillOpacity: 0.1,
          clickable: false,
        }),
      );
    },
    line(points, on) {
      return removable(
        new maps.Polyline({
          map,
          path: points.map(at),
          strokeColor: on ? ROUTE_COLOR : '#888',
          strokeWeight: on ? 5 : 2,
          strokeOpacity: on ? 0.9 : 0.4,
          zIndex: on ? 2 : 1,
        }),
      );
    },
    place(where, radius, label, on, color = PLACE_COLOR) {
      return removable(
        new maps.Circle({
          map,
          center: at(where),
          radius,
          strokeColor: color,
          strokeWeight: on ? 3 : 1,
          fillColor: color,
          fillOpacity: on ? 0.25 : 0.1,
          clickable: false,
        }),
      );
    },
    marker(where) {
      return removable(new maps.Marker({ map, position: at(where) }));
    },
    onClick(callback) {
      map.addListener('click', (event) => callback([event.latLng.lat(), event.latLng.lng()]));
    },
    fit(points, padding, maxZoom) {
      const bounds = new maps.LatLngBounds();
      for (const p of points) bounds.extend(at(p));
      maps.event.addListenerOnce(map, 'idle', () => {
        if (map.getZoom() > maxZoom) map.setZoom(maxZoom);
      });
      map.fitBounds(bounds, padding);
    },
    focus(where, zoom) {
      map.setCenter(at(where));
      map.setZoom(zoom);
    },
    resize() {},
    remove() {
      maps.event.clearInstanceListeners(map);
      container.replaceChildren();
    },
  };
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
    this.layers = [];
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
    // The member list and a place being edited aren't redrawn on their own, so nothing
    // half-typed is lost.
    this.timer = setInterval(
      () => this.refresh(MAP_TABS.includes(this.view.tab) && !this.draft && !this.copy),
      REFRESH_MS,
    );
    if (this.maps?.provider === 'google' && !this.googleFailed) {
      this.restoreReferrer ??= sendOrigin();
    }
  }

  disconnectedCallback() {
    clearInterval(this.timer);
    this.restoreReferrer?.();
    this.restoreReferrer = null;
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
    this.shadowRoot.addEventListener('input', (event) => this.input(event));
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
      // The same map as the web app: Google Maps when the server has a key.
      this.maps ??= await this.ws('narahem/maps').catch(() => ({ provider: 'openstreetmap' }));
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
      `${esc(this.data.household.name)}</span>${picker}${this.openLink()}</header>` +
      `<nav>${tabs}</nav><main>${message}${this.content()}</main>`;
    const menu = this.root.querySelector('ha-menu-button');
    if (menu) {
      menu.hass = this._hass;
      menu.narrow = this._narrow;
    }
    if (MAP_TABS.includes(this.view.tab)) this.drawMap();
  }

  /** A link to the household's own web app, for what stays there, like approving browsers. */
  openLink() {
    const address = this.data.household.address;
    return /^https?:\/\//.test(address || '')
      ? `<a class="open" href="${esc(address)}" target="_blank" rel="noopener">Open Nära Hem ↗</a>`
      : '';
  }

  content() {
    if (this.view.tab === 'trips') return this.tripsView();
    if (this.view.tab === 'members') return this.membersView();
    if (this.view.tab === 'places') return this.placesView();
    if (this.view.tab === 'settings') return this.settingsView();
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

  /** Metres or feet, as Home Assistant is set up, for a place's radius. */
  radius(meters) {
    return this.imperial ? `${Math.round(meters * 3.28084)} ft` : `${Math.round(meters)} m`;
  }

  placesView() {
    const manage = this.data.manage;
    const places = [...(this.data.places || [])].sort((a, b) => a.name.localeCompare(b.name));
    const cards = places.map((p) => {
      const actions = manage
        ? `<div class="row"><button class="act" data-edit-place="${p.id}">Edit</button>` +
          `<button class="act danger" data-delete-place="${p.id}">Delete</button></div>`
        : '';
      return (
        `<div class="card${this.view.place === p.id ? ' on' : ''}" data-focus-place="${p.id}">` +
        `<div class="row"><div><div class="name">${esc(p.name)}</div>` +
        `<div class="sub">${this.radius(p.radius)} around the center</div></div>${actions}` +
        '</div></div>'
      );
    });
    let top;
    if (this.draft) {
      top = this.placeForm();
    } else if (this.copy) {
      top = this.copyForm();
    } else if (manage) {
      top =
        '<div class="controls"><button class="act" data-add-place>Add a place</button>' +
        '<button class="act" data-copy="from">Copy from Home Assistant zones</button>' +
        '<button class="act" data-copy="to">Copy to Home Assistant zones</button></div>';
    } else {
      top =
        '<div class="card">To add or change places from here, open Nära Hem\'s <b>Admin ' +
        'settings → Home Assistant</b> and tick <b>Can manage members, places and settings</b> on this ' +
        'key.</div>';
    }
    const list = cards.length ? cards.join('') : '<div class="empty">No saved places yet.</div>';
    return (
      `<div class="split"><div class="map card" id="map-slot"></div>` +
      `<div class="list">${top}${list}</div></div>`
    );
  }

  /** Home Assistant's zones, with its Home zone named Home. */
  zones() {
    return Object.values(this._hass.states)
      .filter((s) => s.entity_id.startsWith('zone.') && s.attributes.latitude != null)
      .map((s) => ({
        id: s.entity_id,
        name: s.entity_id === 'zone.home' ? 'Home' : s.attributes.friendly_name || s.entity_id,
        lat: s.attributes.latitude,
        lon: s.attributes.longitude,
        radius: s.attributes.radius || 100,
      }));
  }

  /**
   * What can be copied: zones without a place of the same name, or places without a zone of
   * the same name. A name match counts as already copied.
   */
  copyChoices(direction) {
    const key = (name) => name.trim().toLowerCase();
    const zones = this.zones();
    const places = this.data.places || [];
    const taken = new Set((direction === 'from' ? places : zones).map((x) => key(x.name)));
    const choices = direction === 'from' ? zones : places;
    return choices
      .filter((x) => !taken.has(key(x.name)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  copyForm() {
    const { direction, items, picked } = this.copy;
    const from = direction === 'from';
    const intro = from
      ? 'Pick the Home Assistant zones to save as Nära Hem places. They show in blue on the map.'
      : 'Pick the Nära Hem places to add to Home Assistant as zones.';
    const rows = items.length
      ? items
          .map(
            (x) =>
              `<label class="sub"><input type="checkbox" data-pick="${esc(x.id)}"` +
              `${picked.has(x.id) ? ' checked' : ''}> ${esc(x.name)} · ${this.radius(x.radius)}` +
              '</label>',
          )
          .join('')
      : `<div class="sub">${
          from
            ? 'Every zone already has a Nära Hem place with the same name.'
            : 'Every place already has a Home Assistant zone with the same name.'
        }</div>`;
    return (
      `<div class="card place"><div class="name">Copy ${from ? 'from' : 'to'} Home Assistant ` +
      `zones</div><div class="sub">${intro} This copies them once; later changes aren't ` +
      `kept in step.</div>${rows}<div class="row">` +
      (items.length ? '<button class="act" data-copy-go>Copy</button>' : '') +
      '<button class="act" data-copy-cancel>Cancel</button></div></div>'
    );
  }

  /** Copies the picked zones or places one by one and says what happened to each. */
  async copyPicked() {
    const { direction, items, picked } = this.copy;
    const chosen = items.filter((x) => picked.has(x.id));
    const done = [];
    const failed = [];
    if (!chosen.length) return;
    this.copy = null;
    this.message = 'Copying…';
    this.render();
    for (const x of chosen) {
      try {
        if (direction === 'from') {
          await this.ws('narahem/save_place', {
            name: x.name.slice(0, 80),
            lat: Number(x.lat.toFixed(6)),
            lon: Number(x.lon.toFixed(6)),
            radius: Math.min(10000, Math.max(1, Math.round(x.radius))),
          });
        } else {
          await this._hass.callWS({
            type: 'zone/create',
            name: x.name,
            latitude: x.lat,
            longitude: x.lon,
            radius: x.radius,
            icon: 'mdi:map-marker-radius',
          });
        }
        done.push(x.name);
      } catch (error) {
        failed.push(`${x.name} (${error.message})`);
      }
    }
    const where = direction === 'from' ? 'Nära Hem places' : 'Home Assistant zones';
    this.message =
      (done.length ? `Copied to ${where}: ${done.join(', ')}.` : '') +
      (failed.length ? ` Not copied: ${failed.join('; ')}.` : '');
    await this.refresh();
  }

  placeForm() {
    const d = this.draft;
    const unit = this.imperial ? 'feet' : 'metres';
    const size = this.imperial ? Math.round(d.radius * 3.28084) : Math.round(d.radius);
    const where =
      d.lat == null
        ? 'Search for an address, or click the map where the place is.'
        : `Center ${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}. Click the map to move it.`;
    return (
      `<form class="card place" data-form="place">` +
      `<div class="name">${d.id ? 'Edit place' : 'Add a place'}</div>` +
      `<input name="name" required maxlength="80" placeholder="Name, like Home or School" ` +
      `value="${esc(d.name)}" data-draft="name">` +
      `<div class="row"><input name="address" placeholder="Street address or landmark">` +
      `<button type="button" class="act" data-find-address>Find</button></div>` +
      `<div class="sub" id="place-where">${esc(where)}</div>` +
      `<label class="sub">Radius (${unit}) <input name="radius" type="number" min="1" ` +
      `max="${this.imperial ? 32808 : 10000}" required value="${size}" data-draft="radius"></label>` +
      `<div class="row"><button class="act">Save</button>` +
      `<button type="button" class="act" data-cancel-place>Cancel</button></div></form>`
    );
  }

  /** Redraws the place being edited and its center text, without redrawing the form. */
  draftMoved() {
    const where = this.shadowRoot.getElementById('place-where');
    if (where && this.draft.lat != null) {
      where.textContent =
        `Center ${this.draft.lat.toFixed(5)}, ${this.draft.lon.toFixed(5)}. ` +
        'Click the map to move it.';
    }
    this.drawMap();
  }

  savePlace() {
    const d = this.draft;
    if (d.lat == null) {
      this.message = 'Search for an address or click the map to set where the place is.';
      this.render();
      return;
    }
    const place = {
      name: d.name.trim(),
      lat: Number(d.lat.toFixed(6)),
      lon: Number(d.lon.toFixed(6)),
      radius: Math.min(10000, Math.max(1, Math.round(d.radius))),
    };
    this.act(
      async () => {
        await this.ws('narahem/save_place', d.id ? { place_id: d.id, ...place } : place);
        this.draft = null;
      },
      () => `${place.name} was saved. Phones get it on their next update.`,
    );
  }

  /** Finds an address with Google when the map is Google's, else with OpenStreetMap. */
  async findAddress() {
    const query = this.shadowRoot.querySelector('form.place [name=address]')?.value.trim();
    let found = null;
    if (!query) return;
    const where = this.shadowRoot.getElementById('place-where');
    where.textContent = 'Searching…';
    if (window.google?.maps?.Geocoder && this.maps?.provider === 'google' && !this.googleFailed) {
      try {
        const { results } = await new window.google.maps.Geocoder().geocode({ address: query });
        const at = results[0]?.geometry.location;
        if (at) found = [at.lat(), at.lng()];
      } catch {
        // The key may not allow geocoding; OpenStreetMap is tried next.
      }
    }
    if (!found) {
      try {
        const url = new URL('https://nominatim.openstreetmap.org/search');
        url.search = new URLSearchParams({ q: query, format: 'jsonv2', limit: '1' });
        const response = await fetch(url, { referrerPolicy: 'strict-origin-when-cross-origin' });
        const [first] = await response.json();
        if (first) found = [Number(first.lat), Number(first.lon)];
      } catch {
        found = null;
      }
    }
    if (!found) {
      where.textContent = "Couldn't find that address. Try another, or click the map.";
      return;
    }
    [this.draft.lat, this.draft.lon] = found;
    this.draftFocus = true;
    this.draftMoved();
  }

  settingsView() {
    if (!this.data.manage) {
      return (
        '<div class="card">To change email, text message and storage settings from here, open ' +
        "Nära Hem's <b>Admin settings → Home Assistant</b> and tick <b>Can manage members, " +
        'places and settings</b> on this key.</div>'
      );
    }
    if (!this.settings) {
      this.loadSettings();
      return '<div class="empty">Loading settings…</div>';
    }
    const { mail, texting, storage, push } = this.settings;
    return (
      `<div class="settings">${this.mailCard(mail)}${this.textCard(texting)}` +
      `${this.storageCard(storage)}${this.pushCard(push)}` +
      '<p class="sub">The administrator password, push setup and approving browsers stay in ' +
      "Nära Hem's own Admin settings.</p></div>"
    );
  }

  mailCard(mail) {
    let status = '<span class="bad">Not set up. Invitations and codes can\'t be emailed.</span>';
    if (mail.configured) {
      status = mail.tested
        ? '<span class="ok">Working: the last test email was sent.</span>'
        : 'Saved, not tested yet. Send a test email.';
    }
    if (mail.pending) status += ` ${mail.pending} waiting to send.`;
    const field = (name, label, value = '', extra = '') =>
      `<label for="mail-${name}">${label}</label>` +
      `<input id="mail-${name}" name="${name}" value="${esc(value)}" ${extra}>`;
    const tls = mail.mode === 'tls';
    return (
      `<div class="card"><h3>Email</h3><p class="sub">${status}</p>` +
      '<form data-form="mail">' +
      field('sender', 'From address', mail.sender, 'type="email" required') +
      field('host', 'Mail server', mail.host, 'required placeholder="smtp.example.com"') +
      field('port', 'Port', mail.port || 587, 'type="number" min="1" max="65535" required') +
      '<label for="mail-mode">Security</label><select id="mail-mode" name="mode">' +
      `<option value="starttls"${tls ? '' : ' selected'}>STARTTLS (usually port 587)</option>` +
      `<option value="tls"${tls ? ' selected' : ''}>TLS (usually port 465)</option></select>` +
      field('username', 'Username', mail.username) +
      field(
        'password',
        'Password',
        '',
        `type="password" autocomplete="new-password"${
          mail.configured ? ' placeholder="Leave blank to keep the saved one"' : ''
        }`,
      ) +
      '<div class="row"><button class="act">Save</button>' +
      (mail.configured
        ? '<button type="button" class="act" data-setting="mail_test">Send a test email</button>'
        : '') +
      '</div></form></div>'
    );
  }

  textCard(t) {
    let status = 'Off. Invitations by phone number need text messages.';
    if (t.enabled) {
      status = `<span class="ok">On</span>, with ${esc(t.provider)} key ${esc(t.key_hint || '')}`;
      if (t.quota != null) status += ` · ${t.quota} texts left`;
    }
    if (t.error) status += ` <span class="bad">${esc(t.error)}</span>`;
    const fromServer = t.source === 'environment';
    const key = fromServer
      ? '<p class="sub">The key comes from the server\'s settings, so it can\'t be changed here.</p>'
      : '<label for="text-key">Textbelt key</label>' +
        '<input id="text-key" name="key" type="password" autocomplete="off" required ' +
        `placeholder="${t.enabled ? 'A new key replaces the saved one' : 'Paste your key'}">` +
        '<div class="row"><button class="act">Save key</button>' +
        (t.enabled
          ? '<button type="button" class="act" data-setting="texting_check">Check credit</button>' +
            '<button type="button" class="act danger" data-text-off>Turn off</button>'
          : '') +
        '</div>';
    const test = t.enabled
      ? '<form data-form="text-test"><label for="text-phone">Test number</label>' +
        '<input id="text-phone" name="phone" type="tel" required placeholder="+1 555 123 4567">' +
        '<div class="row"><button class="act">Send a test text</button></div>' +
        `<p class="sub"><label><input type="checkbox" data-text-links${
          t.links_allowed ? ' checked' : ''
        }> Textbelt has approved this server's address, so texts can name it plainly ` +
        `(${esc(t.texted_address)})</label></p></form>`
      : '';
    return (
      `<div class="card"><h3>Text messages</h3><p class="sub">${status}</p>` +
      `<form data-form="texting">${key}</form>${test}</div>`
    );
  }

  storageCard(st) {
    const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;
    const days = Array.from({ length: 14 }, (_, i) => i + 1)
      .map(
        (d) =>
          `<option value="${d}"${d === st.retention_days ? ' selected' : ''}>` +
          `${d} day${d === 1 ? '' : 's'}</option>`,
      )
      .join('');
    const cleaned = st.last_cleanup ? ` Last cleanup ${ago(st.last_cleanup * 1000)}.` : '';
    return (
      '<div class="card"><h3>Storage and history</h3>' +
      `<p class="sub">${st.records} encrypted records use ${mb(st.bytes)} of ` +
      `${mb(st.quota_bytes)}.${cleaned} Places and profiles are kept until they're changed.</p>` +
      '<form data-form="retention"><label for="retention">Keep locations and trips for</label>' +
      `<select id="retention" name="days">${days}</select>` +
      '<div class="row"><button class="act">Save</button></div></form></div>'
    );
  }

  pushCard(push) {
    const relays = push.relays
      .map(
        (r) =>
          `${esc(r.name)}: ${
            r.registered
              ? '<span class="ok">connected</span>'
              : `<span class="bad">not connected</span>${
                  r.last_error ? ' (' + esc(r.last_error) + ')' : ''
                }`
          }`,
      )
      .join(' · ');
    const working = push.relays.every((r) => r.registered) && push.registered > 0;
    return (
      '<div class="card"><h3>Push notifications</h3>' +
      `<p class="sub">${
        working ? '<span class="ok">Working.</span> ' : ''
      }${relays || 'No push relays set up.'}</p>` +
      `<p class="sub">${push.registered} of ${push.devices} phones and browsers can get ` +
      'notifications.</p><div class="row"><button class="act" data-setting="push_test">' +
      'Send a test notification to my phones</button></div></div>'
    );
  }

  async loadSettings() {
    try {
      this.settings = await this.ws('narahem/settings');
    } catch (error) {
      this.settings = null;
      this.message = error.message;
      this.view.tab = 'map';
    }
    this.render();
  }

  /** Changes or tests a setting, then shows the server's answer and the settings again. */
  async setting(action, payload, done) {
    this.message = 'Working…';
    this.render();
    try {
      const result = await this.ws('narahem/change_setting', { action, payload });
      this.message = done(result);
    } catch (error) {
      this.message = error.message;
    }
    this.settings = null;
    this.render();
  }

  membersView() {
    if (!this.data.manage) {
      return (
        '<div class="card">Home Assistant can show members but not manage them. To invite ' +
        "and remove members from here, open Nära Hem's <b>Admin settings → Home Assistant</b> " +
        'and tick <b>Can manage members, places and settings</b> on this key.</div>'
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
      `<button class="act">Invite</button></form>` +
      `<label class="card sub"><input type="checkbox" data-everyone` +
      `${this.everyone ? ' checked' : ''}> Show everyone in Home Assistant, including people ` +
      `who join later</label><div class="list">${rows}</div>`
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
    if (a.status === 'active' && a.name && !this.everyone) {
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
      const result = await this.ws('narahem/accounts');
      this.accounts = result.accounts;
      this.everyone = Boolean(result.everyone);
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
    if (!this.mapElement) {
      this.mapElement = document.createElement('div');
      this.mapElement.style.cssText = 'width:100%;height:100%;min-height:320px';
    }
    slot.append(this.mapElement);
    this.mapReady ??= this.createMap();
    const map = await this.mapReady;
    if (!map || map !== this.map) return;
    map.resize();
    for (const layer of this.layers) layer.remove();
    this.layers = [];
    if (this.view.tab === 'trips') this.drawTrips();
    else if (this.view.tab === 'places') this.drawPlaces();
    else this.drawPeople();
  }

  drawPlaces() {
    const points = [];
    for (const p of this.data.places || []) {
      if (p.id === this.draft?.id) continue;
      const on = p.id === this.view.place;
      this.layers.push(this.map.place([p.lat, p.lon], p.radius, p.name, on));
      points.push([p.lat, p.lon]);
    }
    if (this.copy?.direction === 'from') {
      for (const z of this.copy.items) {
        const on = this.copy.picked.has(z.id);
        this.layers.push(this.map.place([z.lat, z.lon], z.radius, z.name, on, ROUTE_COLOR));
        points.push([z.lat, z.lon]);
      }
    }
    const d = this.draft;
    if (d?.lat != null) {
      this.layers.push(this.map.place([d.lat, d.lon], d.radius, d.name, true));
      this.layers.push(this.map.marker([d.lat, d.lon]));
      if (this.draftFocus) {
        this.map.focus([d.lat, d.lon], 16);
        this.draftFocus = false;
      }
    } else if (points.length && !this.fitted) {
      this.map.fit(points, 60, 16);
      this.fitted = true;
    }
  }

  /** A click on the map moves the place being edited there. */
  mapClicked(where) {
    if (this.view.tab !== 'places' || !this.draft) return;
    [this.draft.lat, this.draft.lon] = where;
    this.draftMoved();
  }

  /** Makes the map: Google Maps if the server has a key and Google accepts it, else OpenStreetMap. */
  async createMap() {
    const center = [this._hass.config.latitude, this._hass.config.longitude];
    const container = this.mapElement;
    const { provider, api_key: key } = this.maps || {};
    if (provider === 'google' && key && !this.googleFailed) {
      try {
        this.restoreReferrer ??= sendOrigin();
        const maps = await loadGoogle(key, () => this.googleRefused());
        if (container !== this.mapElement) return null;
        if (!this.googleFailed) {
          this.map = googleMap(maps, container, center, this._hass.themes?.darkMode);
          this.map.onClick((where) => this.mapClicked(where));
          return this.map;
        }
      } catch (error) {
        this.googleFailed = true;
        this.message = `${error.message} Showing OpenStreetMap instead.`;
      }
    }
    const L = await loadLeaflet(this.base);
    if (container !== this.mapElement) return null;
    this.map = leafletMap(L, container, center);
    this.map.onClick((where) => this.mapClicked(where));
    return this.map;
  }

  /** Google turned the key down: say why and switch to OpenStreetMap. */
  googleRefused() {
    this.googleFailed = true;
    this.message =
      `Google Maps didn't accept the key for ${location.origin}. In Google Cloud, check that ` +
      'the key has the Maps JavaScript API and billing, and add this address to its website ' +
      'restrictions. Showing OpenStreetMap until then.';
    this.resetMap();
    this.render();
  }

  /** Removes the map, so the next draw makes a new one. */
  resetMap() {
    this.map?.remove();
    this.map = null;
    this.mapReady = null;
    this.mapElement?.remove();
    this.mapElement = null;
    this.layers = [];
    this.fitted = false;
  }

  drawPeople() {
    const points = [];
    for (const p of this.data.places || []) {
      this.layers.push(this.map.place([p.lat, p.lon], p.radius, p.name, false));
    }
    for (const m of this.data.members) {
      if (!m.location) continue;
      const where = [m.location.lat, m.location.lon];
      this.layers.push(this.map.person(where, this.avatar(m, 'pin'), m.name));
      if (m.location.accuracy > 30) this.layers.push(this.map.circle(where, m.location.accuracy));
      points.push(where);
    }
    if (points.length && !this.fitted) {
      this.map.fit(points, 60, 15);
      this.fitted = true;
    }
  }

  drawTrips() {
    let chosen = null;
    if (!this.trips?.length) return;
    for (const t of this.trips) {
      if (!t.route?.length) continue;
      const on = t.id === this.view.trip;
      if (on) chosen = t.route;
      else this.layers.push(this.map.line(t.route, false));
    }
    if (chosen) {
      this.layers.push(this.map.line(chosen, true));
      this.map.fit(chosen, 40, 19);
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
    if (this.placeClick(event) || this.settingClick(event)) return;
    const target = event.target.closest(
      '[data-tab],[data-ring],[data-trip],[data-resend],[data-revoke],[data-focus]',
    );
    if (!target) return;
    const { tab, ring, trip, resend, revoke, focus } = target.dataset;
    if (tab) {
      this.view.tab = tab;
      this.message = '';
      this.draft = null;
      this.copy = null;
      this.view.place = null;
      this.fitted = false;
      if (tab === 'members') this.accounts = null;
      if (tab === 'settings') this.settings = null;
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
      if (where && this.map) this.map.focus([where.lat, where.lon], 16);
    }
  }

  /** Handles the Places tab's buttons. Returns true if the click was one of them. */
  /** Handles the Settings tab's buttons. Returns true if the click was one of them. */
  settingClick(event) {
    const target = event.target.closest('[data-setting],[data-text-off]');
    if (!target) return false;
    const action = target.dataset.setting;
    if (action === 'mail_test') {
      this.setting(action, {}, () => "Test email sent to the administrator's address.");
    } else if (action === 'texting_check') {
      this.setting(action, {}, () => 'Checked with Textbelt.');
    } else if (action === 'push_test') {
      this.setting(action, {}, (r) =>
        r.sent
          ? `Test notification sent to ${r.sent} of your phones.`
          : 'No phone of yours can get notifications yet.',
      );
    } else if ('textOff' in target.dataset) {
      if (!confirm('Turn off text messages? Invitations by phone number stop working.')) {
        return true;
      }
      this.setting('texting', { key: '' }, () => 'Text messages are off.');
    }
    return true;
  }

  placeClick(event) {
    const target = event.target.closest(
      '[data-add-place],[data-edit-place],[data-delete-place],[data-cancel-place],' +
        '[data-find-address],[data-copy],[data-copy-go],[data-copy-cancel],[data-focus-place]',
    );
    if (!target) return false;
    const d = target.dataset;
    const place = (id) => this.data.places?.find((p) => p.id === id);
    if (d.copy) {
      const items = this.copyChoices(d.copy);
      this.copy = { direction: d.copy, items, picked: new Set(items.map((x) => x.id)) };
      this.fitted = false;
      this.render();
    } else if ('copyGo' in d) {
      this.copyPicked();
    } else if ('copyCancel' in d) {
      this.copy = null;
      this.render();
    } else if ('addPlace' in d) {
      this.draft = { name: '', lat: null, lon: null, radius: 100 };
      this.view.place = null;
      this.render();
    } else if (d.editPlace) {
      const p = place(d.editPlace);
      if (p) this.draft = { ...p };
      this.view.place = d.editPlace;
      this.draftFocus = true;
      this.render();
    } else if (d.deletePlace) {
      const name = place(d.deletePlace)?.name || 'this place';
      if (!confirm(`Delete ${name}? Alerts for it stop too.`)) return true;
      this.act(
        () => this.ws('narahem/delete_place', { place_id: d.deletePlace }),
        () => `${name} was deleted.`,
      );
    } else if ('cancelPlace' in d) {
      this.draft = null;
      this.render();
    } else if ('findAddress' in d) {
      this.findAddress();
    } else if (d.focusPlace && !this.draft && !event.target.closest('button')) {
      const p = place(d.focusPlace);
      this.view.place = d.focusPlace;
      this.render();
      if (p && this.map) this.map.focus([p.lat, p.lon], 16);
    }
    return true;
  }

  /** Keeps the place being edited up to date as its name and radius are typed. */
  input(event) {
    const field = event.target.dataset.draft;
    if (!field || !this.draft) return;
    if (field === 'name') this.draft.name = event.target.value;
    if (field === 'radius') {
      const value = Number(event.target.value);
      if (value > 0) {
        this.draft.radius = this.imperial ? value / 3.28084 : value;
        this.drawMap();
      }
    }
  }

  change(event) {
    if ('everyone' in event.target.dataset) {
      const everyone = event.target.checked;
      const members = everyone ? [] : this.accounts.filter((a) => a.shown).map((a) => a.id);
      this.act(
        () => this.ws('narahem/show', { members, everyone }),
        () => 'Saved. Home Assistant updates its devices in a moment.',
      );
      return;
    }
    const pick = event.target.dataset.pick;
    if (pick && this.copy) {
      if (event.target.checked) this.copy.picked.add(pick);
      else this.copy.picked.delete(pick);
      this.drawMap();
      return;
    }
    if ('textLinks' in event.target.dataset) {
      this.setting('texting_links', { allowed: event.target.checked }, () => 'Saved.');
      return;
    }
    const { change, show } = event.target.dataset;
    if (change === 'entry') {
      this.entry = event.target.value;
      this.view.member = null;
      // Another household may be on another server, with another map.
      this.maps = null;
      this.googleFailed = false;
      this.draft = null;
      this.resetMap();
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
    const form = Object.fromEntries(new FormData(event.target));
    const kind = event.target.dataset.form;
    if (kind === 'mail') {
      const mail = { ...form, port: Number(form.port) };
      if (!mail.password) delete mail.password;
      this.setting('mail', mail, () => 'Email settings saved. Send a test email to check them.');
      return;
    }
    if (kind === 'texting') {
      this.setting('texting', { key: form.key.trim() }, (r) =>
        r.error ? `Saved, but Textbelt said: ${r.error}` : 'Text message key saved.',
      );
      return;
    }
    if (kind === 'text-test') {
      this.setting('texting_test', { phone: form.phone }, () => `Test text sent to ${form.phone}.`);
      return;
    }
    if (kind === 'retention') {
      const days = Number(form.days);
      if (
        days < this.settings.storage.retention_days &&
        !confirm(`Keep only ${days} days? Older locations and trips are deleted now.`)
      ) {
        return;
      }
      this.setting('retention', { days }, () => `Locations and trips are now kept ${days} days.`);
      return;
    }
    if (event.target.dataset.form === 'place') {
      this.savePlace();
      return;
    }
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
