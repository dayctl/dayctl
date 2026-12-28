use super::*;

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
        let certificate = include_bytes!("../../../fixtures/untrusted-cert.der").to_vec();
        let key = include_bytes!("../../../fixtures/untrusted-key.der").to_vec();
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
