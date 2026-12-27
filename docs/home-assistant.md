# Home Assistant

> ⚠️ Home Assistant support is experimental: it works and is tested, but may still change
> between releases.

Show your household in Home Assistant. Each member you choose becomes a device with:

| Entity                                                   | What it shows                                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Tracker (`device_tracker.maya`)                          | Where their phone is, with their photo, on Home Assistant's map. Your zones decide home or away. |
| Place                                                    | The Nära Hem saved place they're at, or "Away".                                                  |
| Driving, Speed                                           | Whether they're on a trip right now, and how fast.                                               |
| Last trip distance, Last trip top speed, Last trip ended | Their latest drive, with where it started and ended.                                             |
| Still since                                              | When they stopped moving.                                                                        |
| Battery, Charging                                        | Their phone's battery.                                                                           |
| Alerts                                                   | The household alerts about them as they happen: "Maya arrived at School", "Maya left Home".      |
| Ring phone                                               | Rings their phone for up to 2 minutes, like Find my phone in the app.                            |
| Photo                                                    | Their profile photo.                                                                             |

## The Nära Hem page

Home Assistant administrators also get a **Nära Hem** page in the sidebar, which shows the
household much like Nära Hem's web app:

- **Map:** everyone Home Assistant may see, with their photo, the place they're at, battery, when
  their phone last checked in, whether they're driving and a **Ring** button.
- **Trips:** pick a person and a range (today, 7 or 14 days, up to what the server keeps) to see
  each drive with where it started and ended, its distance, top speed and route on the map.
- **Places:** the household's saved places, also drawn on the map. If the key may manage the
  household (see below), you can **Add** a place by searching for an address or clicking the map,
  change its name, center or radius, and **Delete** it. **Copy from Home Assistant zones** saves
  the zones you pick as places, and **Copy to Home Assistant zones** adds the places you pick as
  zones. Each copies once (later changes aren't kept in step), and a zone and place with the same
  name count as already copied, so your Home zone and a Home place aren't doubled.
- **Members:** everyone in the household. If the key may manage members (see below), you can
  **Invite** by email or phone number, **Resend** an invitation, **Remove** someone, and choose who
  **shows in Home Assistant**. Invitations go out by Nära Hem's own email or text messages, and new
  phones still confirm with their code.
- **Settings:** if the key may manage the household, the main Admin settings: **Email** (the mail
  server, with a test email to the administrator), **Text messages** (the Textbelt key, its credit
  and a test text), **Storage and history** (space used, and how many days locations and trips are
  kept) and whether **push notifications** are working, with a test notification to your phones.

The page uses the same map as Nära Hem's web app: Google Maps if the server has a Google Maps
key, OpenStreetMap if it doesn't. A Google key limited to certain websites must also list your
Home Assistant address (for example `https://homeassistant.example.com/*`) under **Website
restrictions** in Google Cloud; until it does, the page says so and shows OpenStreetMap. While the
page shows a Google map, Home Assistant tells other sites its address (never the page), which
Google needs to check those restrictions. Map views from Home Assistant count toward your Google
Maps usage like the web app's.

To manage the household from Home Assistant, tick **Can manage members, places and settings** on
the key in Nära Hem's Admin settings (it's off by default). That lets anyone who is an
administrator in Home Assistant invite and remove members, change places, change the email and
text message settings, and shorten how long history is kept, which deletes older locations and
trips straight away. Removing someone stops their sign-in and phones straight away. The next time
an administrator opens Nära Hem in a browser, it offers to tidy the encryption list as well; the
server can't sign that change on its own. The administrator password, push setup and approving
browsers stay in Nära Hem's web app.

Places saved from Home Assistant are signed by the server's enrollment service (the identity it
already uses to add phones) and encrypted for every device, like places saved in the web app.
Phones and the web app read places from the server's copy, so they show them like any other. The
administrator's browser must have opened Nära Hem once, which sets up that identity.

Every alert is also fired on Home Assistant's event bus as `narahem_alert`, with `member`,
`kind` (`arrived` or `left`), `place`, `text`, `distance_m` and `max_speed_mps`, for automations
like "when someone arrives home after a drive, turn on the porch light".

## Before you start

- Home Assistant sees the members you tick, as your administrator account sees them. Anyone who
  can use your Home Assistant can see where they are and ring their phones. Tell them.
- Home Assistant asks your server every 30 seconds. A move shows up there within about half a
  minute of the phone sending it.
- Alerts are the household's own: only the places and members that have alerts turned on in the
  app send them. For anything else, use the Place sensor or Home Assistant's zones.
- Rings only work for phones with **Find my phone** turned on in the app.

## Set it up

1. **Turn it on for your server.** Home Assistant is off unless the server allows it: add
   `NARAHEM_ALLOW_HOME_ASSISTANT=true` to your stack's environment variables and redeploy. Until
   then, Admin settings has no Home Assistant card and the server answers none of its requests.
   The add-on below turns it on by itself. To turn it off again, remove the variable and redeploy;
   keys are kept but stop working.
2. **Install the integration.** In Home Assistant 2026.11 and later, open **Settings →
   Marketplace** (older versions: HACS), search for **Nära Hem**, install it and restart Home
   Assistant. Until it's listed there, open ⋮ → **Custom repositories** and add this repository's
   address as type **Integration** first. (Without the Marketplace, copy
   `custom_components/narahem` into your Home Assistant `config/custom_components`.)
3. **Make a key.** In Nära Hem's web app, open **Admin settings → Home Assistant**, tick the
   members Home Assistant may see, or leave **Everyone, including people who join later** ticked
   (and, if you like, **Also let Home Assistant manage members, places and settings**), and choose
   **Make key**. Copy the key: it's shown once.
4. **Add the household.** In Home Assistant, go to **Settings → Devices & services → Add
   integration → Nära Hem**, and enter your server's address (the one you use in a browser) and
   the key.

To change who Home Assistant sees, tick or untick members on the key in Admin settings and
choose **Save**, or use the Members tab on the Nära Hem page; Home Assistant adds or greys out their devices within a minute.
**Revoke** ends the key at once; Home Assistant then asks for a new one. A key also stops working
if the account that made it is no longer the administrator.

## Run the server inside Home Assistant (add-on)

If you run Home Assistant OS, Home Assistant can run the Nära Hem server itself, so there's no
separate Docker stack. Home Assistant backs it up with its own backups.

1. In Home Assistant, go to **Settings → Add-ons → Add-on store** (newer versions call add-ons
   _apps_), open ⋮ → **Repositories** and add this repository's address.
2. Install the **Nära Hem** add-on, and the integration (step 2 of [Set it up](#set-it-up)). On
   the add-on's **Configuration** tab, set **Public address** to the `https://` address your
   household's phones will use: your reverse proxy, Cloudflare Tunnel or similar must forward it
   to port 8080 on the Home Assistant machine.
3. Start it, open the **Log** tab and copy the first-run setup token, then open the public
   address in a browser and finish [first-time setup](setup.md). Set up email (or text
   messages) in Admin settings before inviting anyone: phones join with a code sent that way.
4. Home Assistant shows **Nära Hem discovered**. Make a key as above and enter it; the address is
   already filled in.

Things to know about the add-on:

- It only runs on 64-bit Intel and AMD machines (not a Raspberry Pi), because that's the only
  server image that's built.
- It keeps the household in a single-file database (SQLite) in the add-on's own storage rather
  than PostgreSQL. That's plenty for a household.
- Inside Home Assistant the integration reaches the server by the add-on's own name, which the
  server accepts for Home Assistant's requests only.
- Behind a reverse proxy or tunnel, Home Assistant 2026.12 and later keeps its own proxy
  settings in **Settings → System → Network**, not in `configuration.yaml`; Home Assistant
  answers "400: Bad Request" until the proxy is trusted there.

## Test builds (dev)

The repository has a second add-on, **Nära Hem (dev)**, which runs the server image built from the
`dev` branch, for trying changes before a release. It's marked experimental, so Home Assistant
only lists it with **Advanced mode** turned on in your user profile. Use it with a test household,
not your everyday one.

- **Before a release has the add-ons**, add the repository as
  `https://github.com/Robiem-LLC/Nara-Hem#dev` (the `#dev` picks the branch).
- **Install the integration from `dev` too**, so it matches the server. With the **Terminal &
  SSH** add-on:

  ```bash
  cd /homeassistant 2>/dev/null || cd /config
  wget -qO- https://codeload.github.com/Robiem-LLC/Nara-Hem/tar.gz/refs/heads/dev | tar xz
  mkdir -p custom_components && rm -rf custom_components/narahem
  cp -r Nara-Hem-dev/custom_components/narahem custom_components/ && rm -rf Nara-Hem-dev
  ha core restart
  ```

- **Updating:** **Rebuild** on the add-on's Info tab fetches the newest dev image; Home Assistant
  only offers an update when the version changes, at releases. Run the commands above again for
  the integration.
- **No way back:** a database that a newer build has upgraded can't be used by an older one. Keep
  a Home Assistant backup of the add-on if you want to return to a release.
- Both add-ons use port 8080. To run both, change one's port on its Configuration tab.

The same `dev` build also runs as an ordinary container: set `NARAHEM_TAG=dev` in the Portainer
stack or Compose file ([`deploy/`](../deploy)).

## If something's wrong

- **"The server didn't accept this key"**: it was mistyped, revoked, or the account that made it
  is no longer the administrator. Make a new one.
- **"Couldn't reach Nära Hem's Home Assistant connection"**: check the server's stack has
  `NARAHEM_ALLOW_HOME_ASSISTANT=true`, and that the address opens Nära Hem in a browser on the Home
  Assistant machine's network.
- **A member's entities are unavailable**: their key no longer includes them, or they were
  removed from the household.
- **Ring phone is greyed out**: their phone doesn't have Find my phone turned on.
