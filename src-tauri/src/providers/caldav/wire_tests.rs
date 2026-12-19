use std::io::ErrorKind;
use std::net::TcpListener;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer};

use super::super::{MAX_REQUEST_BYTES, TOTAL_TIMEOUT};
use super::*;
use crate::providers::{ProviderErrorKind, SyncReason};

use crate::providers::caldav::test_server::{Reply, Request, Server};

const AUTHORIZATION: &str = "Basic bWFydGluOnMzY3JldA==";
const XML: &str = "<propfind xmlns=\"DAV:\"/>";
const ICAL: &str = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n";
const LIMIT: usize = 4 * 1024 * 1024;

fn transport(port: u16, timeout: Duration) -> CalDavTransport {
    CalDavTransport::with_client(
        CalDavEndpoint::loopback(port).unwrap(),
        Client::builder().no_proxy(),
        timeout,
    )
    .unwrap()
}

fn send(
    transport: &CalDavTransport,
    href: &str,
    request: DavRequest<'_>,
) -> Result<DavResponse, ProviderError> {
    let target = transport.endpoint().resolve(href).unwrap();
    transport.execute(&target, "martin", "s3cret", request)
}

fn exchange(
    reply: Reply,
    request: DavRequest<'_>,
) -> (Result<DavResponse, ProviderError>, Vec<Request>) {
    let server = Server::start(vec![reply]);
    let result = send(
        &transport(server.port, TOTAL_TIMEOUT),
        "cal/event.ics",
        request,
    );
    (result, server.finish())
}

fn failure(result: Result<DavResponse, ProviderError>) -> ProviderError {
    result
        .and_then(DavResponse::ensure_success)
        .err()
        .expect("request unexpectedly succeeded")
}

fn mutations() -> [DavRequest<'static>; 3] {
    [
        DavRequest::Put {
            ical: ICAL,
            condition: PutCondition::Create,
        },
        DavRequest::Put {
            ical: ICAL,
            condition: PutCondition::Update("\"v1\""),
        },
        DavRequest::Delete { etag: "\"v1\"" },
    ]
}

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
fn preserves_response_metadata() {
    let reply = Reply::new(
        "200 OK",
        "ETag: \"v2\"\r\nDAV: 1, calendar-access\r\nContent-Type: text/calendar\r\n",
        ICAL.as_bytes(),
    );
    let response = exchange(reply, DavRequest::Get).0.unwrap();

    assert_eq!(response.etag(), Some("\"v2\""));
    assert_eq!(response.headers["dav"], "1, calendar-access");
    assert_eq!(response.headers["content-type"], "text/calendar");
    assert_eq!(response.body, ICAL.as_bytes());
}

#[test]
fn exposes_only_one_strong_etag() {
    for headers in [
        "",
        "ETag: W/\"v2\"\r\n",
        "ETag: v2\r\n",
        "ETag: \"v1\"\r\nETag: \"v2\"\r\n",
    ] {
        let reply = Reply::new("200 OK", headers, b"");
        let response = exchange(reply, DavRequest::Get).0.unwrap();

        assert_eq!(response.etag(), None, "{headers}");
    }
}

#[test]
fn returns_multi_status_and_error_bodies_unparsed() {
    let body = b"<multistatus><status>HTTP/1.1 200 OK</status><status>HTTP/1.1 404 Not Found</status></multistatus>";

    for status in ["207 Multi-Status", "403 Forbidden"] {
        let report = DavRequest::Report {
            depth: Depth::One,
            xml: XML,
        };
        let response = exchange(Reply::new(status, "", body), report).0.unwrap();

        assert_eq!(response.body, body);
        assert_eq!(response.is_success(), status.starts_with("207"));
    }
}

#[test]
fn classifies_failed_mutations_and_sends_them_once() {
    use ProviderErrorKind as Kind;

    for (status, kind) in [
        (401, Kind::Authentication),
        (403, Kind::Permission),
        (404, Kind::MissingResource),
        (409, Kind::Conflict),
        (410, Kind::MissingResource),
        (412, Kind::Conflict),
        (423, Kind::TemporarilyUnavailable),
        (429, Kind::RateLimited),
        (500, Kind::Network),
        (503, Kind::Network),
    ] {
        for request in mutations() {
            let (result, requests) = exchange(Reply::status(&format!("{status} Failed")), request);

            let error = failure(result);
            assert_eq!((error.kind, error.status), (kind, Some(status)));
            assert_eq!(requests.len(), 1);
        }
    }
}

#[test]
fn reads_retry_after_seconds_and_dates() {
    let soon =
        chrono::DateTime::from_timestamp(time::OffsetDateTime::now_utc().unix_timestamp() + 120, 0)
            .unwrap()
            .format("%a, %d %b %Y %H:%M:%S GMT")
            .to_string();

    for (value, range) in [
        ("7", 7..=7),
        (soon.as_str(), 60..=120),
        ("Sun, 06 Nov 1994 08:49:37 GMT", 0..=0),
        ("18446744073709551615", 86_400..=86_400),
    ] {
        let reply = Reply::new("429 Too Many", &format!("Retry-After: {value}\r\n"), b"");
        let error = failure(exchange(reply, DavRequest::Get).0);

        let seconds = error.retry_after.expect(value).as_secs();
        assert!(range.contains(&seconds), "{value}: {seconds}");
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

#[test]
fn bounds_responses_with_or_without_content_length() {
    let exact = exchange(
        Reply::new("200 OK", "", &vec![b'x'; LIMIT]),
        DavRequest::Get,
    );
    assert_eq!(exact.0.unwrap().body.len(), LIMIT);

    let oversized = vec![b'x'; LIMIT + 1];
    let mut chunked = format!(
        "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n{:x}\r\n",
        oversized.len()
    )
    .into_bytes();
    chunked.extend_from_slice(&oversized);
    chunked.extend_from_slice(b"\r\n0\r\n\r\n");
    let mut unframed = b"HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n".to_vec();
    unframed.extend_from_slice(&oversized);

    for reply in [
        Reply::new("200 OK", "", &oversized),
        Reply::raw(chunked),
        Reply::raw(unframed),
    ] {
        let error = failure(exchange(reply, DavRequest::Get).0);

        assert_eq!(error.reason, SyncReason::ResponseTooLarge);
        assert_eq!(error.status, Some(200));
    }

    let reply = Reply::new("401 Unauthorized", "", &oversized);
    let error = failure(exchange(reply, DavRequest::Get).0);
    assert_eq!(error.kind, ProviderErrorKind::Authentication);
}

#[test]
fn reports_truncated_and_interrupted_responses() {
    use ProviderErrorKind as Kind;

    for (raw, kind, status) in [
        (
            "HTTP/1.1 200 OK\r\nContent-Length: 9\r\n\r\nabc",
            Kind::Network,
            Some(200),
        ),
        (
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n",
            Kind::Network,
            Some(200),
        ),
        (
            "HTTP/1.1 401 Unauthorized\r\nContent-Length: 9\r\n\r\nabc",
            Kind::Authentication,
            Some(401),
        ),
        ("HTTP/1.1 200", Kind::Network, None),
        ("", Kind::Network, None),
    ] {
        for request in mutations() {
            let (result, requests) = exchange(Reply::raw(raw), request);

            let error = failure(result);
            assert_eq!((error.kind, error.status), (kind, status), "{raw:?}");
            assert_eq!(requests.len(), 1);
        }
    }
}

#[test]
fn times_out_without_resending_a_mutation() {
    let reply = Reply::raw("").hold(Duration::from_millis(600));
    let server = Server::start(vec![reply]);
    let [create, ..] = mutations();

    let result = send(
        &transport(server.port, Duration::from_millis(150)),
        "event.ics",
        create,
    );

    assert_eq!(failure(result).kind, ProviderErrorKind::Network);
    assert_eq!(server.finish().len(), 1);
}

#[test]
fn rejects_an_untrusted_certificate_before_sending_anything() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let port = listener.local_addr().unwrap().port();

    let server = thread::spawn(move || {
        let certificate = include_bytes!("fixtures/untrusted-cert.der").to_vec();
        let key = include_bytes!("fixtures/untrusted-key.der").to_vec();
        let config = rustls::ServerConfig::builder()
            .with_no_client_auth()
            .with_single_cert(
                vec![CertificateDer::from(certificate)],
                PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(key)),
            )
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(10);
        let mut stream = loop {
            match listener.accept() {
                Ok((stream, _)) => break stream,
                Err(error) if error.kind() == ErrorKind::WouldBlock => {
                    assert!(Instant::now() < deadline, "no connection");
                    thread::sleep(Duration::from_millis(5));
                }
                Err(error) => panic!("accept failed: {error}"),
            }
        };
        stream.set_nonblocking(false).unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(5)))
            .unwrap();
        let mut connection = rustls::ServerConnection::new(Arc::new(config)).unwrap();

        while connection.is_handshaking() {
            if let Err(error) = connection.complete_io(&mut stream) {
                return Some(error.to_string());
            }
        }
        None
    });

    let base = format!("https://127.0.0.1:{port}/dav/");
    let transport = CalDavTransport::with_client(
        CalDavEndpoint::new(&base).unwrap(),
        Client::builder().no_proxy(),
        TOTAL_TIMEOUT,
    )
    .unwrap();
    let result = send(&transport, "event.ics", DavRequest::Get);

    assert_eq!(failure(result).kind, ProviderErrorKind::Network);
    let rejection = server.join().unwrap().expect("handshake succeeded");
    assert!(rejection.contains("UnknownCA"), "{rejection}");
}

fn rename_with(reply: Reply) -> (Result<(), ProviderError>, Vec<Request>) {
    let server = Server::start(vec![reply]);
    let transport = transport(server.port, TOTAL_TIMEOUT);
    let target = transport.endpoint().resolve("cal/").unwrap();
    let result = super::super::super::xml::Login {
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
