# Métro de Paris, live

All 16 lines of the Paris Métro in the browser: a live map of every running train, and a 3D world you can walk, ride or drive through.

## Start

Double-click `start.cmd`. It opens the game in your browser by itself. Leave its small black window open while you play; it closes by itself ten minutes after the last game page is closed. Starting it twice does no harm. You can also run `npm start` and open http://localhost:5173. It needs Node.js 20 or newer and an internet connection for live traffic. Use Chrome or Edge with hardware acceleration on. A dedicated graphics card is recommended for the "High" picture quality.

The first ride takes a while to open (up to a minute or two) because the graphics card has to prepare the shaders. Later ones are quicker.

## Map

- Click a train to follow it, ride it or drive it.
- Click a station for its next departures, or to go down to a platform.
- Click a line number to show only that line, with any disruption messages.
- Drag to move, scroll to zoom, or use the search field.

## Looking and walking

Click the picture once. The mouse then turns your head without holding a button. Esc gives the mouse back.

| Key | Action |
| --- | --- |
| Mouse | Look around |
| Wheel | Zoom |
| W A S D | Walk, on platforms and through the train |
| Shift | Run |
| E | Sit down, stand up, enter or leave the cab, board, go to the other platform |
| 1 to 6, or C | Seat, walk, cab, trackside, follow, next platform |
| M | Back to the map |

You can walk through open doors onto the platform and back, and down the exit passage to the other platform or to another line. If you get off, the train leaves without you.

If the browser refuses to capture the mouse, moving it still turns the view, and holding it at the edge of the window keeps turning.

## Driving

| Key | Action |
| --- | --- |
| ↑ / ↓ | One notch more power / more brake |
| X | Coast |
| D | Open or close the doors |
| H | Horn |
| Space | Emergency brake |

Stop at the mark to score. Passing a red signal or going well over the limit triggers the emergency brake.

## Settings

- **Picture quality**: Low, Medium, High, Ultra. Ultra renders above screen resolution and needs a lot of graphics memory.
- **Camera look**: makes the picture look as if a pocket camera had taken it, with grain, focus blur and a little haze. Turn it off for a clean picture.
- **Light above ground**: Paris time, day, sunset or night.
- Volume, mouse speed, station announcements.

## Live data

By default, trains come from a keyless community copy of the Île-de-France Mobilités real-time feed. If that is down, the app uses the timetable instead.

To use the official feed, get a key at https://prim.iledefrance-mobilites.fr, copy `.env.example` to `.env`, enter the key there and restart. The key stays on your computer.

The feed gives arrival and departure times, not positions. The app works out where each train is between two stations. When an alert says a station is closed on a line, trains pass through it.

## What is real and what is approximated

- **From real data:** track routes, stations, station order, platform sides where mapped, buildings close to the open-air sections, river, parks, ground height, decoration style of most stations, train type and number of cars per line.
- **Estimated:** track depth and gradients, tunnel shapes, speed limits (from curve radius), signal positions.
- **Built from parts:** station interiors follow each station's documented style but are not surveys of the real rooms. Passages, seats and displays are placed by rule. The street names on exit signs come from general knowledge and were not checked station by station.
- **Invented:** the posters and the firms on them, shop signs, passengers, pedestrians, cars, and the generic blocks beyond the mapped buildings.
- **Simplified:** line 4 runs a mix of train types in reality, here all are MP 14. Passengers are 14 different people whose jackets change colour, so the same face turns up again further along the train; those inside the trains hold still. All sounds are synthesised, not recorded. Station names are spoken by the browser's French voice; if the browser has none, there are no announcements.

## Changing or rebuilding things

The finished data is in `public/data`, so none of this is needed to run the app.

- **Network:** `tools/build-network.mjs`, then in this order `fix-names.mjs`, `fix-bridges.mjs` and `smooth-track.mjs`. Without the last three, names are wrong in places, bridges sag and curves have corners.
- **Map and buildings:** `tools/build-basemap.mjs`, `fetch-buildings.mjs`, `fetch-decor.mjs`.
- **Posters:** `public/js/posters.js` paints them. `public/data/posters.jpg` is the finished sheet. Open http://localhost:5173/?paint and go to a platform to have them painted again instead of loaded; `METRO.ads()` in the browser console then returns the canvas.
- **Pictures on the driver's monitors:** `public/data/cctv.jpg`, taken from the app itself.

Where to find what in `public/js`: `train.js` trains and cabs, `world.js` stations, tunnels and track, `light.js` lighting, `gi.js` baked light of the station halls, `gfx.js` camera and picture, `glare.js` lamp glare, `human.js` the people themselves: bodies, poses, walk, bags, `skins.js` their pictures, `waiting.js` people on platforms, `people.js` pedestrians, `foot.js` walking, `exits.js` exit signs, `city.js`, `facade.js`, `street.js`, `cars.js` and `shops.js` the city, `sim.js` driving, `net.js` and `live.js` network and traffic, `audio.js` sound.

## Credits

Track, stations, buildings and map: © OpenStreetMap contributors, ODbL. Traffic: Île-de-France Mobilités. Timetable fallback: Transitous. Heights: IGN. Station styles: French Wikipedia, article texts in `raw/wiki.json` under CC BY-SA 4.0. Rendering: three.js. Typeface: Hind, SIL Open Font License (text in `public/fonts/LICENSE.txt`). People: Microsoft Rocketbox avatar library, © 2020 Microsoft, MIT licence (text in `public/data/people/LICENSE.txt`).

## The version on claude.ai

The folder `artifact/` is the same game without the local server. A page on claude.ai cannot ask the live feed, so trains follow the published timetable of the day (`public/data/timetable.json`). At night, when the Métro is closed, it starts in the morning rush. The local version uses the same timetable when there is no connection.

- `node tools/build-artifact.mjs` builds the folder, also again after a change. It is not part of the repository; run `npm install` first.
- `node tools/fetch-timetable.mjs <recorded feed.json>` fetches a newer timetable. The current one is from January 2027.
