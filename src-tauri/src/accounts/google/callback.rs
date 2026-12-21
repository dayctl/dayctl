use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use tiny_http::{Header, Method, Response, Server};

const CALLBACK_PATH: &str = "/oauth2/callback";
const SESSION_LIFETIME: Duration = Duration::from_secs(180);

pub(super) fn wait_for_callback(
    server: &Server,
    redirect: &str,
    expected_state: &str,
    cancelled: &AtomicBool,
) -> Result<String, &'static str> {
    let expected = oauth2::url::Url::parse(redirect).map_err(|_| "Invalid callback address.")?;
    let expected_host = format!(
        "{}:{}",
        expected.host_str().ok_or("Invalid callback address.")?,
        expected.port().ok_or("Invalid callback address.")?
    );
    let deadline = Instant::now() + SESSION_LIFETIME;
    while Instant::now() < deadline {
        if cancelled.load(Ordering::SeqCst) {
            return Err("Google authorization was cancelled.");
        }
        let Some(request) = server
            .recv_timeout(Duration::from_millis(500))
            .map_err(|_| "Google authorization callback failed.")?
        else {
            continue;
        };
        let raw = request.url();
        let request_size = raw.len()
            + request
                .headers()
                .iter()
                .map(|header| header.field.as_str().len() + header.value.as_str().len())
                .sum::<usize>();
        let host_matches = request
            .headers()
            .iter()
            .any(|header| header.field.equiv("Host") && header.value.as_str() == expected_host);
        if request.method() != &Method::Get || request_size > 8192 || !host_matches {
            respond(request, 400, "Invalid response. Return to dayctl.");
            continue;
        }
        let callback = oauth2::url::Url::parse(&format!("http://127.0.0.1{raw}"))
            .map_err(|_| "Google authorization response was invalid.")?;
        if callback.path() != CALLBACK_PATH || callback.host_str() != Some("127.0.0.1") {
            respond(request, 404, "Return to dayctl to finish authorization.");
            continue;
        }
        let mut code = None;
        let mut state = None;
        let mut error = None;
        let mut duplicate = false;
        for (key, value) in callback.query_pairs() {
            match key.as_ref() {
                "code" if code.is_none() => code = Some(value.into_owned()),
                "code" => duplicate = true,
                "state" if state.is_none() => state = Some(value.into_owned()),
                "state" => duplicate = true,
                "error" if error.is_none() => error = Some(value.into_owned()),
                "error" => duplicate = true,
                _ => {}
            }
        }
        let Some(state) = state else {
            respond(request, 400, "Invalid response. Return to dayctl.");
            continue;
        };
        if duplicate || state != expected_state {
            respond(request, 400, "Invalid response. Return to dayctl.");
            continue;
        }
        if let Some(error) = error {
            respond(request, 200, "Authorization ended. Return to dayctl.");
            if error == "access_denied" {
                return Err("Google authorization was cancelled.");
            }
            return Err("Google authorization was not completed.");
        }
        let Some(code) = code else {
            respond(request, 400, "Invalid response. Return to dayctl.");
            continue;
        };
        if code.len() > 4096 || state.len() > 1024 {
            respond(request, 400, "Invalid response. Return to dayctl.");
            continue;
        }
        if expected.path() != callback.path() || expected.host_str() != callback.host_str() {
            respond(request, 400, "Invalid response. Return to dayctl.");
            continue;
        }
        respond(
            request,
            200,
            "Authorization complete. You can return to dayctl.",
        );
        return Ok(code);
    }
    Err("Google authorization timed out. Try again.")
}

fn respond(request: tiny_http::Request, status: u16, text: &'static str) {
    let response = Response::from_string(format!(
        "<!doctype html><meta charset=\"utf-8\"><title>dayctl</title><p>{text}</p>"
    ))
    .with_status_code(status)
    .with_header(
        Header::from_bytes("Content-Type", "text/html; charset=utf-8").expect("static header"),
    )
    .with_header(Header::from_bytes("Cache-Control", "no-store").expect("static header"));
    let _ = request.respond(response);
}

#[cfg(test)]
mod tests {
    use std::{io::Write, net::TcpStream, sync::atomic::AtomicBool, thread, time::Duration};

    use tiny_http::Server;

    use super::wait_for_callback;

    #[test]
    fn callback_requires_the_exact_loopback_host_and_state() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let redirect = format!(
            "http://127.0.0.1:{}{}",
            address.port(),
            super::CALLBACK_PATH
        );
        let sender = thread::spawn(move || {
            thread::sleep(Duration::from_millis(10));
            let mut socket = TcpStream::connect(address).unwrap();
            socket.write_all(b"GET /oauth2/callback?state=expected&code=first HTTP/1.1\r\nHost: attacker\r\nConnection: close\r\n\r\n").unwrap();
            drop(socket);
            let mut socket = TcpStream::connect(address).unwrap();
            write!(socket, "GET /oauth2/callback?state=expected&code=valid HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n", address.port()).unwrap();
        });
        assert_eq!(
            wait_for_callback(&server, &redirect, "expected", &AtomicBool::new(false)).unwrap(),
            "valid"
        );
        sender.join().unwrap();
    }
}
