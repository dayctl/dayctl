mod failures;
mod requests;
mod responses;

use std::io::ErrorKind;
use std::net::TcpListener;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer};

use super::super::TOTAL_TIMEOUT;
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
