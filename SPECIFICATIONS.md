# Skyline Astro — Multiresolution raster architecture

The primary acquisition path uses one bare-ground elevation per observer and nested numerical surface rasters. [Implementation and measurements](README.md) records validated capabilities, limitations and the chosen defaults. Reproducible experiments live in [benchmarks](benchmarks/).

## 1. Project objectives

Skyline Astro is a web application that determines the geometric visibility of celestial objects from a GPS location, taking into account terrain, buildings and vegetation.

The application must preserve its original philosophy:

- 100% client-side.
- No backend.
- No proxy.
- No geographical database to maintain.
- Static website deployable on GitHub Pages or Cloudflare Pages.
- Rust compiled to WebAssembly for numerical computations.
- Local astronomical ephemerides.
- Minimal JavaScript and dependencies.
- Mobile-compatible.
- Open source.
- Development environment: VS Code running under WSL.

The primary objective is to allow users to explore several observation positions quickly, with minimal API usage and sufficient angular accuracy for astronomical visibility prediction.

## 2. Architectural change

Instead of issuing hundreds of radial elevation profile requests through `elevationLine`, retrieve a small number of multiresolution elevation rasters and perform all horizon calculations locally in Rust/WASM.

Benefits:

- Significantly fewer API requests.
- Compact binary data instead of verbose JSON.
- Angular resolution independent of API requests.
- Reusable elevation data across nearby observation positions.
- Local recalculation when changing observer height.
- Potential offline operation using cached elevation tiles.
- Local control over sampling and interpolation.
- Possibility of future 3D terrain visualization.

Keep `elevationLine` available as an optional diagnostic, validation or targeted refinement tool, rather than the primary data acquisition method.

## 3. Minimal elevation data requirements

We only need two types of elevation data.

### MNT — Digital Terrain Model (DTM)

The MNT provides the absolute elevation of the bare ground.

We only need one MNT elevation value at the observer's GPS coordinates.

This value determines the observer's absolute altitude:

`observer_z = mnt_at_observer + observer_height`

The default observer height is 1.7 m above ground.

### MNS — Digital Surface Model (DSM)

The MNS provides the absolute elevation of the surface, including:

- Terrain.
- Mountains.
- Buildings.
- Trees.
- Vegetation.
- Other above-ground obstacles represented by the dataset.

The MNS already includes terrain elevation.

It does NOT represent obstacle height relative to the local ground.

Both MNT and MNS use the same vertical reference system for the datasets concerned.

In continental France, IGN LiDAR HD data normally use:

- Horizontal CRS: Lambert-93, EPSG:2154.
- Vertical reference: NGF-IGN69, EPSG:5720.
- Elevation unit: metres.

Verify these properties for the actual datasets retrieved.

### Important consequences

- Do not download MNT rasters covering the entire observation area.
- Retrieve only one MNT elevation value per observer position.
- Download multiresolution MNS rasters for the surrounding area.
- Do not retrieve MNH data.
- Do not subtract the local MNT from each MNS pixel.
- Do not retrieve separate building or vegetation datasets.
- Do not use GPS ellipsoidal altitude as a substitute for IGN ground elevation without the appropriate vertical datum transformation.

The entire geographical input is therefore:

**One MNT elevation value + N multiresolution MNS rasters.**

## 4. IGN data acquisition

### MNS raster service

Endpoint:

https://data.geopf.fr/wms-r

MNS layer:

`IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`

Use WMS GetMap requests with:

- `SERVICE=WMS`
- `VERSION=1.3.0`
- `REQUEST=GetMap`
- `LAYERS=IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`
- `STYLES=`
- `CRS=EPSG:2154`
- `FORMAT=image/geotiff`
- `BBOX=<xmin,ymin,xmax,ymax>`
- `WIDTH=<width>`
- `HEIGHT=<height>`

Investigate whether raw BIL32 is supported and preferable to GeoTIFF for simplicity and performance.

The service must return actual numerical elevation values, not rendered images, coloured elevation maps or hillshading.

Prefer Float32 elevation data.

### MNT point elevation

Investigate and validate the simplest single-point elevation request using the IGN altimetry API:

https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json

Select an appropriate MNT resource from the official resource catalogue:

https://data.geopf.fr/altimetrie/resources

A previously tested resource is:

`ign_lidar_hd_mnx_multi_wld`

The primary `z` field represented MNT elevation in our previous tests.

Verify this behaviour and determine whether a dedicated MNT resource or a minimal response format is available.

The corresponding MNT WMS layer is:

`IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`

However, downloading a complete MNT raster is not necessary for the initial architecture.

### Documentation

https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/calcul-altimetrique/

https://data.geopf.fr/altimetrie/api/index.html

Before implementing the production client, verify:

- Actual layer availability.
- Supported raster formats.
- Numerical encoding.
- NoData representation.
- Raster georeferencing.
- Vertical reference.
- Maximum raster dimensions.
- CORS compatibility.
- Compression.
- API rate limits.
- Usage conditions.
- Actual geographic coverage.

Do not assume undocumented API capabilities.

## 5. Adaptive spatial resolution

The maximum distance must be a user-configurable parameter.

The application should automatically adapt its geographical sampling resolution according to distance from the observer.

The key observation is that the angular impact of elevation errors decreases with distance.

For small elevation errors:

`angular_error ≈ atan(elevation_error / distance)`

A 20 m elevation error represents approximately:

| Distance | Angular error |
|---:|---:|
| 100 m | 11.31° |
| 500 m | 2.29° |
| 1 km | 1.15° |
| 5 km | 0.229° |
| 10 km | 0.115° |
| 20 km | 0.057° |
| 50 km | 0.023° |

Consequently:

- Nearby buildings and trees require high-resolution data.
- Intermediate terrain can use moderately coarse data.
- Distant mountains can generally be represented using much coarser elevation rasters.

Do not retrieve native 0.5 m elevation data for the entire observation area.

The approximate continuous relationship is:

`pixel_size(distance) = max(native_resolution, k * distance)`

An initial value of `k = 0.002` corresponds to an angular pixel footprint of approximately 0.115° when evaluated at that distance.

This is a spatial sampling heuristic, not a guarantee of horizon elevation accuracy.

## 6. Geometric progression of raster levels

Implement adaptive resolution using a geometric progression of nested rasters.

Initial parameters:

| Coverage radius | Pixel size | Raster dimensions | Raw Float32 size |
|---:|---:|---:|---:|
| 250 m | 0.5 m | 1000 × 1000 | 4 MB |
| 1 km | 2 m | 1000 × 1000 | 4 MB |
| 4 km | 8 m | 1000 × 1000 | 4 MB |
| 16 km | 32 m | 1000 × 1000 | 4 MB |
| 64 km | 128 m | 1000 × 1000 | 4 MB |

Each level multiplies the coverage radius and pixel size by four while maintaining approximately the same number of pixels.

The number of raster levels therefore grows logarithmically with the requested maximum distance.

For a maximum distance of 50 km, adapt the final raster level:

| Data | Radius | Resolution | Raw size |
|---|---:|---:|---:|
| MNT | Single point | Native | Negligible |
| MNS | 250 m | 0.5 m | 4 MB |
| MNS | 1 km | 2 m | 4 MB |
| MNS | 4 km | 8 m | 4 MB |
| MNS | 16 km | 32 m | 4 MB |
| MNS | 50 km | 100 m | 4 MB |

Target for this initial centred-raster strategy:

- 1 MNT request.
- 5 MNS requests.
- 6 API requests in total.
- Approximately 20 MB of uncompressed Float32 elevation data.

Actual transfer volume will depend on the encoding, compression and service behaviour.

These parameters are starting points for experimentation, not immutable design constraints.

Make the following parameters configurable internally:

- Native spatial resolution: 0.5 m.
- Target raster width: 1000 pixels.
- Geometric scale factor: 4.
- Maximum observation distance.
- Angular output resolution.
- Download budget.
- Memory budget.
- Maximum number of requests.
- Optional accuracy target.

For shorter maximum distances, retrieve fewer or smaller rasters.

Use the finest available raster at each location.

Avoid processing overlapping regions redundantly.

Note that the angular footprint of a pixel varies within each distance band. A geometric scale factor of four is a compromise between the number of requests and spatial accuracy.

## 7. Raster aggregation and accuracy

IGN elevation pyramids may use average aggregation when reducing spatial resolution.

The exact aggregation and resampling behaviour of the production WMS layer must be verified experimentally.

Possible aggregation methods include:

- Mean.
- Nearest neighbour.
- Bilinear interpolation.
- Maximum.
- Minimum.

Maximum elevation aggregation would be particularly interesting for conservative horizon estimation, but it does not appear to be a documented WMS capability.

Do not make maximum aggregation a prerequisite.

Average aggregation can underestimate:

- Narrow buildings.
- Trees.
- Chimneys.
- Mountain peaks.
- Narrow ridges.

However, this is generally less problematic for distant obstacles because their angular contribution decreases with distance.

The application should:

- Use high-resolution data for nearby obstacles.
- Accept coarser resolution for distant terrain.
- Document the limitations of raster aggregation.
- Distinguish estimated visibility from guaranteed visibility.
- Optionally refine critical areas when a celestial object passes close to the estimated horizon.

Do not assume averaged elevation data provide a conservative upper bound for obstacles.

Do not confuse constant angular pixel footprint with constant vertical angular accuracy.

## 8. Local horizon computation in Rust/WASM

Compute the complete horizon from the downloaded MNS rasters.

For each relevant elevation pixel:

1. Determine its geographical position.
2. Compute its horizontal or geodesic distance from the observer.
3. Compute its true geographical azimuth.
4. Calculate its apparent elevation angle.
5. Update the corresponding angular horizon bin.

Observer altitude:

`observer_z = mnt_at_observer + observer_height`

Approximate apparent elevation angle, including Earth's curvature:

`angle = atan2(mns_z - observer_z - distance² / (2 * earth_radius), distance)`

Mean Earth radius:

`6371000 m`

The horizon is the maximum obstruction angle for each azimuth:

`horizon(azimuth) = max(obstacle_elevation_angles)`

The MNS value can be used directly because it already represents the absolute surface elevation.

The MNT is only used to determine the observer's altitude.

Account for:

- Lambert-93 projection.
- Projection scale distortion.
- Grid convergence.
- True north versus grid north.
- Raster pixel-centre coordinates.
- Raster orientation.
- Pixel angular footprint.
- Missing elevation values.
- Earth curvature.
- Maximum observation distance.
- Angular wraparound at 360°.
- Observer positions inside raster pixels.
- Zero-distance samples.
- Overlapping raster levels.

For longer distances, evaluate a more rigorous geodetic approach using WGS84 and local East-North-Up coordinates if necessary.

Keep atmospheric refraction separate from pure geometric visibility.

Retain the coordinates, elevation, distance and source resolution of the dominant obstacle for each azimuth whenever practical.

Never interpret missing raster data as unobstructed sky.

## 9. Horizon calculation algorithms

Evaluate two local approaches.

### Algorithm A — Raster traversal

Traverse all relevant MNS pixels.

For each pixel:

- Compute distance.
- Compute azimuth.
- Compute apparent elevation.
- Update the angular bins covered by the pixel.

Conceptually:

```rust
for pixel in raster {
    let distance = distance_to_observer(pixel);

    if distance <= 0.0 || distance > max_distance {
        continue;
    }

    let azimuth = true_azimuth(pixel);
    let curvature = distance.powi(2) / (2.0 * EARTH_RADIUS);

    let angle =
        (pixel.elevation - observer_z - curvature)
            .atan2(distance);

    update_horizon(azimuth, angle);
}
```

This is illustrative pseudocode. The real implementation must also account for pixel footprints, raster overlaps, missing data and coordinate transformations.

### Algorithm B — Radial ray casting

For each azimuth:

- Traverse a ray from the observer.
- Select the finest suitable raster according to position.
- Sample the MNS.
- Compute apparent elevation angles.
- Retain the maximum angle.

Benchmark both algorithms for:

- Numerical accuracy.
- Execution time.
- Memory usage.
- Mobile performance.
- Behaviour with narrow obstacles.
- Handling of multiresolution data.

Select the simplest reliable implementation.

Angular output resolution is independent of the number of API requests.

For example, the application may compute:

- 360 bins at 1°.
- 3,600 bins at 0.1°.
- 36,000 bins at 0.01°.

However, finer angular bins do not compensate for coarse geographical data.

## 10. Progressive computation

Download the closest, highest-resolution MNS raster first.

Retrieve the observer's MNT elevation independently.

Display an initial local horizon as soon as both inputs are available.

Then progressively incorporate more distant raster levels until reaching the maximum requested distance.

The horizon should update after every successfully processed level.

For each angular direction, preserve the maximum obstruction angle found so far, provided the same sampling and overlap policy remains applicable.

The user should not have to wait for every raster before seeing a first result.

The interface should indicate:

- Current coverage radius.
- Maximum requested distance.
- Current spatial resolution.
- Number of API requests.
- Downloaded data volume.
- Calculation duration.
- Cache hits.
- Missing coverage.
- Calculation progress.

Support cancellation at any time.

Run heavy calculations in a Web Worker to keep the interface responsive.

## 11. Tile caching and nearby observation positions

Centred nested rasters are a convenient initial implementation because they minimize the number of requests and simplify the prototype.

However, investigate using an aligned, deterministic tile grid for production.

A fixed tile grid would allow nearby observation positions to share cached elevation data.

Each tile should be defined by:

- Dataset.
- Projection.
- Resolution level.
- Tile size.
- Tile X index.
- Tile Y index.
- Dataset version, when available.

Cache keys should include these properties.

Use IndexedDB for persistent browser storage.

Implement:

- Configurable cache size.
- Cache eviction policy.
- Cache statistics.
- Duplicate request prevention.
- Dataset version handling.
- Manual cache clearing.
- Reuse of existing tiles.

When the observer moves:

1. Retrieve the new MNT elevation.
2. Identify cached MNS tiles covering the new observation area.
3. Reuse tiles wherever coverage and resolution are sufficient.
4. Download only missing tiles.
5. Recompute the horizon locally.

A fixed tile grid may require more requests for the first observation position than centred rasters, but should improve reuse across nearby locations.

Benchmark both approaches before making a final decision.

### Recalculation without API requests

When the observer height changes:

- Recompute the observer altitude.
- Recompute the horizon using cached MNS data.

When the date or time changes:

- Recompute astronomical ephemerides locally.
- Reuse the existing horizon.

When the celestial object changes:

- Recompute its topocentric coordinates locally.
- Reuse the existing horizon.

When angular output resolution changes:

- Recompute the horizon from cached raster data.

When the maximum observation distance decreases:

- Reuse the existing data.
- Ignore pixels beyond the requested radius.

When the maximum observation distance increases:

- Retrieve only the additional data required.

The objective is to retrieve geographical data once and reuse it for as many calculations as possible.

## 12. API usage and network management

All API requests must originate directly from the user's browser.

No backend or proxy.

Previously identified IGN documentation indicates rate limits of approximately:

- Altimetry API: 5 requests per second per IP.
- WMS Raster: 40 requests per second per IP.

Verify the current official limits and usage conditions.

Do not treat these values as daily request quotas.

Use conservative request scheduling rather than maximizing the allowed request rate.

Implement:

- Request queue.
- Configurable rate limits.
- Limited concurrency.
- HTTP 429 handling.
- Retry-After support.
- Exponential backoff.
- Network error handling.
- Request cancellation through AbortController.
- Timeout management.
- Duplicate request prevention.
- Progress reporting.
- Cache-first acquisition.
- Transfer-volume measurements.

The application should minimize server load and network traffic.

The six-request centred-raster strategy should already be substantially more economical in request count than the previous radial elevation profile architecture.

Actual speed improvements must be measured, not assumed.

## 13. Binary raster decoding

Evaluate the simplest reliable way of decoding numerical elevation rasters.

Possible implementations:

- Rust `tiff` crate compiled to WASM.
- `geotiff.js`.
- Raw BIL32 decoding, if supported.
- Other lightweight Rust-compatible raster decoders.

Prefer a solution with minimal dependencies and good browser compatibility.

Internally represent elevations using contiguous Float32 storage where appropriate.

Avoid converting binary raster data to large JSON structures.

Minimize unnecessary copies between JavaScript and WebAssembly memory.

Consider transferable ArrayBuffers when exchanging data with Web Workers.

Keep sufficient numerical precision for distance, coordinate transformation and angular computations.

## 14. Astronomical computations

Preserve the original requirement for local astronomical ephemerides.

Evaluate Rust libraries compatible with `wasm32-unknown-unknown`, including:

- `solar-ephemeris`
- `siderust`
- `astro-rust`

Verify:

- Actual supported astronomical objects.
- Accuracy.
- Topocentric coordinate support.
- Licensing.
- Dependencies.
- Binary size.
- WASM compilation.
- Performance.

Do not assume library capabilities without testing them.

All astronomical calculations must run locally without external astronomical APIs at runtime.

Priority objects:

- Sun.
- Moon.
- Mercury.
- Venus.
- Mars.
- Jupiter.
- Saturn.
- Uranus.
- Neptune.
- Bright stars.

Compute true topocentric azimuth and elevation from the observer's geographical location and observation time.

Geometric visibility is determined by:

`clearance = object_elevation - horizon(object_azimuth)`

Interpretation:

- Positive clearance: estimated geometrically visible.
- Negative clearance: estimated geometrically obstructed.
- Clearance close to zero: potentially uncertain; optional refinement may be useful.
- Missing geographical coverage: visibility may be undetermined.

The uncertainty threshold should be configurable and must not be presented as a validated error bound unless supported by measurements.

Later, support:

- Visibility intervals.
- Rise and set times accounting for terrain.
- Solar and lunar disk visibility.
- Partial occultation.
- Celestial trajectories.
- Optional atmospheric refraction.

Distinguish geometric visibility from actual visibility affected by weather, clouds, atmospheric extinction, daylight and light pollution.

## 15. User interface

Keep the interface simple.

The user should provide:

- GPS coordinates, manually or through browser geolocation.
- Observer height above ground, default 1.7 m.
- Maximum obstacle distance.
- Observation date and time.
- Selected celestial object.

Do not require the user to configure spatial or angular sampling parameters manually.

Automatically select suitable raster levels and resolutions.

Provide:

- Calculation button.
- Cancellation button.
- Progressive horizon visualization.
- 360° panoramic horizon graph.
- Estimated visibility.
- Angular clearance.
- Dominant obstacle information.
- Download and cache statistics.
- Clear indications of missing coverage.

The horizon graph should use:

- Azimuth from 0° to 360° on the horizontal axis.
- Elevation angle on the vertical axis.
- A shaded obstruction mask.
- Cardinal directions.
- Celestial object positions and trajectories.
- Clear representation of incomplete or uncertain data.

Use Canvas or SVG as appropriate.

Provide an optional advanced or debugging panel showing:

- Raster bounding boxes.
- Raster dimensions.
- Spatial resolution.
- API requests.
- Download size.
- Processing duration.
- Memory usage.
- Cache behaviour.

The application must remain usable on mobile devices.

Project identity:

**Skyline Astro**

*Your sky. Your real horizon.*

## 16. Data limitations

The MNS is a 2.5D representation of the Earth's surface.

It cannot fully represent:

- Openings in buildings.
- Bridges and overhangs.
- Visibility underneath tree canopies.
- Transparent structures.
- Complex three-dimensional objects.
- Temporary obstacles.
- Changes occurring after the LiDAR acquisition date.

If the MNS elevation at the observer's position is significantly higher than the observer's absolute altitude, warn that the observer may be located inside or underneath an obstacle.

Do not automatically conclude that the entire sky is invisible in this situation.

Treat this as a limitation of the surface model.

Handle missing LiDAR coverage explicitly.

Do not silently substitute zero elevation for missing data.

## 17. Suggested project organization

Adapt the existing structure rather than unnecessarily rebuilding the project.

Indicative structure:

```text
skyline-astro/
├── AGENTS.md
├── README.md
├── SPECIFICATIONS.md
├── Cargo.toml
├── src/
│   ├── lib.rs
│   ├── geodesy.rs
│   ├── raster.rs
│   ├── multiresolution.rs
│   ├── sampling.rs
│   ├── horizon.rs
│   ├── ephemeris.rs
│   └── visibility.rs
├── tests/
├── benchmarks/
├── web/
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   ├── ign.js
│   ├── worker.js
│   ├── cache.js
│   └── pkg/
├── scripts/
└── .gitignore
```

Prefer:

- Rust for numerical computations.
- wasm-bindgen for JavaScript interoperability.
- wasm-pack or an equivalent simple WASM build workflow.
- Web Workers for heavy computations.
- Fetch API for network requests.
- IndexedDB for persistent cache.
- Native HTML, CSS and JavaScript for the interface.

Avoid heavy frameworks unless their introduction is clearly justified.

## 18. First implementation and benchmarks

Do not prefill a user's location or send geographic requests on page load. Only request geolocation after an explicit user action. Use synthetic positions for unit tests and a public square for opt-in network benchmarks. Never commit personal coordinates, bounding boxes or profile exports.

The public benchmark uses Place Bellecour in Lyon, with an observer height of 1.7 m and a maximum distance of 50 km.

Implementation sequence:

1. Inspect the existing project and development environment.
2. Update AGENTS.md and SPECIFICATIONS.md.
3. Validate the WMS service and its direct browser accessibility.
4. Validate the single-point MNT request.
5. Retrieve and decode one numerical MNS raster.
6. Verify elevation values, projection, orientation and georeferencing.
7. Test the raster aggregation behaviour at several resolutions.
8. Implement multiresolution raster planning.
9. Compute a first local 360° horizon in Rust/WASM.
10. Add progressively more distant raster levels.
11. Implement adaptive maximum-distance handling.
12. Compare the computed horizon against selected `elevationLine` profiles.
13. Benchmark network transfer, processing time, memory usage and accuracy.
14. Test multiple nearby observer positions.
15. Evaluate centred rasters versus an aligned tile grid.
16. Implement persistent caching.
17. Integrate astronomical ephemerides.
18. Display celestial visibility relative to the computed horizon.

For the aggregation benchmark, retrieve the same area at multiple resolutions and compare:

- Native elevation values.
- Locally computed mean aggregation.
- Locally computed maximum aggregation.
- Actual coarse WMS elevation values.
- Resulting horizon angle differences.

Use synthetic data and real IGN data.

## 19. Testing and quality requirements

Implement tests covering:

- Known synthetic terrain geometries.
- Flat terrain.
- Single buildings.
- Narrow obstacles.
- Mountain ridges.
- Observer height changes.
- Earth curvature correction.
- Distance calculations.
- True geographical azimuth.
- Lambert-93 transformations.
- Raster indexing and orientation.
- Angular pixel footprints.
- Multiresolution overlaps.
- Maximum-distance clipping.
- Missing elevation values.
- Azimuth wraparound at 360°.
- Progressive horizon accumulation.
- Cache keys.
- Cache reuse.
- API failures.
- Request cancellation.
- Celestial visibility computations.

Benchmark execution in a browser using WASM.

Compile and execute tests regularly.

Do not invent API capabilities, numerical accuracy or benchmark results.

Clearly distinguish:

- Verified behaviour.
- Experimental parameters.
- Architectural assumptions.
- Known limitations.
- Unresolved technical questions.

## 20. Final architectural principle

Skyline Astro should retrieve the minimum geographical information necessary:

**One MNT elevation value per observer position and a small set of reusable multiresolution MNS rasters.**

All other operations should run locally:

- Geodesy.
- Horizon calculation.
- Angular refinement.
- Observer height adjustment.
- Astronomical ephemerides.
- Visibility prediction.
- Observation planning.

The maximum observation distance is user-configurable, and the geographical sampling strategy automatically adapts to it.

Prioritize simplicity, performance, reusable data and minimal API usage over unnecessary precision or architectural complexity.

## 21. Implementation decisions

- The application uses the dedicated non-interpolated MNT resource with `zonly=true` and the Lambert-93 MNS layer with `image/x-bil;bits=32`. The WMS request carries all georeferencing. A GeoTIFF comparison validates the byte order, pixel spacing and NoData tag.
- Each observer uses 720 angular bins by default. Local raster traversal, rather than a per-azimuth network request, determines the obstruction mask. Missing coverage remains explicit.
- The production cache stores pixel-aligned windows and missing strips in IndexedDB. A fixed-grid alternative and ray casting are available for benchmarking. See the README for dimensions, experimental timings and limits.
- A separate worker runs Rust topocentric ephemerides. Changes to time or object leave the geographical worker idle.
- Comparison against elevationLine uses archived responses, avoiding acquisition of unrelated height channels.
