use super::*;

#[test]
fn transmits_methods_headers_and_bodies() {
    let [create, update, delete] = mutations();
    let xml_type = Some("application/xml; charset=utf-8");
    let ical_type = Some("text/calendar; charset=utf-8");
    let cases = [
        (DavRequest::Options, "OPTIONS", None, None, None, None, ""),
        (
            DavRequest::Propfind {
                depth: Depth::Zero,
                xml: XML,
            },
            "PROPFIND",
            Some("0"),
            xml_type,
            None,
            None,
            XML,
        ),
        (
            DavRequest::Report {
                depth: Depth::One,
                xml: XML,
            },
            "REPORT",
            Some("1"),
            xml_type,
            None,
            None,
            XML,
        ),
        (DavRequest::Get, "GET", None, None, None, None, ""),
        (create, "PUT", None, ical_type, None, Some("*"), ICAL),
        (update, "PUT", None, ical_type, Some("\"v1\""), None, ICAL),
        (delete, "DELETE", None, None, Some("\"v1\""), None, ""),
    ];

    for (request, method, depth, content_type, if_match, if_none_match, body) in cases {
        let (result, requests) = exchange(Reply::status("204 No Content"), request);

        assert!(result.unwrap().is_success());
        let [sent] = requests.as_slice() else {
            panic!("expected exactly one {method} request");
        };
        assert_eq!(sent.line, format!("{method} /dav/cal/event.ics HTTP/1.1"));
        assert_eq!(sent.header("authorization"), Some(AUTHORIZATION));
        assert_eq!(sent.header("depth"), depth);
        assert_eq!(sent.header("content-type"), content_type);
        assert_eq!(sent.header("if-match"), if_match);
        assert_eq!(sent.header("if-none-match"), if_none_match);
        assert_eq!(sent.body, body.as_bytes());
    }
}

#[test]
fn never_follows_redirects() {
    for status in ["301", "302", "303", "307", "308"] {
        for same_origin in [true, false] {
            let other = Server::start(Vec::new());
            let location = if same_origin {
                "/dav/moved".to_owned()
            } else {
                format!("http://127.0.0.1:{}/dav/moved", other.port)
            };
            let [create, ..] = mutations();
            let reply = Reply::new(
                &format!("{status} Moved"),
                &format!("Location: {location}\r\n"),
                b"",
            );
            let (result, requests) = exchange(reply, create);

            let response = result.unwrap();
            assert_eq!(response.headers["location"], location.as_str());
            assert_eq!(failure(Ok(response)).kind, ProviderErrorKind::Rejected);
            assert_eq!(requests.len(), 1);
            assert!(other.finish().is_empty());
        }
    }
}

#[test]
fn rejects_cross_origin_and_unsafe_input_before_connecting() {
    let server = Server::start(Vec::new());
    let other = Server::start(Vec::new());
    let transport = transport(server.port, TOTAL_TIMEOUT);
    let own = transport.endpoint().base().clone();
    let foreign = Url::parse(&format!("http://127.0.0.1:{}/dav/", other.port)).unwrap();
    let oversized = "x".repeat(MAX_REQUEST_BYTES + 1);

    assert!(
        transport
            .execute(&foreign, "martin", "s3cret", DavRequest::Get)
            .is_err()
    );
    for (username, password) in [("a:b", "s3cret"), ("martin", "s3cret\r\nX: 1")] {
        assert!(
            transport
                .execute(&own, username, password, DavRequest::Get)
                .is_err()
        );
    }
    for request in [
        DavRequest::Delete { etag: "*" },
        DavRequest::Put {
            ical: ICAL,
            condition: PutCondition::Update("W/\"v1\""),
        },
        DavRequest::Put {
            ical: &oversized,
            condition: PutCondition::Create,
        },
        DavRequest::Report {
            depth: Depth::One,
            xml: &oversized,
        },
    ] {
        assert!(
            transport
                .execute(&own, "martin", "s3cret", request)
                .is_err()
        );
    }

    assert!(server.finish().is_empty());
    assert!(other.finish().is_empty());
}

fn rename_with(reply: Reply) -> (Result<(), ProviderError>, Vec<Request>) {
    let server = Server::start(vec![reply]);
    let transport = transport(server.port, TOTAL_TIMEOUT);
    let target = transport.endpoint().resolve("cal/").unwrap();
    let result = super::super::super::super::xml::Login {
        transport: &transport,
        username: "martin",
        password: "s3cret",
    }
    .set_displayname(&target, "Work & Home");
    (result, server.finish())
}

#[test]
fn renaming_a_collection_sends_an_escaped_displayname_proppatch() {
    let (result, requests) = rename_with(Reply::new(
        "207 Multi-Status",
        "Content-Type: application/xml\r\n",
        b"<multistatus xmlns=\"DAV:\"><response><propstat><prop><displayname/></prop><status>HTTP/1.1 200 OK</status></propstat></response></multistatus>",
    ));

    assert!(result.is_ok());
    assert!(requests[0].line.starts_with("PROPPATCH "));
    let body = String::from_utf8_lossy(&requests[0].body);
    assert!(body.contains("<d:displayname>Work &amp; Home</d:displayname>"));
}

#[test]
fn a_refused_property_update_is_not_reported_as_success() {
    let (result, _) = rename_with(Reply::new(
        "207 Multi-Status",
        "Content-Type: application/xml\r\n",
        b"<multistatus xmlns=\"DAV:\"><response><propstat><prop><displayname/></prop><status>HTTP/1.1 403 Forbidden</status></propstat></response></multistatus>",
    ));

    assert_eq!(result.unwrap_err().kind, ProviderErrorKind::Permission);
    let (result, _) = rename_with(Reply::status("403 Forbidden"));
    assert_eq!(result.unwrap_err().kind, ProviderErrorKind::Permission);
}
