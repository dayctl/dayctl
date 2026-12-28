use crate::providers::caldav::test_server::Reply;

pub(super) fn multistatus(body: &str) -> Reply {
    let body = format!(
        r#"<?xml version="1.0"?><multistatus xmlns="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">{body}</multistatus>"#
    );
    Reply::new(
        "207 Multi-Status",
        "Content-Type: application/xml\r\n",
        body.as_bytes(),
    )
}

pub(super) fn response(href: &str, props: &str) -> String {
    format!(
        "<response><href>{href}</href><propstat><prop>{props}</prop>\
         <status>HTTP/1.1 200 OK</status></propstat></response>"
    )
}

pub(super) fn token(value: &str) -> Reply {
    multistatus(&response(
        "/dav/cal/",
        &format!("<sync-token>{value}</sync-token>"),
    ))
}

pub(super) fn ics(uid: &str, title: &str, extra: &str) -> String {
    format!(
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:{uid}\r\n\
         DTSTART:20261217T090000Z\r\nDTEND:20261217T100000Z\r\nSUMMARY:{title}\r\n\
         X-KEEP:yes\r\n{extra}END:VEVENT\r\nEND:VCALENDAR\r\n"
    )
}

pub(super) fn inventory(resources: &[(&str, &str, &str)]) -> [Reply; 2] {
    let listed: String = resources
        .iter()
        .map(|(name, etag, _)| {
            response(
                &format!("/dav/cal/{name}"),
                &format!("<getetag>{etag}</getetag>"),
            )
        })
        .collect();
    let loaded: String = resources
        .iter()
        .map(|(name, etag, body)| {
            response(
                &format!("/dav/cal/{name}"),
                &format!("<getetag>{etag}</getetag><c:calendar-data>{body}</c:calendar-data>"),
            )
        })
        .collect();

    [multistatus(&listed), multistatus(&loaded)]
}

pub(super) fn full(version: &str, resources: &[(&str, &str, &str)]) -> Vec<Reply> {
    let [listed, loaded] = inventory(resources);

    vec![token(version), listed, loaded]
}

pub(super) fn resource(etag: &str, body: &str) -> Reply {
    Reply::new(
        "200 OK",
        &format!("Content-Type: text/calendar\r\nETag: {etag}\r\n"),
        body.as_bytes(),
    )
}

pub(super) fn delta(version: &str, body: &str) -> Reply {
    multistatus(&format!("{body}<sync-token>{version}</sync-token>"))
}

pub(super) fn gone(name: &str) -> String {
    format!(
        "<response><href>/dav/cal/{name}</href><status>HTTP/1.1 404 Not Found</status></response>"
    )
}
