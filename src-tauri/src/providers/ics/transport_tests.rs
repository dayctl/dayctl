use super::*;
use crate::providers::caldav::test_server::{Reply, Server};

fn guarded(addresses: fn(&str) -> Vec<IpAddr>) -> Transport {
    Transport {
        addresses: Some(addresses),
        loopback: false,
    }
}

fn refusal(transport: &Transport, url: &str, approved: Option<&str>) -> SyncReason {
    let url = Url::parse(url).unwrap();
    match transport.fetch(&url, approved, None, None) {
        Err(error) => error.reason,
        Ok(_) => panic!("the request was sent"),
    }
}

#[test]
fn addresses_are_normalized_without_losing_their_query() {
    for (value, expected) in [
        ("webcal://example.test/a.ics", "https://example.test/a.ics"),
        ("WEBCALS://example.test/a", "https://example.test/a"),
        (
            " https://example.test:8443/a?token=1#part ",
            "https://example.test:8443/a?token=1",
        ),
    ] {
        assert_eq!(normalize(value).unwrap().as_str(), expected);
    }
    for value in [
        "",
        "example.test/a.ics",
        "http://example.test/a.ics",
        "file:///etc/passwd",
        "https://",
        "https://example.test\\@other.test/",
    ] {
        assert!(normalize(value).is_err(), "{value}");
    }
}

#[test]
fn private_and_local_destinations_are_refused_before_connecting() {
    let private = guarded(|_| vec!["192.168.1.20".parse().unwrap()]);
    let local = guarded(|_| vec!["127.0.0.1".parse().unwrap()]);
    let rebound = guarded(|_| {
        vec![
            "93.184.216.34".parse().unwrap(),
            "10.0.0.1".parse().unwrap(),
        ]
    });
    let url = "https://feed.test/a.ics";
    assert_eq!(refusal(&private, url, None), SyncReason::PrivateAddress);
    assert_eq!(refusal(&rebound, url, None), SyncReason::PrivateAddress);
    for approved in ["other.test:443", "feed.test:8443"] {
        assert_eq!(
            refusal(&private, url, Some(approved)),
            SyncReason::PrivateAddress
        );
    }
    assert_eq!(
        refusal(&local, url, Some("feed.test:443")),
        SyncReason::ForbiddenAddress
    );
    for literal in [
        "https://127.0.0.1/",
        "https://[::1]/",
        "https://169.254.169.254/latest",
        "https://2130706433/",
    ] {
        assert_eq!(
            refusal(&private, literal, None),
            SyncReason::ForbiddenAddress,
            "{literal}"
        );
    }
    assert!(
        private
            .resolve(&Url::parse(url).unwrap(), Some("feed.test:443"))
            .is_ok()
    );
}

#[test]
fn every_redirect_is_checked_again() {
    let transport = Transport {
        addresses: None,
        loopback: true,
    };
    let redirect = |target: &str| Reply::new("302 Found", &format!("Location: {target}\r\n"), b"");
    for (target, expected) in [
        ("http://10.0.0.1/a.ics", SyncReason::PrivateAddress),
        ("http://169.254.169.254/", SyncReason::ForbiddenAddress),
        ("mailto:a@example.test", SyncReason::InvalidHttpRequest),
    ] {
        let server = Server::start(vec![redirect(target)]);
        let url = format!("http://127.0.0.1:{}/start", server.port);
        assert_eq!(refusal(&transport, &url, None), expected, "{target}");
        assert_eq!(server.finish().len(), 1);
    }

    let server = Server::start((0..10).map(|_| redirect("/again")).collect());
    let url = format!("http://127.0.0.1:{}/start", server.port);
    assert_eq!(
        refusal(&transport, &url, None),
        SyncReason::InvalidHttpRequest
    );
    assert_eq!(server.finish().len(), MAX_REDIRECTS + 1);

    let server = Server::start(vec![
        redirect("/moved.ics"),
        Reply::new("200 OK", "", b"ok"),
    ]);
    let url = Url::parse(&format!("http://127.0.0.1:{}/start?token=1", server.port)).unwrap();
    let download = transport.fetch(&url, None, None, None).unwrap().unwrap();
    assert_eq!(download.body, b"ok");
    let requests = server.finish();
    assert!(requests[1].line.starts_with("GET /moved.ics "));
    assert_eq!(requests[1].header("Referer"), None);
}

#[test]
fn an_unencrypted_redirect_is_refused() {
    let secure = guarded(|_| vec!["93.184.216.34".parse().unwrap()]);
    assert_eq!(
        refusal(&secure, "http://feed.test/a.ics", None),
        SyncReason::InvalidHttpRequest
    );
}
