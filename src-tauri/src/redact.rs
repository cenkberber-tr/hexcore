//! Takes personal data out of log lines before they go into a problem report (report.rs). The
//! report ends up on a public page, so what might be personal goes: better a line that says too
//! little. The player still sees the whole text before anything leaves the computer.
use std::net::Ipv4Addr;
use std::sync::OnceLock;

use regex::{Captures, Regex, RegexBuilder};

struct Rules {
    path: Regex,
    share: Regex,
    login: Regex,
    outside: Regex,
    query: Regex,
    encoded: Regex,
    email: Regex,
    riot_id: Regex,
    uuid: Regex,
    named_id: Regex,
    token: Regex,
    number: Regex,
    ipv6: Regex,
    ipv4: Regex,
    private: Regex,
}

fn rules() -> &'static Rules {
    static RULES: OnceLock<Rules> = OnceLock::new();
    RULES.get_or_init(|| {
        let r = |s: &str| Regex::new(s).expect("a fixed pattern");
        Rules {
            // To the end of what can be a path: names in it may hold spaces.
            path: r(r#"(?i)\b[a-z]:[\\/][^:*?"<>|;\r\n]*"#),
            share: r(r#"\\\\[^\s\\][^:*?"<>|;\r\n]*"#),
            login: r(r"://[^/\s@]+@"),
            outside: r(r#"(?i)\b(https?|wss?)://([^/\s?#"')]+)[/?#][^\s"')]*"#),
            query: r(r#"(/[^\s?"')]*)\?[^\s"')]+"#),
            encoded: r(r#"/[^/\s?"')]*%[0-9A-Fa-f]{2}[^/\s?"')]*"#),
            email: r(r"[\w.+-]+@[\w-]+(\.[\w-]+)+"),
            // Up to 16 letters before the #; words in front of a name may go with it.
            riot_id: r(r"[\p{L}\p{N}_.'-][\p{L}\p{N}_.' -]{0,14}[\p{L}\p{N}_.'-]#[\p{L}\p{N}]{2,5}\b"),
            uuid: r(r"(?i)\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b"),
            named_id: r(r#"(?i)\b((?:summoner|account|player)[ _-]?(?:id)?["' :=/]{1,4})\d+"#),
            token: r(r"[A-Za-z0-9_+/=-]{32,}"),
            number: r(r"\b\d{7,}\b"),
            ipv6: r(r"(?i)\b[0-9a-f]{1,4}(:[0-9a-f]{0,4}){3,7}"),
            ipv4: r(r"\b\d{1,3}(\.\d{1,3}){3}\b"),
            // Rose, automation and trolls: what a player may not want beside their GitHub name.
            private: r(r"(?i)\brose\b|\brose-|\btrolls?\b|\bautomation\b|\bauto-|\brunes:|\bbench\b|\bskins?\b|\bmods?\b"),
        }
    })
}

/// About Rose, automation or trolls: left out unless the player asks for it.
pub fn is_private(line: &str) -> bool {
    rules().private.is_match(line)
}

/// Words known to be personal: the Windows user, the player's own names, saved accounts.
pub struct Known {
    user: Option<Regex>,
    player: Option<Regex>,
}

fn any_of<'a>(words: impl IntoIterator<Item = &'a str>) -> Option<Regex> {
    let mut words: Vec<&str> = words.into_iter().map(str::trim).filter(|w| w.chars().count() >= 2).collect();
    // The longest first, so "Name#TAG" goes whole and not only its name.
    words.sort_by_key(|w| std::cmp::Reverse(w.len()));
    if words.is_empty() {
        return None;
    }
    let list = words.iter().map(|w| regex::escape(w)).collect::<Vec<_>>().join("|");
    // Inside a longer word it isn't the name.
    RegexBuilder::new(&format!(r"(^|[^\p{{L}}\p{{N}}])(?:{list})($|[^\p{{L}}\p{{N}}])")).case_insensitive(true).build().ok()
}

fn swap(re: &Option<Regex>, text: String, with: &str) -> String {
    let Some(re) = re else { return text };
    // Twice: two names with one space between them share it.
    let put = |t: &str| re.replace_all(t, |c: &Captures| format!("{}{with}{}", &c[1], &c[2])).into_owned();
    put(&put(&text))
}

impl Known {
    pub fn new<'a>(users: impl IntoIterator<Item = &'a str>, players: impl IntoIterator<Item = &'a str>) -> Self {
        Self { user: any_of(users), player: any_of(players) }
    }

    pub fn clean(&self, line: &str) -> String {
        let r = rules();
        let s = r.path.replace_all(line, "<folder>");
        let s = r.share.replace_all(&s, "<folder>");
        let s = r.login.replace_all(&s, "://<hidden>@");
        // Hexcore's own addresses and the client's keep their path, others only the server.
        let s = r.outside.replace_all(&s, |c: &Captures| {
            let host = c[2].rsplit('@').next().and_then(|h| h.split(':').next()).unwrap_or("");
            if host == "127.0.0.1" || host == "localhost" { c[0].to_string() } else { format!("{}://{}/<hidden>", &c[1], &c[2]) }
        });
        let s = r.query.replace_all(&s, "$1?<hidden>");
        let s = r.encoded.replace_all(&s, "/<hidden>");
        let s = r.email.replace_all(&s, "<hidden>");
        let s = swap(&self.player, s.into_owned(), "<player>");
        let s = r.riot_id.replace_all(&s, "<player>");
        let s = swap(&self.user, s.into_owned(), "<user>");
        let s = r.uuid.replace_all(&s, "<id>");
        let s = r.named_id.replace_all(&s, "$1<id>");
        // A long path of plain words is no key: judged by its parts.
        let s = r.token.replace_all(&s, |c: &Captures| {
            c[0].split('/').map(|part| if part.len() >= 32 { "<hidden>" } else { part }).collect::<Vec<_>>().join("/")
        });
        let s = r.number.replace_all(&s, "<id>");
        let s = r.ipv6.replace_all(&s, "<hidden>");
        // A version such as 108.0.5359.125 is no address.
        let s = r.ipv4.replace_all(&s, |c: &Captures| match c[0].parse::<Ipv4Addr>() {
            Ok(ip) if !ip.is_loopback() && !ip.is_unspecified() => "<hidden>".to_string(),
            _ => c[0].to_string(),
        });
        s.into_owned()
    }
}

/// The report's lines, and how many were left out as private. A line without a time belongs to the
/// one before it.
pub fn log(lines: &[String], known: &Known, private: bool) -> (Vec<String>, usize) {
    let (mut kept, mut left_out, mut leaving) = (Vec::new(), 0, false);
    for line in lines {
        if is_private(line) {
            leaving = true;
        } else if line.starts_with('[') {
            leaving = false;
        }
        if leaving && !private {
            left_out += 1;
        } else {
            kept.push(known.clean(line));
        }
    }
    (kept, left_out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn known() -> Known {
        Known::new(["Mehmet Can"], ["Köşe Taşı", "Köşe Taşı#KT1", "signin_name", "Al"])
    }

    fn clean(s: &str) -> String {
        known().clean(s)
    }

    #[test]
    fn folders_and_the_windows_user() {
        assert_eq!(clean(r"pengu: hook moved to C:\Users\Mehmet Can\AppData\Local\X; plugin synced there"), "pengu: hook moved to <folder>; plugin synced there");
        assert_eq!(clean(r"stays C:\\Users\\Mehmet Can\\x: os error 5"), "stays <folder>: os error 5");
        assert_eq!(clean(r"from \\server\home\mehmet"), "from <folder>");
        assert_eq!(clean("user mehmet can failed"), "user <user> failed");
    }

    #[test]
    fn players() {
        assert_eq!(clean("köşe taşı#KT1 left"), "<player> left");
        assert_eq!(clean("(signin_name, Al)"), "(<player>, <player>)");
        assert_eq!(clean("also normal"), "also normal");
        assert!(!clean("hello Some One#EUW").contains("One"));
        assert!(!clean("Ünlü#TR1").contains("nlü"));
    }

    #[test]
    fn ids_and_keys() {
        assert_eq!(clean("puuid 3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90."), "puuid <id>.");
        assert_eq!(clean("summonerId: 48213"), "summonerId: <id>");
        assert_eq!(clean("game 1623456789"), "game <id>");
        assert_eq!(clean(&format!("key {}", "aB3_".repeat(12))), "key <hidden>");
    }

    #[test]
    fn addresses() {
        assert_eq!(clean("error for url (https://op.gg/summoners/tr/Name-TAG?x=1)"), "error for url (https://op.gg/<hidden>)");
        assert_eq!(clean("url (https://127.0.0.1:51234/lol-summoner/v1/summoners?name=Ada%20B)"), "url (https://127.0.0.1:51234/lol-summoner/v1/summoners?<hidden>)");
        assert_eq!(clean("GET /lol-x/v1/by-name/Ada%20B/all"), "GET /lol-x/v1/by-name/<hidden>/all");
        assert_eq!(clean("https://riot:secret@127.0.0.1:1/a"), "https://<hidden>@127.0.0.1:1/a");
        assert_eq!(clean("a.b+c@example.com and 85.96.1.2, 2001:db8:0:1::5"), "<hidden> and <hidden>, <hidden>");
    }

    #[test]
    fn what_a_report_needs_stays() {
        for s in [
            "[2026-12-27][08:23:55][hexcore_lib::display][INFO] Hexcore 0.3.4, WebView2 143.0.3650.96",
            "[2026-12-27][08:23:55][hexcore_lib::bridge][INFO] client bridge listening on 127.0.0.1:47310",
            "page crashed: Minified React error #418",
            "LCU GET /lol-champ-select/v1/session/my-selection/something/else -> 404 (12ms)",
            "WebView2 108.0.5359.125, League region TR -> EUW (TR1): Ok",
        ] {
            assert_eq!(clean(s), s);
        }
    }

    #[test]
    fn private_lines() {
        let lines: Vec<String> = ["[a] rose: connected on 50000", "  more of it", "[b] the page is up", "[c] trolls: 1 new", "[d] pengu: hook taken away"].map(String::from).into();
        let (kept, out) = log(&lines, &known(), false);
        assert_eq!((kept.len(), out), (2, 3));
        assert_eq!(log(&lines, &known(), true).0.len(), 5);
        assert!(is_private(r"pengu: hook moved to C:\Program Files\Rose\Pengu"));
        assert!(is_private("messages from ROSE-PartyMode") && !is_private("the close button"));
    }
}
