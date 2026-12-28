use super::*;
use crate::providers::icalendar::CalendarResource;

fn event(lines: &str) -> String {
    format!("BEGIN:VEVENT\n{lines}\nEND:VEVENT\n")
}

fn calendar(body: &str) -> String {
    format!("BEGIN:VCALENDAR\nVERSION:2.0\n{body}END:VCALENDAR\n")
}

#[test]
fn a_feed_becomes_one_resource_for_each_event_with_its_own_zone() {
    let zone = |name: &str| {
        format!(
            "BEGIN:VTIMEZONE\nTZID:{name}\nBEGIN:STANDARD\nDTSTART:19700101T000000\n\
                 TZOFFSETFROM:+0300\nTZOFFSETTO:+0300\nEND:STANDARD\nEND:VTIMEZONE\n"
        )
    };
    let raw = calendar(&format!(
        "X-WR-CALNAME:Team\\, Prague\nREFRESH-INTERVAL;VALUE=DURATION:PT12H\n{}{}{}{}{}",
        zone("Office"),
        zone("Unused"),
        event("UID:a\nDTSTART;TZID=\"Office\":20261220T090000\nRRULE:FREQ=DAILY;COUNT=3"),
        event("UID:a\nRECURRENCE-ID;TZID=Office:20261221T090000\nDTSTART:20261221T100000Z"),
        event("UID:b\nDTSTART:20261220T090000Z\nSUMMARY:Long\n er"),
    ));
    let feed = Feed::parse(raw.as_bytes()).unwrap();
    assert_eq!(feed.name.as_deref(), Some("Team, Prague"));
    assert_eq!(feed.refresh_seconds, Some(43_200));
    let [a, b] = feed.resources.as_slice() else {
        panic!("expected two resources");
    };
    assert_eq!((a.uid.as_str(), b.uid.as_str()), ("a", "b"));
    assert!(a.ical.contains("TZID:Office") && !a.ical.contains("Unused"));
    assert!(b.ical.contains("SUMMARY:Longer\r\n") && !b.ical.contains("VTIMEZONE"));
    for resource in &feed.resources {
        CalendarResource::parse(&resource.ical).unwrap();
    }
}

#[test]
fn incomplete_or_foreign_content_is_refused() {
    for raw in [
        "",
        "<html>Sign in</html>",
        "BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:a\n",
        "BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:a\nEND:VCALENDAR\n",
        "BEGIN:VCALENDAR\nVERSION:1.0\nEND:VCALENDAR\n",
        "BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR\ntrailing\n",
    ] {
        assert!(Feed::parse(raw.as_bytes()).is_err(), "{raw}");
    }
    assert!(Feed::parse(b"BEGIN:VCALENDAR\nX:\xff\nEND:VCALENDAR\n").is_err());
    assert!(Feed::parse(calendar("").as_bytes()).is_ok());
}

#[test]
fn repeated_identifiers_never_hide_a_different_event() {
    let raw = calendar(&format!(
        "{}{}{}{}{}",
        event("UID:a\nSEQUENCE:1\nDTSTART:20261220T090000Z\nSUMMARY:old"),
        event("UID:a\nSEQUENCE:2\nDTSTART:20261220T100000Z\nSUMMARY:new"),
        event("UID:b\nDTSTART:20261220T090000Z"),
        event("UID:b\nDTSTART:20261221T090000Z"),
        event("DTSTART:20261222T090000Z"),
    ));
    let feed = Feed::parse(raw.as_bytes()).unwrap();
    assert_eq!(feed.resources.len(), 4);
    assert!(
        feed.resources
            .iter()
            .any(|item| item.ical.contains("SUMMARY:new"))
    );
    assert!(
        !feed
            .resources
            .iter()
            .any(|item| item.ical.contains("SUMMARY:old"))
    );
    let again = Feed::parse(raw.as_bytes()).unwrap();
    assert!(
        feed.resources
            .iter()
            .zip(&again.resources)
            .all(|(first, second)| first.uid == second.uid && first.ical == second.ical)
    );
}
