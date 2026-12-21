//! Drawing: everything in the window is drawn here, at the screen's own scale, so it looks the same
//! on every Windows and needs nothing installed.
use fontdue::{Font, FontSettings};
use tiny_skia::{
    Color, FilterQuality, GradientStop, LinearGradient, Paint, Path, PathBuilder, Pixmap, PixmapPaint, Point, Rect, Shader,
    SpreadMode, Stroke, Transform,
};

#[derive(Clone, Copy, PartialEq)]
pub enum Face {
    Title,
    Text,
    Bold,
}

pub struct Fonts([[Font; 2]; 3]);

impl Fonts {
    pub fn load() -> Self {
        let font = |bytes: &[u8]| Font::from_bytes(bytes, FontSettings::default()).expect("font");
        // Each comes in two files: the second one holds the letters the first one lacks (ğ, ş, İ).
        Self([
            [font(include_bytes!("../art/title-latin.ttf")), font(include_bytes!("../art/title-latin-ext.ttf"))],
            [font(include_bytes!("../art/text-latin.ttf")), font(include_bytes!("../art/text-latin-ext.ttf"))],
            [font(include_bytes!("../art/bold-latin.ttf")), font(include_bytes!("../art/bold-latin-ext.ttf"))],
        ])
    }
    fn of(&self, face: Face, c: char) -> &Font {
        let pair = &self.0[face as usize];
        if pair[0].lookup_glyph_index(c) != 0 || pair[1].lookup_glyph_index(c) == 0 {
            &pair[0]
        } else {
            &pair[1]
        }
    }
}

pub fn rgb(hex: u32) -> Color {
    Color::from_rgba8((hex >> 16) as u8, (hex >> 8) as u8, hex as u8, 255)
}

/// Between two colours; `t` 0 is the first.
pub fn mix(a: Color, b: Color, t: f32) -> Color {
    let m = |x: f32, y: f32| (x + (y - x) * t).clamp(0.0, 1.0);
    Color::from_rgba(m(a.red(), b.red()), m(a.green(), b.green()), m(a.blue(), b.blue()), m(a.alpha(), b.alpha())).unwrap()
}

pub struct Canvas<'a> {
    pub px: &'a mut Pixmap,
    pub fonts: &'a Fonts,
    pub scale: f32,
    /// Everything drawn is this see-through (pages fade in and out).
    pub alpha: f32,
}

impl Canvas<'_> {
    fn paint(&self, c: Color) -> Paint<'static> {
        let mut c = c;
        c.apply_opacity(self.alpha);
        let mut p = Paint { anti_alias: true, ..Default::default() };
        p.set_color(c);
        p
    }
    fn at(&self) -> Transform {
        Transform::from_scale(self.scale, self.scale)
    }
    /// A one-unit line's position on whole pixels, so it is sharp.
    fn snap(&self, v: f32) -> f32 {
        (v * self.scale).round() / self.scale
    }
    pub fn fill(&mut self, x: f32, y: f32, w: f32, h: f32, c: Color) {
        let (l, t, r, b) = (self.snap(x), self.snap(y), self.snap(x + w), self.snap(y + h));
        if let Some(rect) = Rect::from_ltrb(l, t, r.max(l + 0.01), b.max(t + 0.01)) {
            let mut p = self.paint(c);
            p.anti_alias = false;
            self.px.fill_rect(rect, &p, self.at(), None);
        }
    }
    /// Filled from one colour at the top (or left) to another.
    pub fn shade(&mut self, x: f32, y: f32, w: f32, h: f32, from: Color, to: Color, across: bool) {
        let (l, t, r, b) = (self.snap(x), self.snap(y), self.snap(x + w), self.snap(y + h));
        let Some(rect) = Rect::from_ltrb(l, t, r.max(l + 0.01), b.max(t + 0.01)) else { return };
        let (mut a, mut z) = (from, to);
        a.apply_opacity(self.alpha);
        z.apply_opacity(self.alpha);
        let end = if across { Point::from_xy(r, t) } else { Point::from_xy(l, b) };
        let stops = vec![GradientStop::new(0.0, a), GradientStop::new(1.0, z)];
        let shader = LinearGradient::new(Point::from_xy(l, t), end, stops, SpreadMode::Pad, Transform::identity());
        let p = Paint { shader: shader.unwrap_or(Shader::SolidColor(a)), ..Default::default() };
        self.px.fill_rect(rect, &p, self.at(), None);
    }
    /// A one-pixel frame inside the box.
    pub fn frame(&mut self, x: f32, y: f32, w: f32, h: f32, c: Color) {
        let one = (self.scale.round().max(1.0)) / self.scale;
        self.fill(x, y, w, one, c);
        self.fill(x, y + h - one, w, one, c);
        self.fill(x, y + one, one, h - 2.0 * one, c);
        self.fill(x + w - one, y + one, one, h - 2.0 * one, c);
    }
    pub fn lines(&mut self, points: &[(f32, f32)], width: f32, c: Color) {
        let mut b = PathBuilder::new();
        for (i, (x, y)) in points.iter().enumerate() {
            if i == 0 {
                b.move_to(*x, *y)
            } else {
                b.line_to(*x, *y)
            }
        }
        if let Some(path) = b.finish() {
            self.stroke(&path, width, c);
        }
    }
    fn stroke(&mut self, path: &Path, width: f32, c: Color) {
        let s = Stroke { width, line_cap: tiny_skia::LineCap::Round, line_join: tiny_skia::LineJoin::Round, ..Default::default() };
        self.px.stroke_path(path, &self.paint(c), &s, self.at(), None);
    }
    /// A picture `w` wide with its middle at x, y.
    pub fn picture(&mut self, pic: &Pixmap, x: f32, y: f32, w: f32, opacity: f32) {
        let k = w * self.scale / pic.width() as f32;
        let h = pic.height() as f32 * k;
        let t = Transform::from_row(k, 0.0, 0.0, k, x * self.scale - w * self.scale / 2.0, y * self.scale - h / 2.0);
        let p = PixmapPaint { opacity: opacity * self.alpha, blend_mode: tiny_skia::BlendMode::Screen, quality: FilterQuality::Bilinear };
        self.px.draw_pixmap(0, 0, pic.as_ref(), &p, t, None);
    }

    pub fn width(&self, face: Face, size: f32, spacing: f32, s: &str) -> f32 {
        s.chars().map(|c| self.fonts.of(face, c).metrics(c, size * self.scale).advance_width / self.scale + spacing).sum()
    }
    /// One line of text, `y` being its baseline. Returns where it ends.
    pub fn text(&mut self, face: Face, size: f32, spacing: f32, x: f32, y: f32, c: Color, s: &str) -> f32 {
        let big = size * self.scale;
        let mut pen = x * self.scale;
        let base = (y * self.scale).round();
        let (w, h) = (self.px.width() as i32, self.px.height() as i32);
        let (cr, cg, cb, ca) = (c.red() * 255.0, c.green() * 255.0, c.blue() * 255.0, c.alpha() * self.alpha);
        let mut last = None;
        for ch in s.chars() {
            let font = self.fonts.of(face, ch);
            if let Some(k) = last.and_then(|l| font.horizontal_kern(l, ch, big)) {
                pen += k;
            }
            last = Some(ch);
            let (m, cover) = font.rasterize(ch, big);
            let (left, top) = (pen.round() as i32 + m.xmin, base as i32 - m.ymin - m.height as i32);
            let data = self.px.data_mut();
            for (i, a) in cover.iter().enumerate() {
                let (px, py) = (left + (i % m.width) as i32, top + (i / m.width) as i32);
                if *a == 0 || px < 0 || py < 0 || px >= w || py >= h {
                    continue;
                }
                let a = (*a as f32 / 255.0).powf(0.85) * ca;
                let at = ((py * w + px) * 4) as usize;
                for (k, v) in [cr, cg, cb].into_iter().enumerate() {
                    data[at + k] = (data[at + k] as f32 * (1.0 - a) + v * a).round() as u8;
                }
            }
            pen += m.advance_width + spacing * self.scale;
        }
        pen / self.scale
    }
    /// Text broken into lines of at most `wide`; returns the baseline after the last one.
    #[allow(clippy::too_many_arguments)]
    pub fn block(&mut self, face: Face, size: f32, x: f32, y: f32, wide: f32, line: f32, c: Color, s: &str) -> f32 {
        let mut y = y;
        let mut now = String::new();
        for word in s.split(' ') {
            let next = if now.is_empty() { word.to_string() } else { format!("{now} {word}") };
            if !now.is_empty() && self.width(face, size, 0.0, &next) > wide {
                self.text(face, size, 0.0, x, y, c, &now);
                y += line;
                now = word.to_string();
            } else {
                now = next;
            }
        }
        self.text(face, size, 0.0, x, y, c, &now);
        y + line
    }
    /// Cut in the middle ("C:\Users\…\Hexcore") to fit.
    pub fn short(&self, face: Face, size: f32, wide: f32, s: &str) -> String {
        if self.width(face, size, 0.0, s) <= wide {
            return s.to_string();
        }
        let chars: Vec<char> = s.chars().collect();
        for cut in 1..chars.len() {
            let keep = chars.len() - cut;
            let head = keep * 2 / 5;
            let out: String = chars[..head].iter().chain(['…'].iter()).chain(chars[chars.len() - (keep - head)..].iter()).collect();
            if self.width(face, size, 0.0, &out) <= wide {
                return out;
            }
        }
        "…".into()
    }
}
