use super::*;

const BASE: &str = "https://dav.example.test/dav/";

#[test]
fn resolves_relative_and_absolute_resources() {
    let endpoint = CalDavEndpoint::new(BASE).unwrap();

    for (href, expected) in [
        ("calendar/", "https://dav.example.test/dav/calendar/"),
        ("/calendar/", "https://dav.example.test/calendar/"),
        (
            "https://dav.example.test/calendar/",
            "https://dav.example.test/calendar/",
        ),
    ] {
        assert_eq!(endpoint.resolve(href).unwrap().as_str(), expected,);
    }
}

#[test]
fn normalizes_authority() {
    let endpoint = CalDavEndpoint::new("https://DAV.example.test:443/dav/").unwrap();

    assert_eq!(endpoint.authority(), "https://dav.example.test",);
}

#[test]
fn rejects_insecure_or_invalid_endpoints() {
    for value in [
        "",
        "http://dav.example.test/",
        "ftp://dav.example.test/",
        "file:///etc/passwd",
        "https://user:secret@dav.example.test/",
        "https://dav.example.test/#fragment",
        "https://dav.example.test/?token=secret",
        "https://dav.example.test/\n",
    ] {
        assert!(
            CalDavEndpoint::new(value).is_err(),
            "invalid endpoint accepted: {value}",
        );
    }
}

#[test]
fn rejects_cross_origin_resources() {
    let endpoint = CalDavEndpoint::new(BASE).unwrap();

    for href in [
        "//other.example.test/calendar/",
        "https://other.example.test/calendar/",
        "https://dav.example.test:8443/calendar/",
        "http://dav.example.test/calendar/",
        "https://dav.example.test.other.test/calendar/",
        "https://user@dav.example.test/calendar/",
        "https://dav.example.test/calendar/#fragment",
        "\\\\other.example.test\\calendar",
    ] {
        assert!(endpoint.resolve(href).is_err());
    }
}

#[test]
fn resolves_against_the_current_request() {
    let endpoint = CalDavEndpoint::new(BASE).unwrap();
    let context = endpoint.resolve("/users/martin/").unwrap();

    assert_eq!(
        endpoint
            .resolve_from(&context, "calendar/")
            .unwrap()
            .as_str(),
        "https://dav.example.test/users/martin/calendar/",
    );
}

#[test]
fn rejects_untrusted_request_context() {
    let endpoint = CalDavEndpoint::new(BASE).unwrap();
    let context = Url::parse("https://other.example.test/").unwrap();

    assert!(endpoint.resolve_from(&context, "calendar/").is_err());
}

#[test]
fn keeps_encoded_paths_on_the_same_origin() {
    let endpoint = CalDavEndpoint::new(BASE).unwrap();

    for (href, expected) in [
        ("a%2Fb%20c.ics", "/dav/a%2Fb%20c.ics"),
        (
            "%2F%2Fother.example.test/x",
            "/dav/%2F%2Fother.example.test/x",
        ),
        ("%2e%2e/x", "/x"),
        ("%0d%0a.ics", "/dav/%0d%0a.ics"),
        ("x.ics%23y", "/dav/x.ics%23y"),
    ] {
        let target = endpoint.resolve(href).unwrap();

        assert_eq!(target.host_str(), Some("dav.example.test"));
        assert_eq!(target.path(), expected);
    }
}

#[test]
fn supports_private_https_servers() {
    for value in [
        "https://calendar.local:8443/dav/",
        "https://192.168.1.10/dav/",
        "https://[::1]:8443/dav/",
    ] {
        assert!(CalDavEndpoint::new(value).is_ok());
    }
}

#[test]
fn only_apple_calendar_hosts_are_trusted_beyond_the_server_origin() {
    let apple = CalDavEndpoint::new("https://caldav.icloud.com/").unwrap();
    assert!(
        apple
            .resolve("https://p42-caldav.icloud.com/1/calendars/")
            .is_ok()
    );

    for target in [
        "https://p42-caldav.icloud.com:8443/",
        "http://p42-caldav.icloud.com/",
        "https://p-caldav.icloud.com/",
        "https://p4x-caldav.icloud.com/",
        "https://p42-caldav.icloud.com.evil.example/",
        "https://evil.example/",
        "https://user@p42-caldav.icloud.com/",
    ] {
        assert!(apple.resolve(target).is_err(), "{target}");
    }
    let other = CalDavEndpoint::new(BASE).unwrap();
    assert!(other.resolve("https://p42-caldav.icloud.com/").is_err());
}
