# Map

The map shows hydrants and other important points in the operation area. You can pan, zoom and toggle different layers. In editing mode you can place items on the map and use drawing tools.

![Map view](/docs-assets/screenshots/karte.png)

## Features

- **Show hydrants and view details** Click a marker to see information such as type, flow and location
- **Pan and zoom the map** Touch gestures on mobile, mouse wheel and drag on desktop
- **Different base maps** Orthophoto, Basemap, Basemap grey, OpenStreetMap, OpenTopoMap
- **Overlay layers** Operation sites, distance, radius, position, power outages, water levels, weather stations, addresses
- **WMS layers** Floods, risk zones, inundation areas (provided by the state of Burgenland)
- **Airspace Austro Control** Control zones, restricted and danger areas, model airfields and national parks – **not** the binding UAS geozones
- **Custom map layers** Self-created WMS and tile services per operation, shown in the layer control under “Karte: …” (see [Ebenen](/docs/ebenen))
- **Search a location** Enter an address, place name or coordinates and view it on the map
- **Editing mode with drawing tools** Place items on the map, draw lines and polygons
- **Place items on the map** Add vehicles, markers, lines and areas to the active operation

## Instructions

### View hydrants

Hydrants are shown as coloured markers on the map. Depending on the zoom level, nearby hydrants are combined into clusters. When you zoom in the clusters resolve into individual markers.

1. Open the map via the menu or the home page
2. Hydrants are shown automatically as coloured markers
3. Zoom into the desired area to see individual hydrants
4. Click a hydrant marker to open a popup with details such as type, flow and exact position

### Switch base map and layers

The map supports different base maps and additional overlay layers that you can toggle as needed.

1. Click the layer icon in the top right of the map
2. Choose the desired map view under "Base map":
   - **Orthophoto** – satellite imagery
   - **Basemap** – standard map view
   - **Basemap grey** – discrete, grey map view
   - **OpenStreetMap** – community map with many details
   - **OpenTopoMap** – topographic map with contour lines
3. Enable or disable overlays via the checkboxes:
   - **Operation sites** – markers of past and active operations
   - **Distance** – shows distance lines between points
   - **Radius** – circle around a selected point
   - **Position** – your current GPS location
   - **Power outages** – current power outage areas
   - **Water levels** – water levels at measurement stations
   - **Weather stations** – weather data in the area
   - **Addresses** – address points on the map
4. The selection is saved and restored on the next visit

:::info
The WMS layers (floods, risk zones, inundation areas) are provided by the state of Burgenland and show current geodata.
:::

:::warning
The overlay **Luftraum Austro Control** shows airspaces from Austro Control's freely available aviation data: control zones (CTR, MCTR, MATZ), restricted and danger areas (R, D), temporary reserved airspaces (TRA), model airfields and national parks. These are **not** the binding UAS geozones for drone flights – altitudes, times and individual zones may differ. Before a drone flight, always check the geozones on Dronespace's official map: [utm.dronespace.at/avm](https://utm.dronespace.at/avm/).
:::

### Search a location

The search function lets you quickly navigate to a specific address or place on the map.

1. Click the search field or the magnifying glass icon on the map
2. Enter an address, place name, label or coordinates
3. Pick a result from the suggestion list
4. The map zooms to the found location and shows a marker

:::tip
For UTM the zone and the leading digits may be missing: the search completes `638002 312229` or `38002 12229` to match the operation site. MGRS (`33T XP 38002 12229`) works too. The marker shows the full UTM reference – double-check it if the report was shortened.
:::

### Use editing mode

In editing mode you can add, move and edit items belonging to the active operation on the map.

1. Click the pencil icon in the toolbar to enable editing mode
2. Click the plus button to add a new item
3. Choose the desired item type (e.g. vehicle, marker, line, area)
4. Place the item on the map by clicking the desired position
5. Existing items can be selected by clicking and then edited or moved

:::info
Only enable editing mode when you want to make changes. In view mode the map responds more quickly.
:::

### Select and move several items

In editing mode you can select several items at once and move them together.

1. **Draw a box:** Hold **Shift** and drag a box across the map with the mouse. Every item inside the box is selected — a line or area as soon as one of its points lies inside
2. **Add or remove single items:** Shift + click on an item toggles it in the selection
3. **On a tablet or phone:** Tap the **multi-select** icon at the top centre of the map. While it is active, swiping draws a box instead of panning the map, and tapping an item selects or deselects it. Pinch zoom still works
4. Selected items have a dashed blue outline, and the number of selected items is shown at the top
5. **Move:** Drag one of the selected items or the round blue handle with the four arrows in the middle of the selection. All selected items move by the same distance, lines and areas as a whole
6. **Clear the selection:** Click an empty spot on the map, press **Esc** or use the cross next to the count

:::info
A history snapshot is saved automatically before the move, so you can restore the previous positions from the history. Only items on visible layers are selected and moved; locked items, drawings and water level items are left out.
:::

### Undo a change

Made a mistake? Take back your last change with the **Undo** arrow next to the search – or with **Ctrl + Z** (Mac: **⌘ + Z**) on a computer.

1. Turn on editing mode; the arrow appears as soon as you have changed something
2. Tap it. A message tells you what was taken back, such as "Marker 4 moved"
3. Tapping again takes back the change before that, up to 20 steps

This works for creating, changing, moving, rotating and deleting elements and layers, also without a network. A selection moved together or a layer deleted with its contents is one step.

:::info
Only your own changes on this device since opening the page are taken back. If somebody else has changed the element in the meantime, it stays as it is and you get a note. Operation sites, entries in the operational diary and business logbook, recordings and actions of the AI assistant are not included.
:::

### Replay an operation

See when something was added to the map, moved or deleted.

1. Open **Replay operation** below the operational diary in the sidebar
2. Drag the **slider** to a point in time. Map, layers and operational diary show the state at that time, the latest change is circled in orange
3. **Play** continues change by change, at single, double or quadruple speed
4. The latest changes are listed below. Click one to jump to that point in time
5. Close **Replay operation** to see the current state again. The red button on the map does the same

:::info
Nothing can be edited during the replay. Other users do not notice it, and the operation does not change. When you leave the map, you see the current state again. Phones have no sidebar and therefore no slider.
:::

### Enter coordinates

When coordinates come from elsewhere — from the police or the state control centre, say — an element can be placed on them directly instead of being hunted for on the map.

1. Add an element as usual, or open an existing one for editing
2. Under **Coordinates** the position is shown; the pencil next to it opens the input fields
3. There the same position is given five ways: decimal degrees, degrees/minutes/seconds, degrees/decimal minutes, UTM and the Austrian grid (BMN)
4. A full coordinate pair can be pasted into **any** of these fields — the other fields follow
5. Save; the element sits on the entered position

:::info
The same spot written five ways: `47.94829, 16.84822` — `47°56'53.8"N 16°50'53.6"E` — `N 47°56.897' E 16°50.893'` — `33T 638004 5312206` — `M34 788550 312316`. When the hemisphere is given, the order of latitude and longitude does not matter.
:::

:::tip
A **map link** works too: a location shared from WhatsApp, a link from Google Maps, Apple Maps or OpenStreetMap, or a `geo:` address. Only short links (`maps.app.goo.gl/…`) do not carry the position — open those in a browser first and copy the long link.
:::

:::info
**UTM** needs its zone (`33T …`); without one the zone already in the field applies. For the **Austrian grid** the easting is enough: the app recognises the meridian strip M28, M31 or M34 from it. Values from the Burgenland GIS start at 0 rather than at 750000 — they lack the strip offset and do not belong in this field unchanged.
:::

### Drawing tools

In editing mode various drawing tools are available so you can draw lines, areas and markings directly on the map.

1. Enable editing mode (pencil icon)
2. Pick one of the 8 available colours for your drawing
3. Set the desired line thickness (3 levels: thin, medium, thick)
4. Draw lines or areas by clicking on the map
5. Use **Undo** and **Redo** to revert or replay drawing steps
6. Click **Done** to save the drawing or **Cancel** to discard it

### Measure distance

The distance overlay lets you measure distances between points on the map.

1. Open the layer selection via the layer icon in the top right
2. Enable the **Distance** overlay
3. Click the start point on the map and then the end point
4. The measured distance is shown on the map
