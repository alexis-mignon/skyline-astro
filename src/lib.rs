const R: f64 = 6371000.;
const A: f64 = 6378137.;
const E2: f64 = 0.0066943799901413165;

fn radii(p: f64) -> (f64, f64) {
    let w = 1. - E2 * p.sin().powi(2);
    let n = A / w.sqrt();
    (n * (1. - E2) / w, n)
}

// WGS84 geodesic differential equations, away from poles.
fn rate([p, _, a]: [f64; 3]) -> [f64; 3] {
    let (m, n) = radii(p);
    [a.cos() / m, a.sin() / (n * p.cos()), a.sin() * p.tan() / n]
}
pub fn destination(lat: f64, lon: f64, az: f64, d: f64) -> Vec<f64> {
    let mut x = [lat, lon, az].map(f64::to_radians);
    let count = (d / 2000.).ceil().max(1.) as usize;
    let h = d / count as f64;
    for _ in 0..count {
        let shift = |k: [f64; 3], s: f64| std::array::from_fn(|i| x[i] + k[i] * s);
        let a = rate(x);
        let b = rate(shift(a, h / 2.));
        let c = rate(shift(b, h / 2.));
        let e = rate(shift(c, h));
        x = shift(
            std::array::from_fn(|i| (a[i] + 2. * b[i] + 2. * c[i] + e[i]) / 6.),
            h,
        );
    }
    vec![x[0].to_degrees(), x[1].to_degrees()]
}

// Invert the direct solution by correcting the tangent-plane residual.
pub fn inverse(lat: f64, lon: f64, y: f64, x: f64) -> Vec<f64> {
    let p = y.to_radians();
    let (m, n) = radii(p);
    let (mut east, mut north) = (0.0_f64, 0.0_f64);
    let mut q = vec![lat, lon];
    for _ in 0..7 {
        east += (x - q[1]).to_radians() * n * p.cos();
        north += (y - q[0]).to_radians() * m;
        let az = east.atan2(north).to_degrees().rem_euclid(360.);
        let d = east.hypot(north);
        if !d.is_finite() || d > 300000. {
            return vec![f64::NAN; 2];
        }
        q = destination(lat, lon, az, d);
        if (q[0] - y).abs() + (q[1] - x).abs() < 1e-10 {
            return vec![d, az];
        }
    }
    vec![f64::NAN; 2]
}
#[unsafe(no_mangle)]
pub extern "C" fn delta(a: f64, b: f64) -> f64 {
    (a - b + 180.).rem_euclid(360.) - 180.
}
#[unsafe(no_mangle)]
pub extern "C" fn angle(d: f64, surface: f64, eye: f64) -> f64 {
    if d <= 0. || surface == -99999. || eye == -99999. {
        return f64::NAN;
    }
    (surface - eye - d * d / (2. * R)).atan2(d).to_degrees()
}
#[unsafe(no_mangle)]
pub extern "C" fn direct_component(lat: f64, lon: f64, az: f64, d: f64, index: u32) -> f64 {
    if !(0.0..=100000.).contains(&d) {
        return f64::NAN;
    }
    destination(lat, lon, az, d)[index as usize % 2]
}
#[unsafe(no_mangle)]
pub extern "C" fn inverse_component(lat: f64, lon: f64, y: f64, x: f64, index: u32) -> f64 {
    inverse(lat, lon, y, x)[index as usize % 2]
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn geometry() {
        assert!((angle(100., 200. + 5000. / R, 100.) - 45.).abs() < 1e-10);
        assert!((angle(50000., 0., 0.) + 0.22483).abs() < 0.00001);
        assert!(angle(2., -99999., 1.).is_nan());
        assert_eq!(delta(359., 1.), -2.);
    }
    #[test]
    fn geodesics() {
        assert!((destination(0., 0., 90., A.to_radians())[1] - 1.).abs() < 1e-10);
        for a in (0..360).step_by(15) {
            let q = destination(45.0, 6.0, a as f64, 50000.);
            let v = inverse(45.0, 6.0, q[0], q[1]);
            assert!((v[0] - 50000.).abs() < 0.001 && delta(v[1], a as f64).abs() < 1e-6);
        }
    }
}

mod raster;

#[unsafe(no_mangle)]
pub extern "C" fn sky(seconds: f64, lat: f64, lon: f64, z: f64) -> *const u8 {
    solar_ephemeris::sky_snapshot(seconds, lat, lon, z)
}
#[unsafe(no_mangle)]
pub extern "C" fn sky_size() -> usize {
    solar_ephemeris::result_len()
}
#[unsafe(no_mangle)]
pub extern "C" fn clearance(alt: f64, horizon: f64) -> f64 {
    alt - horizon
}

// body_track returns apparent altitude. Undo its documented standard lift
// for the plotted path only. The selected instant uses alt_deg directly.
#[unsafe(no_mangle)]
pub extern "C" fn geometric(apparent: f64) -> f64 {
    let mut h = apparent;
    for _ in 0..10 {
        h = apparent - solar_ephemeris::coords::refraction_deg(h)
    }
    h
}

#[unsafe(no_mangle)]
pub extern "C" fn star_track(ra: f64, dec: f64, lat: f64, lon: f64, t: f64, i: u32) -> f64 {
    use solar_ephemeris::{coords, time, timescales::AstroTime};
    let epoch = AstroTime::from_jd_utc(time::jd_from_unix(t));
    let c = time::centuries(epoch.jd_tt);
    let (psi, eps) = time::nutation_deg(c);
    let sidereal = time::gast_deg(epoch.jd_ut1, psi, time::mean_obliquity_deg(c) + eps) + lon;
    let (alt, az) = coords::alt_az(ra, dec, sidereal, lat);
    if i == 0 { alt } else { az }
}
