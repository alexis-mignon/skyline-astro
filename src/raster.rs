//! Lambert-93. Local conformal scale and meridian convergence at the observer.
use super::{angle, radii};
use std::cell::RefCell;
const N: f64 = 0.725607765053267;
const E: f64 = 0.081819191042816;
const C: f64 = 11754255.426096;
const YS: f64 = 12655612.049876;

fn project(lat: f64, lon: f64) -> [f64; 4] {
    let p = lat.to_radians();
    let g = N * (lon - 3.).to_radians();
    let r = C * (-N * (p.tan().asinh() - E * (E * p.sin()).atanh())).exp();
    [
        700000. + r * g.sin(),
        YS - r * g.cos(),
        g.to_degrees(),
        N * r / (radii(p).1 * p.cos()),
    ]
}

#[unsafe(no_mangle)]
pub extern "C" fn lambert(lat: f64, lon: f64, i: usize) -> f64 {
    project(lat, lon)[i % 4]
}

fn geographic(x: f64, y: f64) -> [f64; 2] {
    let (a, b) = (x - 700000., YS - y);
    let iso = (C / a.hypot(b)).ln() / N;
    let mut p = iso.sinh().atan();
    for _ in 0..5 {
        p = (iso + E * (E * p.sin()).atanh()).sinh().atan()
    }
    [p.to_degrees(), 3. + (a.atan2(b) / N).to_degrees()]
}

#[derive(Default)]
struct Engine {
    origin: [f64; 4],
    eye: f64,
    pixels: Vec<f32>,
    // angle, distance, altitude, projected x/y, resolution, missing, latitude/longitude
    bins: Vec<[f64; 9]>,
    // Per azimuth: nearest horizontal distance at each elevation, bottom to top.
    depth: Vec<f32>,
    rows: usize,
    previous: Option<[f64; 4]>,
}
thread_local! { static ENGINE:RefCell<Engine>=RefCell::new(Engine::default()); }

#[unsafe(no_mangle)]
pub extern "C" fn begin(lat: f64, lon: f64, ground: f64, height: f64, n: usize) {
    ENGINE.with_borrow_mut(|s| {
        s.origin = project(lat, lon);
        s.eye = ground + height;
        s.bins = vec![[-91., 0., 0., 0., 0., 0., 0., 0., 0.]; n.clamp(1, 36000)];
        // Keep the depth buffer below 12 MB even for experimental fine azimuth grids.
        s.rows = (3_000_000 / s.bins.len()).min(721) | 1;
        s.depth = vec![f32::INFINITY; s.rows * s.bins.len()];
        s.previous = None;
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn buffer(n: usize) -> *mut f32 {
    ENGINE.with_borrow_mut(|s| {
        s.pixels.resize(n, 0.);
        s.pixels.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn depth_ptr() -> *const f32 {
    ENGINE.with_borrow(|s| s.depth.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn depth_rows() -> usize {
    ENGINE.with_borrow(|s| s.rows)
}

struct Grid {
    left: f64,
    top: f64,
    step: f64,
    size: usize,
    limit: f64,
}
impl Engine {
    fn visit(&mut self, g: &Grid, col: usize, row: usize, ray: Option<usize>) {
        let [ox, oy, conv, scale] = self.origin;
        let x = g.left + (col as f64 + 0.5) * g.step;
        let y = g.top - (row as f64 + 0.5) * g.step;
        if let Some([l, b, r, t]) = self.previous
            && x >= l
            && x < r
            && y > b
            && y <= t
        {
            return;
        }
        let (dx, dy) = (x - ox, y - oy);
        let dist = (dx * dx + dy * dy).sqrt();
        let d = dist / scale;
        // The observer's own cell only contributes to the roof warning.
        if (dx.abs() < g.step / 2. && dy.abs() < g.step / 2.) || d == 0. || d > g.limit {
            return;
        }
        let z = self.pixels[row * g.size + col] as f64;
        let valid = z.is_finite() && (-1000.0..10000.).contains(&z);
        let theta = angle(d, z, self.eye);
        let count = self.bins.len() as i32;
        let (first, last) = if let Some(i) = ray {
            (i as i32, i as i32)
        } else {
            let factor = count as f64 / 360.;
            let az = (dx.atan2(dy).to_degrees() + conv) * factor;
            // Exact tangent corners close to the observer. Farther away the
            // linearised half-width has an O((step / distance)^2) error.
            let (lo, hi) = if dist < 64. * g.step {
                let mut lo = 0.0_f64;
                let mut hi = 0.0_f64;
                for u in [-0.5 * g.step, 0.5 * g.step] {
                    for v in [-0.5 * g.step, 0.5 * g.step] {
                        let offset = (dy * u - dx * v)
                            .atan2(dist * dist + dx * u + dy * v)
                            .to_degrees()
                            * factor;
                        lo = lo.min(offset);
                        hi = hi.max(offset);
                    }
                }
                (lo, hi)
            } else {
                let half =
                    ((dx.abs() + dy.abs()) * g.step * 0.5 / (dist * dist)).to_degrees() * factor;
                (-half, half)
            };
            (
                (az + lo - 0.5).ceil() as i32,
                (az + hi + 0.5).floor() as i32,
            )
        };
        let row = ((theta + 90.) * ((self.rows - 1) as f64 / 180.)).floor() as usize;
        for i in first..=last {
            let index = i.rem_euclid(count) as usize;
            let bin = &mut self.bins[index];
            if !valid {
                bin[6] = 1.;
                continue;
            }
            let top = &mut self.depth[index * self.rows + row];
            *top = top.min(d as f32);
            if theta > bin[0] {
                *bin = [theta, d, z, x, y, g.step, bin[6], 0., 0.]
            }
        }
    }

    fn scan(&mut self, g: &Grid, radial: bool) {
        let n = g.size;
        if radial {
            // Comparison method: nearest pixel at half-cell intervals along true bearings.
            let [ox, oy, conv, scale] = self.origin;
            for i in 0..self.bins.len() {
                let (east, north) = (360. * i as f64 / self.bins.len() as f64 - conv)
                    .to_radians()
                    .sin_cos();
                let mut r = g.step * 0.5;
                let mut prev = None;
                while r <= g.limit * scale {
                    let c = ((ox - g.left + r * east) / g.step).floor() as isize;
                    let j = ((g.top - oy - r * north) / g.step).floor() as isize;
                    if c < 0 || j < 0 || c >= n as isize || j >= n as isize {
                        break;
                    }
                    if prev != Some((c, j)) {
                        self.visit(g, c as usize, j as usize, Some(i));
                        prev = Some((c, j))
                    }
                    r += g.step * 0.5;
                }
            }
        } else {
            for row in 0..n {
                for col in 0..n {
                    self.visit(g, col, row, None)
                }
            }
        }
        // A surface blocks every sightline below its top. A descending minimum
        // resolves foreground occlusion and can be extended with another level.
        for column in self.depth.chunks_exact_mut(self.rows) {
            let mut nearest = f32::INFINITY;
            for cell in column.iter_mut().rev() {
                nearest = nearest.min(*cell);
                *cell = nearest;
            }
        }
        let span = n as f64 * g.step;
        self.previous = Some([g.left, g.top - span, g.left + span, g.top]);
        for bin in &mut self.bins {
            if bin[1] > 0. {
                let [lat, lon] = geographic(bin[3], bin[4]);
                bin[7] = lat;
                bin[8] = lon;
            }
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn scan(
    left: f64,
    top: f64,
    step: f64,
    size: usize,
    limit: f64,
    radial: bool,
) -> *const f64 {
    ENGINE.with_borrow_mut(|s| {
        assert_eq!(size * size, s.pixels.len());
        s.scan(
            &Grid {
                left,
                top,
                step,
                size,
                limit,
            },
            radial,
        );
        s.bins.as_ptr().cast()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn lambert_and_north() {
        let [x, y, g, k] = project(45.0, 6.0);
        assert!((x - 936341.2571).abs() < 0.001 && (y - 6437909.1508).abs() < 0.001);
        assert!((g - 2.17682).abs() < 0.002 && (k - 1.).abs() < 0.002);
        let [p, l] = geographic(x, y);
        assert!((p - 45.0).abs() < 1e-8 && (l - 6.0).abs() < 1e-8);
    }
    #[test]
    fn tower() {
        let mut s = Engine {
            origin: [0., 0., 0., 1.],
            eye: 2.,
            pixels: vec![0.; 121],
            rows: 721,
            depth: vec![f32::INFINITY; 721 * 360],
            bins: vec![[-91.; 9]; 360],
            ..Default::default()
        };
        let g = Grid {
            left: -5.5,
            top: 5.5,
            step: 1.,
            size: 11,
            limit: 4.,
        };
        s.pixels[5] = 500.; // beyond cut
        s.pixels[38] = 2.5; // foreground at 2 m, elevation about 14 degrees
        s.pixels[16] = 6.; // north, 4 metres
        s.pixels[64] = -9999.;
        s.scan(&g, false);
        for i in [0, 359, 1] {
            assert!((s.bins[i][0] - 45.).abs() < 0.001)
        }
        assert_eq!(s.depth[360], 2.);
        assert_eq!(s.depth[360 + 4 * 20], 4.);
        assert!(s.depth[360 + 4 * 46].is_infinite());
        assert_eq!(s.bins[90][6], 1.);
        assert!(s.bins[180][0] < 0.);
        s.pixels.fill(1000.);
        s.scan(&g, false);
        assert_eq!(s.bins[0][1], 4.);
    }
}
