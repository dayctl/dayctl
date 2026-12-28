use super::*;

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
