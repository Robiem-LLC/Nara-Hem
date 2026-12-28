// The Nära Hem page's map: Google Maps when the server has a key, else OpenStreetMap with
// Leaflet, behind the same few calls, and the page's methods that draw people, trips and places.

import { element } from './narahem-util.js';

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

/** The page's map methods, added to the page in narahem-panel.js. */
export const mapMethods = {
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
  },

  /** Draws the saved places and, while one is edited or zones are copied, those too. */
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
  },

  /** A click on the map moves the place being edited there. */
  mapClicked(where) {
    if (this.view.tab !== 'places' || !this.draft) return;
    [this.draft.lat, this.draft.lon] = where;
    this.draftMoved();
  },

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
  },

  /** Google turned the key down: say why and switch to OpenStreetMap. */
  googleRefused() {
    this.googleFailed = true;
    this.message =
      `Google Maps didn't accept the key for ${location.origin}. In Google Cloud, check that ` +
      'the key has the Maps JavaScript API and billing, and add this address to its website ' +
      'restrictions. Showing OpenStreetMap until then.';
    this.resetMap();
    this.render();
  },

  /** Removes the map, so the next draw makes a new one. */
  resetMap() {
    this.map?.remove();
    this.map = null;
    this.mapReady = null;
    this.mapElement?.remove();
    this.mapElement = null;
    this.layers = [];
    this.fitted = false;
  },

  /** Draws everyone with a location, and fits the map to them the first time. */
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
  },

  /** Draws the member's trips with the chosen one on top, and zooms to it. */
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
  },
};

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
export function sendOrigin() {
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
    /** Puts a member on the map at where, with their photo or initial. */
    person(where, html, title) {
      const icon = L.divIcon({ html, className: '', iconSize: [36, 36], iconAnchor: [18, 18] });
      return L.marker(where, { icon, title }).addTo(map);
    },
    /** Draws a faint circle of radius metres around where: a location's accuracy. */
    circle(where, radius) {
      return L.circle(where, { radius, weight: 1, fillOpacity: 0.1 }).addTo(map);
    },
    /** Draws a trip's route: the chosen one bright and on top, the others faint. */
    line(points, on) {
      const line = L.polyline(points, {
        color: on ? ROUTE_COLOR : '#888',
        weight: on ? 5 : 2,
        opacity: on ? 0.9 : 0.4,
      }).addTo(map);
      if (on) line.bringToFront();
      return line;
    },
    /** Draws a saved place's circle, bolder for the one picked, in color. */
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
    /** Marks the centre of the place being edited. */
    marker(where) {
      return L.circleMarker(where, { radius: 6, color: PLACE_COLOR, fillOpacity: 1 }).addTo(map);
    },
    /** Calls callback with [lat, lon] wherever the map is clicked. */
    onClick(callback) {
      map.on('click', (event) => callback([event.latlng.lat, event.latlng.lng]));
    },
    /** Zooms to show every point, padding pixels in from the edges and no closer than maxZoom. */
    fit(points, padding, maxZoom) {
      map.fitBounds(points, { padding: [padding, padding], maxZoom });
    },
    /** Centres the map on where at zoom. */
    focus(where, zoom) {
      map.setView(where, zoom);
    },
    /** Redraws the map after its box changed size. */
    resize() {
      map.invalidateSize();
    },
    /** Takes the map off the page. */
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
    /** Places the member's pin on the map. */
    constructor(where, html, title) {
      super();
      this.where = new maps.LatLng(where[0], where[1]);
      this.pin = element(html);
      this.pin.title = title;
      this.pin.style.position = 'absolute';
      this.pin.style.transform = 'translate(-50%, -50%)';
      this.setMap(map);
    }

    /** Google calls this to add the pin to the map's top layer. */
    onAdd() {
      this.getPanes().overlayMouseTarget.append(this.pin);
    }

    /** Google calls this whenever the map moves, to keep the pin over its place. */
    draw() {
      const pixel = this.getProjection().fromLatLngToDivPixel(this.where);
      if (pixel) {
        this.pin.style.left = `${pixel.x}px`;
        this.pin.style.top = `${pixel.y}px`;
      }
    }

    /** Google calls this to take the pin off the map. */
    onRemove() {
      this.pin.remove();
    }

    /** Takes the pin off the map, like the other drawings. */
    remove() {
      this.setMap(null);
    }
  }
  const removable = (shape) => ({ remove: () => shape.setMap(null) });
  return {
    /** Puts a member on the map at where, with their photo or initial. */
    person(where, html, title) {
      return new Person(where, html, title);
    },
    /** Draws a faint circle of radius metres around where: a location's accuracy. */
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
    /** Draws a trip's route: the chosen one bright and on top, the others faint. */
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
    /** Draws a saved place's circle, bolder for the one picked, in color. */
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
    /** Marks the centre of the place being edited. */
    marker(where) {
      return removable(new maps.Marker({ map, position: at(where) }));
    },
    /** Calls callback with [lat, lon] wherever the map is clicked. */
    onClick(callback) {
      map.addListener('click', (event) => callback([event.latLng.lat(), event.latLng.lng()]));
    },
    /** Zooms to show every point, padding pixels in from the edges and no closer than maxZoom. */
    fit(points, padding, maxZoom) {
      const bounds = new maps.LatLngBounds();
      for (const p of points) bounds.extend(at(p));
      maps.event.addListenerOnce(map, 'idle', () => {
        if (map.getZoom() > maxZoom) map.setZoom(maxZoom);
      });
      map.fitBounds(bounds, padding);
    },
    /** Centres the map on where at zoom. */
    focus(where, zoom) {
      map.setCenter(at(where));
      map.setZoom(zoom);
    },
    /** Google redraws by itself when its box changes size. */
    resize() {},
    /** Takes the map off the page, with Google's listeners. */
    remove() {
      maps.event.clearInstanceListeners(map);
      container.replaceChildren();
    },
  };
}
