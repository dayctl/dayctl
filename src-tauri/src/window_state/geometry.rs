use serde::{Deserialize, Serialize};

const MIN_WIDTH: f64 = 400.0;
const MIN_HEIGHT: f64 = 400.0;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    fn overlap(&self, other: &Rect) -> f64 {
        let width = (self.x + self.width).min(other.x + other.width) - self.x.max(other.x);
        let height = (self.y + self.height).min(other.y + other.height) - self.y.max(other.y);

        width.max(0.0) * height.max(0.0)
    }

    pub fn contains(&self, x: f64, y: f64) -> bool {
        (self.x..self.x + self.width).contains(&x) && (self.y..self.y + self.height).contains(&y)
    }

    fn is_valid(&self) -> bool {
        [self.x, self.y, self.width, self.height]
            .iter()
            .all(|value| value.is_finite())
            && self.width > 0.0
            && self.height > 0.0
    }
}

pub fn fit(saved: Rect, screens: &[Rect]) -> Option<Rect> {
    if !saved.is_valid() {
        return None;
    }

    let screen = screens.iter().skip(1).fold(screens.first()?, |best, next| {
        if saved.overlap(next) > saved.overlap(best) {
            next
        } else {
            best
        }
    });
    let width = saved.width.clamp(MIN_WIDTH.min(screen.width), screen.width);
    let height = saved
        .height
        .clamp(MIN_HEIGHT.min(screen.height), screen.height);

    Some(Rect {
        x: saved.x.clamp(screen.x, screen.x + screen.width - width),
        y: saved.y.clamp(screen.y, screen.y + screen.height - height),
        width,
        height,
    })
}

#[cfg(test)]
mod tests {
    use super::{Rect, fit};

    const PRIMARY: Rect = Rect {
        x: 0.0,
        y: 25.0,
        width: 1440.0,
        height: 875.0,
    };
    const SECONDARY: Rect = Rect {
        x: 1440.0,
        y: 0.0,
        width: 1920.0,
        height: 1080.0,
    };

    fn rect(x: f64, y: f64, width: f64, height: f64) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }

    #[test]
    fn keeps_geometry_that_is_already_visible() {
        let saved = rect(1600.0, 100.0, 900.0, 700.0);

        assert_eq!(fit(saved, &[PRIMARY, SECONDARY]), Some(saved));
    }

    #[test]
    fn moves_a_window_from_a_removed_monitor_onto_the_primary_one() {
        assert_eq!(
            fit(rect(1600.0, 100.0, 900.0, 700.0), &[PRIMARY]),
            Some(rect(540.0, 100.0, 900.0, 700.0))
        );
    }

    #[test]
    fn clamps_size_to_the_screen_and_the_minimum() {
        assert_eq!(
            fit(rect(-50.0, -50.0, 4000.0, 3000.0), &[PRIMARY]),
            Some(PRIMARY)
        );
        assert_eq!(
            fit(rect(10.0, 30.0, 1.0, 1.0), &[PRIMARY]),
            Some(rect(10.0, 30.0, 400.0, 400.0))
        );
    }

    #[test]
    fn rejects_invalid_geometry_and_missing_screens() {
        for saved in [
            rect(0.0, 0.0, 0.0, 600.0),
            rect(0.0, 0.0, 800.0, -1.0),
            rect(f64::NAN, 0.0, 800.0, 600.0),
            rect(0.0, f64::INFINITY, 800.0, 600.0),
        ] {
            assert_eq!(fit(saved, &[PRIMARY]), None);
        }
        assert_eq!(fit(rect(0.0, 0.0, 800.0, 600.0), &[]), None);
    }
}
