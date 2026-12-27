# Nära Hem

Self-hosted household location sharing. Your household runs its own server; the iPhone and
Android apps and the browser connect to it.

- **Map:** where everyone who shares their location is, with saved places and alerts when someone
  arrives or leaves.
- **Trips:** each drive, with distance, top speed and the route.
- **Find my phone:** ring a household member's phone, if they've turned it on in the app.
- **Alexa (optional):** "Alexa, ask Close to Home where Sam is."
- **Home Assistant (optional, experimental):** chosen members as devices, with their location, place, trips,
  battery, alerts and a button that rings their phone, and a Nära Hem page in Home Assistant's
  sidebar with the map, trips, places, members and the main settings. The server can also run as a
  Home Assistant add-on. See [docs/home-assistant.md](docs/home-assistant.md).

**Your household server can read everyone's locations, trips, saved places and profile photos.**
See [what the server can see](docs/security-model.md#what-the-server-can-see). New phones and
browsers only get household data once they've been approved.

## Install

- **Server:** [install](deploy/README.md), then [first-time setup](docs/setup.md). One Docker
  stack is one household. Stuck? See [troubleshooting](docs/troubleshooting.md).
- **Apps:** sign in with your server's address and your account; your server's invitation email
  has the download links.
- **Alexa:** [docs/alexa.md](docs/alexa.md).
- **Home Assistant (experimental):** either way, Home Assistant needs the integration, and the
  server needs a key for it. Full steps: [docs/home-assistant.md](docs/home-assistant.md).
  - **Server in Docker:** add `NARAHEM_ALLOW_HOME_ASSISTANT=true` to the stack and redeploy.
    Install **Nära Hem** from Home Assistant's Marketplace (HACS before 2026.11; until it's listed,
    add this repository as a custom repository of type Integration) and restart Home Assistant.
    In Nära Hem's **Admin settings → Home Assistant**, make a key, then in Home Assistant add the
    **Nära Hem** integration with your server's address and the key.
  - **Server as a Home Assistant add-on:** in **Settings → Add-ons → Add-on store → ⋮ →
    Repositories**, add this repository, install **Nära Hem**, set its public address and start
    it. Install the integration as above, finish first-time setup at the public address, make a
    key, and enter it on the **Nära Hem discovered** card.

## Roadmap

- Texting goes through Textbelt, which refuses anything that looks like a link until it
  whitelists your domain. What's in place: texts never carry links. An invitation names your
  server's address (its `NARAHEM_PUBLIC_URL` without `https://`) with each dot written as `<.>`,
  which the apps accept as typed, and the person taps **Register new account** in the app; the
  six-digit code texted when their phone is approved confirms the account. Once Textbelt
  whitelists your domain, tick **Domain whitelisted** in Admin settings → Text messages and
  texts name it plainly. Password reset links go by email only. Still looking for a more
  responsive replacement for Textbelt.
- I would like to get ALL of the cloudflare workers off the cloud with out exposing keys. So
  if I were to kick it these features don't just die... I did try to leave clear adjacent
  instruction on replacating then and the code with it, because it looks like even amazon
  leaves me stuck.
- Make the individual devices be able to opt out of alexa alerts. Its the biggest privacy weak
  point outside of user error, and should be allowed to be opted out of.
- Adding some kind of trackers. _special request_
- If requested adding google voice etc.

## Development

Work goes to `dev` and moves to `main` once it's checked; pushes to `main` publish the website and
server image. TestFlight and Android releases are manual workflow runs. See
[docs/releasing.md](docs/releasing.md). Store screenshots and art are in
[docs/marketing](docs/marketing).

## Security

See [SECURITY.md](SECURITY.md).

## Credits

- The iPhone push relay was inspired by [Paje](https://github.com/jonesphillip/paje) by Phillip
  Jones: self-hosted iOS push notifications on Cloudflare Workers.
- Ideas for battery-friendly location tracking came from
  [Traccar](https://github.com/traccar/traccar), the open-source GPS tracking system.

## License

Copyright © 2026 Robiem LLC. Nära Hem is free software under the
[GNU Affero General Public License, version 3 or later](LICENSE): you may use, change and share it, and if you run
a changed version as a service for others, you must offer them its source code.

### Additional permissions (AGPL section 7)

1. If you modify this program, or any covered work, by linking or combining it with the Google
   Maps SDK, Google Play services, Firebase, or other libraries supplied by Apple or Google for
   their platforms (or a modified version of those libraries), Robiem LLC grants you additional
   permission to convey the resulting work. The Corresponding Source for the non-source form of
   such a combination need not include the source code for those libraries.
2. You may convey this program, or a work based on it, through an app store whose terms add
   restrictions for recipients, provided the Corresponding Source is also offered under this
   License, free of charge.

"Nära Hem" and its logo are trademarks of Robiem LLC and aren't covered by the license. Changed
versions must use a different name and logo.
