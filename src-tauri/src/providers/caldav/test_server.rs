use std::io::{ErrorKind, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

const WAIT: Duration = Duration::from_secs(10);

pub struct Request {
    pub line: String,
    headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Request {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(key, _)| key.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.as_str())
    }
}

pub struct Reply {
    bytes: Vec<u8>,
    hold: Duration,
}

impl Reply {
    pub fn raw(bytes: impl Into<Vec<u8>>) -> Self {
        Self {
            bytes: bytes.into(),
            hold: Duration::ZERO,
        }
    }

    pub fn new(status: &str, headers: &str, body: &[u8]) -> Self {
        let mut bytes = format!(
            "HTTP/1.1 {status}\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        )
        .into_bytes();
        bytes.extend_from_slice(body);

        Self::raw(bytes)
    }

    pub fn status(status: &str) -> Self {
        Self::new(status, "", b"")
    }

    pub fn hold(mut self, hold: Duration) -> Self {
        self.hold = hold;
        self
    }
}

pub struct Server {
    pub port: u16,
    stop: Arc<AtomicBool>,
    worker: JoinHandle<Vec<Request>>,
}

impl Server {
    pub fn start(replies: Vec<Reply>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let stop = Arc::new(AtomicBool::new(false));
        let stopped = stop.clone();

        let worker = thread::spawn(move || {
            let mut replies = replies.into_iter();
            let mut requests = Vec::new();
            let deadline = Instant::now() + WAIT;

            while Instant::now() < deadline {
                match listener.accept() {
                    Ok((mut stream, _)) => {
                        requests.push(receive(&mut stream));
                        let reply = replies
                            .next()
                            .unwrap_or_else(|| Reply::status("500 Unexpected"));
                        let _ = stream.write_all(&reply.bytes);
                        let _ = stream.flush();
                        thread::sleep(reply.hold);
                    }
                    Err(error) if error.kind() == ErrorKind::WouldBlock => {
                        if stopped.load(Ordering::SeqCst) {
                            break;
                        }
                        thread::sleep(Duration::from_millis(5));
                    }
                    Err(error) => panic!("accept failed: {error}"),
                }
            }

            requests
        });

        Self { port, stop, worker }
    }

    pub fn finish(self) -> Vec<Request> {
        self.stop.store(true, Ordering::SeqCst);
        self.worker.join().unwrap()
    }
}

fn receive(stream: &mut TcpStream) -> Request {
    stream.set_nonblocking(false).unwrap();
    stream.set_read_timeout(Some(WAIT)).unwrap();

    let mut received = Vec::new();
    let mut chunk = [0; 8192];
    let head_end = loop {
        if let Some(at) = received.windows(4).position(|part| part == b"\r\n\r\n") {
            break at;
        }
        let count = stream.read(&mut chunk).unwrap();
        assert!(count > 0, "request ended before its headers");
        received.extend_from_slice(&chunk[..count]);
    };

    let head = String::from_utf8(received[..head_end].to_vec()).unwrap();
    let mut lines = head.split("\r\n");
    let line = lines.next().unwrap().to_owned();
    let headers = lines
        .filter_map(|line| line.split_once(": "))
        .map(|(key, value)| (key.to_owned(), value.to_owned()))
        .collect();
    let mut request = Request {
        line,
        headers,
        body: received.split_off(head_end + 4),
    };

    let length: usize = request
        .header("content-length")
        .map_or(0, |value| value.parse().unwrap());
    while request.body.len() < length {
        let count = stream.read(&mut chunk).unwrap();
        assert!(count > 0, "request ended before its body");
        request.body.extend_from_slice(&chunk[..count]);
    }

    request
}
