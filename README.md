# Tankle

A top-down tank arena you play in the browser. Farm squares, triangles, and the pentagon nest, spend eight stats, and pick an original class at levels 15, 30, and 45. Bots fill the field. A second human can join the same room.

## Play

From a static server (modules need HTTP, not `file://`):

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080/`. The root `index.html` uses relative paths and does not need a build.

- **WASD / arrows** move. Steering is snappy on purpose.
- **Mouse** aims, **click or hold** fires. **Space** fires too.
- **E** toggles auto-fire. **C** toggles auto-spin.
- **1–8** or the **+** on each row spends a stat point.
- On a phone, the left stick moves and the right stick aims and fires.
- **Individual** is free-for-all. **Red vs Blue** shares score with your side and turns friendly fire off.
- **Online** joins a Realtime room. **Offline** is a local match against bots and does not open a connection.
- Esc pauses a solo run.

Your nickname is stored in `localStorage` under `tankle:nick`. The Online / Offline choice is stored under `tankle:link` as `online` or `offline`. Nothing else is stored. There is no chat and no account.

If Online cannot reach the live room, Tankle says so and starts that match offline against bots. While it is connecting, Roll out reads Connecting… and Play offline cancels the join. Choosing Offline never creates a client or a channel.

## Rooms

Multiplayer uses Supabase Realtime broadcast and presence on the shared project, channel prefix `tankle:` only (`tankle:room:ffa:<id>` and `tankle:room:team:<id>`). The player who has been host stays host while they are in the room; if they leave, the oldest remaining presence takes over. No tables, auth, or other project settings are used. Broadcasts are not authenticated by the server, so someone in the room can forge another seat's messages. That is a limit of using public Realtime without extra project setup.

## GitHub Pages

`.github/workflows/pages.yml` deploys the repo root with `actions/deploy-pages` on every push to `main`. In the repository settings, set **Pages → Source** to **GitHub Actions** before that workflow can publish.

Fonts are Fredoka, licensed under the SIL Open Font License (see `fonts/OFL.txt`). `vendor/supabase.js` is the bundled `@supabase/supabase-js` 2.47.10 client so the page does not depend on a third-party script CDN.
