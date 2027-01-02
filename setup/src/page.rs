//! The window's pages: what is on them, where, and how they move.
use crate::draw::{mix, rgb, Canvas, Face, Fonts};
use crate::steps::{self, Stage};
use crate::words;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tiny_skia::{Color, FilterQuality, Pixmap, PixmapPaint, Transform};

pub const W: f32 = 760.0;
pub const H: f32 = 440.0;
/// The right side, where the words are.
const X: f32 = 360.0;
const WIDE: f32 = 352.0;
/// The emblem's core in the picture.
const CORE: (f32, f32) = (170.0, 212.0);

const TITLE: u32 = 0xf0e6d2;
const TEXT: u32 = 0xa09b8c;
const FAINT: u32 = 0x7f7b70;
const GOLD: u32 = 0xc8aa6e;
const DIM: u32 = 0x785a28;

#[derive(Clone, Copy, PartialEq)]
pub enum Page {
    Start,
    Working,
    Done,
    Failed,
    AskRemove,
    Removed,
    Kept,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Hit {
    Min,
    Close,
    Pick,
    Inside,
    Desktop,
    Data,
    Main,
    Second,
}
const ALL: [Hit; 8] = [Hit::Min, Hit::Close, Hit::Pick, Hit::Inside, Hit::Desktop, Hit::Data, Hit::Main, Hit::Second];

pub struct App {
    fonts: Fonts,
    glow: Pixmap,
    art: Pixmap,
    /// The picture at the window's own size, and what is shown.
    back: Pixmap,
    pub shown: Pixmap,
    pub scale: f32,
    pub page: Page,
    /// The page before, still fading out.
    before: Page,
    turned: Instant,
    born: Instant,
    last: Instant,
    pub stage: steps::Shared,
    removing: bool,
    pub updating: bool,
    /// The farewell version removes itself, no question here: whether what the player saved goes too.
    pub farewell: Option<bool>,
    pub old: Option<String>,
    pub dir: PathBuf,
    pub inside: bool,
    pub desktop: bool,
    pub data: bool,
    attached: Option<bool>,
    pub hover: Option<Hit>,
    pub down: Option<Hit>,
    pub focus: Option<Hit>,
    /// How lit each control is, 0 to 1, easing to its state.
    lit: [f32; 8],
    ticked: [f32; 3],
    pub bar: f32,
    work_since: Instant,
    /// Windows is set to show no animations.
    still: bool,
}

/// Where a control stands on a page.
fn area(page: Page, h: Hit) -> (f32, f32, f32, f32) {
    match h {
        Hit::Min => (W - 84.0, 10.0, 32.0, 28.0),
        Hit::Close => (W - 46.0, 10.0, 32.0, 28.0),
        Hit::Pick => (X + WIDE - 82.0, 199.0, 82.0, 34.0),
        Hit::Inside => (X, 252.0, WIDE, 22.0),
        Hit::Desktop => (X, 338.0, WIDE, 22.0),
        Hit::Data => (X, 214.0, WIDE, 22.0),
        Hit::Main if page == Page::Start => (X, 376.0, WIDE, 42.0),
        Hit::Main => (X, 362.0, 190.0, 42.0),
        Hit::Second => (X + 202.0, 362.0, 150.0, 42.0),
    }
}

impl App {
    pub fn new(fonts: Fonts, dir: PathBuf, removing: bool, updating: bool, farewell: Option<bool>, still: bool) -> Self {
        let png = |b: &[u8]| Pixmap::decode_png(b).expect("picture");
        let page = if removing { Page::AskRemove } else { Page::Start };
        let now = Instant::now();
        Self {
            fonts,
            glow: png(include_bytes!("../art/glow.png")),
            art: png(include_bytes!("../art/back.png")),
            back: Pixmap::new(1, 1).unwrap(),
            shown: Pixmap::new(1, 1).unwrap(),
            scale: 1.0,
            page,
            before: page,
            turned: now,
            born: now,
            last: now,
            stage: Arc::new(Mutex::new(Stage::Copying)),
            removing,
            updating,
            farewell,
            old: steps::installed_version(&dir),
            dir,
            inside: true,
            desktop: true,
            data: farewell == Some(true),
            attached: None,
            hover: None,
            down: None,
            focus: None,
            lit: [0.0; 8],
            ticked: [1.0, 1.0, (farewell == Some(true)) as u8 as f32],
            bar: 0.0,
            work_since: now,
            still,
        }
    }

    pub fn go(&mut self, page: Page) {
        if self.page != page {
            self.before = self.page;
            self.page = page;
            self.turned = Instant::now();
            self.focus = None;
            self.hover = None;
        }
    }

    pub fn hits(&self) -> &'static [Hit] {
        match self.page {
            Page::Start => &[Hit::Pick, Hit::Inside, Hit::Desktop, Hit::Main],
            Page::Working => &[],
            Page::AskRemove => &[Hit::Data, Hit::Main, Hit::Second],
            Page::Done | Page::Failed | Page::Kept => &[Hit::Main, Hit::Second],
            Page::Removed => &[Hit::Main],
        }
    }

    pub fn hit(&self, x: f32, y: f32) -> Option<Hit> {
        let frame: &[Hit] = if self.page == Page::Working { &[Hit::Min] } else { &[Hit::Min, Hit::Close] };
        frame.iter().chain(self.hits()).copied().find(|h| {
            let (l, t, w, b) = area(self.page, *h);
            x >= l && x < l + w && y >= t && y < t + b
        })
    }

    pub fn fit(&mut self, scale: f32) {
        self.scale = scale;
        let (w, h) = ((W * scale).round() as u32, (H * scale).round() as u32);
        let mut back = Pixmap::new(w, h).unwrap();
        let (kx, ky) = (w as f32 / self.art.width() as f32, h as f32 / self.art.height() as f32);
        let p = PixmapPaint { quality: FilterQuality::Bilinear, ..Default::default() };
        back.draw_pixmap(0, 0, self.art.as_ref(), &p, Transform::from_scale(kx, ky), None);
        self.shown = back.clone();
        self.back = back;
    }

    /// Takes in what the work has come to and moves what is easing. False when nothing moves.
    pub fn tick(&mut self) -> bool {
        let dt = self.last.elapsed().as_secs_f32().min(0.1);
        self.last = Instant::now();
        let ease = if self.still { 1.0 } else { 1.0 - (-dt * 14.0).exp() };
        // The core breathes for as long as the window is open.
        let mut moving = !self.still;
        let mut to = |v: &mut f32, goal: f32| {
            if (*v - goal).abs() > 0.004 {
                *v += (goal - *v) * ease;
                moving = true;
            } else {
                *v = goal;
            }
        };
        for (i, h) in ALL.iter().enumerate() {
            let on = self.hover == Some(*h) || self.focus == Some(*h);
            to(&mut self.lit[i], on as u8 as f32);
        }
        for (i, on) in [self.inside, self.desktop, self.data].into_iter().enumerate() {
            to(&mut self.ticked[i], on as u8 as f32);
        }
        if self.page == Page::Working {
            moving = true;
            self.follow(dt);
        }
        moving || self.turned.elapsed().as_millis() < 400
    }

    fn follow(&mut self, dt: f32) {
        let stage = *self.stage.lock().unwrap();
        // NSIS doesn't say how far it is, so the bar slows down towards the step's end.
        let t = self.work_since.elapsed().as_secs_f32();
        let goal = match stage {
            Stage::Copying | Stage::Removing => 0.86 * (1.0 - (-t / 2.2).exp()),
            Stage::WebView => 0.8 * (1.0 - (-t / 22.0).exp()),
            Stage::Attaching => 0.93,
            _ => 1.0,
        };
        if goal > self.bar {
            self.bar += (goal - self.bar) * if self.still { 1.0 } else { 1.0 - (-dt * 7.0).exp() };
        }
        // What failed is told at once, what went well when the bar is full.
        match stage {
            Stage::Failed => self.go(Page::Failed),
            Stage::Kept => self.go(Page::Kept),
            Stage::Installed { attached } if self.bar > 0.995 && !self.updating => {
                self.attached = attached;
                self.go(Page::Done);
            }
            Stage::Removed if self.bar > 0.995 => self.go(Page::Removed),
            _ => {}
        }
    }

    pub fn work(&mut self) {
        let shared = self.stage.clone();
        *shared.lock().unwrap() = if self.removing { Stage::Removing } else { Stage::Copying };
        self.bar = 0.0;
        self.work_since = Instant::now();
        self.go(Page::Working);
        let (dir, data, last) = (self.dir.clone(), self.data, self.farewell.is_some());
        if self.farewell.is_some() && self.before == Page::AskRemove {
            self.before = Page::Working;
        }
        if self.removing {
            std::thread::spawn(move || steps::remove(dir, data, last, shared));
        } else if self.updating {
            self.before = Page::Working;
            std::thread::spawn(move || steps::update(crate::update_args(), shared));
        } else {
            let wanted = steps::Wanted { dir, inside: self.inside, desktop: self.desktop };
            std::thread::spawn(move || steps::install(wanted, shared));
        }
    }

    pub fn draw(&mut self) {
        let mut px = std::mem::replace(&mut self.shown, Pixmap::new(1, 1).unwrap());
        px.data_mut().copy_from_slice(self.back.data());
        let mut c = Canvas { px: &mut px, fonts: &self.fonts, scale: self.scale, alpha: 1.0 };
        let breath = if self.still { 0.5 } else { 0.5 + 0.5 * (self.born.elapsed().as_secs_f32() * 1.9).sin() };
        let busy = if self.page == Page::Working { 0.2 } else { 0.0 };
        c.picture(&self.glow, CORE.0, CORE.1, 104.0 + 16.0 * breath + busy * 60.0, 0.25 + 0.4 * breath + busy);
        // The client's thin gold frame.
        c.frame(0.0, 0.0, W, H, rgb(0x463714));
        c.text(Face::Title, 11.0, 0.9, 18.0, 27.0, rgb(0x7b776b), words::window());
        let ink = |l: f32| mix(rgb(TEXT), rgb(TITLE), l);
        c.lines(&[(W - 73.0, 25.0), (W - 63.0, 25.0)], 1.4, ink(self.lit[0]));
        let shut = if self.page == Page::Working { rgb(0x3c3c41) } else { ink(self.lit[1]) };
        c.lines(&[(W - 35.0, 19.0), (W - 25.0, 29.0)], 1.4, shut);
        c.lines(&[(W - 25.0, 19.0), (W - 35.0, 29.0)], 1.4, shut);

        let t = if self.still { 1.0 } else { (self.turned.elapsed().as_secs_f32() / 0.32).min(1.0) };
        if self.before == self.page {
            c.alpha = t;
            self.page_on(&mut c, self.page);
        } else if t < 0.5 {
            c.alpha = 1.0 - t * 2.0;
            self.page_on(&mut c, self.before);
        } else {
            c.alpha = t * 2.0 - 1.0;
            self.page_on(&mut c, self.page);
        }
        self.shown = px;
    }

    fn lit(&self, page: Page, h: Hit) -> f32 {
        if page == self.page {
            self.lit[ALL.iter().position(|a| *a == h).unwrap()]
        } else {
            0.0
        }
    }

    fn head(&self, c: &mut Canvas, y: f32, title: &str) {
        c.text(Face::Title, 22.0, 0.0, X - 1.0, y, rgb(TITLE), title);
        c.shade(X, y + 14.0, WIDE, 1.0, rgb(DIM), clear(DIM), true);
    }

    fn button(&self, c: &mut Canvas, page: Page, h: Hit, label: &str) {
        let (x, y, w, b) = area(page, h);
        let lit = self.lit(page, h);
        let two = |a: u32, z: u32| mix(rgb(a), rgb(z), lit);
        let (top, end, line, ink) = if h == Hit::Main {
            (two(0x17333a, 0x23525a), two(0x10232c, 0x173740), two(0x0a96aa, 0x5fe0ee), two(0xcdfafa, 0xffffff))
        } else {
            (two(0x15232a, 0x1b2c34), two(0x15232a, 0x1b2c34), two(0x3d4b50, DIM), two(0xa1afb4, TITLE))
        };
        let pressed = self.down == Some(h) && self.hover == Some(h) && page == self.page;
        c.shade(x, y, w, b, if pressed { rgb(0x0c1c24) } else { top }, end, false);
        c.frame(x, y, w, b, line);
        let tw = c.width(Face::Title, 13.0, 0.9, label) - 0.9;
        c.text(Face::Title, 13.0, 0.9, x + (w - tw) / 2.0, y + b / 2.0 + 4.7, ink, label);
    }

    fn check(&self, c: &mut Canvas, page: Page, h: Hit, on: f32, label: &str) {
        let (x, y, ..) = area(page, h);
        let lit = self.lit(page, h);
        c.fill(x, y + 2.0, 17.0, 17.0, rgb(0x010a13));
        c.frame(x, y + 2.0, 17.0, 17.0, mix(mix(rgb(0x5b5a56), rgb(GOLD), on), rgb(TITLE), lit * 0.6));
        if on > 0.02 {
            c.lines(&[(x + 4.0, y + 10.8), (x + 7.2, y + 14.0), (x + 13.2, y + 7.2)], 1.9, mix(clear(GOLD), rgb(GOLD), on));
        }
        c.text(Face::Bold, 14.0, 0.0, x + 27.0, y + 15.3, mix(rgb(0xcdbe91), rgb(TITLE), lit.max(on * 0.6)), label);
    }

    fn page_on(&self, c: &mut Canvas, page: Page) {
        match page {
            Page::Start => self.start(c),
            Page::Working => self.working(c),
            Page::AskRemove => {
                self.head(c, 122.0, words::remove_title());
                c.block(Face::Text, 15.0, X, 164.0, WIDE, 21.0, rgb(TEXT), words::remove_text());
                self.check(c, page, Hit::Data, self.ticked[2], words::remove_data());
                c.block(Face::Text, 12.5, X + 27.0, 250.0, WIDE - 27.0, 16.0, rgb(FAINT), words::remove_note());
                self.button(c, page, Hit::Main, words::remove());
                self.button(c, page, Hit::Second, words::cancel());
            }
            Page::Done => {
                let say = match self.attached {
                    Some(true) => words::ready_text(),
                    Some(false) => words::not_attached(),
                    None => words::ready_own(),
                };
                self.end(c, page, words::ready(), say, words::open(), true);
            }
            Page::Failed => {
                let say = if self.removing { words::remove_failed() } else { words::failed_text() };
                self.end(c, page, words::failed(), say, words::retry(), true);
            }
            Page::Kept => self.end(c, page, words::kept(), words::kept_text(), words::retry(), true),
            Page::Removed => self.end(c, page, words::removed(), words::removed_text(), words::close(), false),
        }
    }

    fn end(&self, c: &mut Canvas, page: Page, title: &str, say: &str, main: &str, second: bool) {
        self.head(c, 170.0, title);
        c.block(Face::Text, 15.0, X, 212.0, WIDE, 21.0, rgb(TEXT), say);
        self.button(c, page, Hit::Main, main);
        if second {
            self.button(c, page, Hit::Second, words::close());
        }
    }

    fn start(&self, c: &mut Canvas) {
        let page = Page::Start;
        let end = c.text(Face::Title, 34.0, 1.5, X - 2.0, 98.0, rgb(TITLE), "HEXCORE");
        c.text(Face::Title, 11.0, 0.8, end + 10.0, 98.0, rgb(GOLD), &format!("{} {}", steps::VERSION, words::beta()));
        let lead = match &self.old {
            Some(v) => words::lead_over().replace('?', v),
            None => words::lead().to_string(),
        };
        c.block(Face::Text, 15.0, X, 126.0, WIDE, 20.0, rgb(TEXT), &lead);
        c.text(Face::Title, 10.5, 1.0, X, 190.0, rgb(0x7b776b), words::folder());
        let (px, py, pw, ph) = area(page, Hit::Pick);
        c.fill(X, py, WIDE, ph, rgb(0x020c16));
        c.frame(X, py, WIDE, ph, rgb(0x3c3c41));
        let path = c.short(Face::Text, 14.0, WIDE - pw - 24.0, &self.dir.display().to_string());
        c.text(Face::Text, 14.0, 0.0, X + 12.0, py + 22.0, rgb(0xcdbe91), &path);
        c.fill(px, py + 8.0, 1.0, ph - 16.0, rgb(0x3c3c41));
        let tw = c.width(Face::Bold, 13.0, 0.0, words::change());
        c.text(Face::Bold, 13.0, 0.0, px + (pw - tw) / 2.0, py + 21.5, mix(rgb(GOLD), rgb(TITLE), self.lit(page, Hit::Pick)), words::change());
        self.check(c, page, Hit::Inside, self.ticked[0], words::inside());
        c.block(Face::Text, 12.5, X + 27.0, 288.0, WIDE - 27.0, 16.0, rgb(FAINT), words::inside_note());
        self.check(c, page, Hit::Desktop, self.ticked[1], words::desktop());
        self.button(c, page, Hit::Main, if self.old.is_some() { words::update() } else { words::install() });
    }

    fn working(&self, c: &mut Canvas) {
        let title = match (self.removing, self.updating) {
            (true, _) => words::removing(),
            (_, true) => words::updating(),
            _ => words::installing(),
        };
        self.head(c, 200.0, title);
        let y = 246.0;
        c.fill(X, y, WIDE, 4.0, rgb(0x0a1c28));
        let done = (WIDE * self.bar).max(2.0);
        c.shade(X, y, done, 4.0, rgb(DIM), rgb(0xf0d9a0), true);
        if !self.still {
            // A light running along the bar.
            let from = X + (self.born.elapsed().as_secs_f32() * 0.55).fract() * done;
            let glint = mix(clear(0xffffff), rgb(0xffffff), 0.6);
            c.shade(from, y, 70.0f32.min(X + done - from), 4.0, clear(0xffffff), glint, true);
        }
        let say = match *self.stage.lock().unwrap() {
            Stage::Copying => words::copying(),
            Stage::WebView => words::webview(),
            Stage::Attaching => words::attaching(),
            Stage::Removing => words::removing_text(),
            _ => words::almost(),
        };
        c.block(Face::Text, 14.5, X, 278.0, WIDE, 20.0, rgb(TEXT), say);
    }
}

/// A colour with nothing of it showing.
fn clear(hex: u32) -> Color {
    let mut c = rgb(hex);
    c.set_alpha(0.0);
    c
}
