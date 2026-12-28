// The Places tab: saved places, adding and editing them, and copying to and from Home
// Assistant's zones.

import { esc } from './narahem-util.js';

/** The page's places methods, added to the page in narahem-panel.js. */
export const placesMethods = {
  /** Metres or feet, as Home Assistant is set up, for a place's radius. */
  radius(meters) {
    return this.imperial ? `${Math.round(meters * 3.28084)} ft` : `${Math.round(meters)} m`;
  },

  /** Returns the Places tab: the saved places, and the form or copy list when one is open. */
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
  },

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
  },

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
  },

  /** Returns the list of zones or places to copy, each with a box. */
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
  },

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
  },

  /** Returns the form for adding or editing a place. */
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
  },

  /** Redraws the place being edited and its center text, without redrawing the form. */
  draftMoved() {
    const where = this.shadowRoot.getElementById('place-where');
    if (where && this.draft.lat != null) {
      where.textContent =
        `Center ${this.draft.lat.toFixed(5)}, ${this.draft.lon.toFixed(5)}. ` +
        'Click the map to move it.';
    }
    this.drawMap();
  },

  /** Saves the place being edited, then fetches the household again. */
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
  },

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
  },

  /** Handles the Places tab's buttons. Returns true if the click was one of them. */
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
  },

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
  },
};
