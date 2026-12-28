mod handling;

use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use std::thread;
use tiny_http::{Method, Response, Server};

#[derive(Default)]
pub struct Remote {
    pub events: BTreeMap<String, Value>,
    pub requests: Vec<String>,
    revision: u64,
    refuse: Option<u16>,
    pub lose_responses: bool,
    pub(super) after_instances: Option<(String, usize, String, Value)>,
    instance_reads: BTreeMap<String, usize>,

    pub interrupt: Option<(usize, bool)>,
    pub(super) expired_writes: usize,
    pub after_read: Option<(String, Value)>,
}

pub struct FakeGoogle {
    pub remote: Arc<Mutex<Remote>>,
    server: Arc<Server>,
    worker: Option<thread::JoinHandle<()>>,
}

impl FakeGoogle {
    pub(super) fn start() -> Self {
        let server = Arc::new(Server::http("127.0.0.1:0").unwrap());
        let remote = Arc::new(Mutex::new(Remote::default()));
        let (listener, state) = (Arc::clone(&server), Arc::clone(&remote));
        let worker = thread::spawn(move || {
            for mut request in listener.incoming_requests() {
                let mut body = String::new();
                request.as_reader().read_to_string(&mut body).unwrap();
                let if_match = request
                    .headers()
                    .iter()
                    .find(|header| header.field.equiv("If-Match"))
                    .map(|header| header.value.to_string());
                let path = request.url().split('?').next().unwrap().to_owned();
                let id = path.split_once("/events/").map(|(_, id)| id.to_owned());
                let method = request.method().clone();
                let mut remote = state.lock().unwrap();

                let interrupted = match remote.interrupt {
                    Some((left, applied)) if method != Method::Get => {
                        remote.interrupt = left.checked_sub(1).map(|left| (left, applied));
                        (left == 0).then_some(applied)
                    }
                    _ => None,
                };
                if interrupted == Some(true) {
                    remote.handle(&method, id.as_deref(), if_match.as_deref(), &body);
                }
                let (mut status, reply) = if method != Method::Get && remote.expired_writes > 0 {
                    remote.expired_writes -= 1;
                    (401, json!({}))
                } else if interrupted.is_some() {
                    (500, json!({}))
                } else {
                    remote.handle(&method, id.as_deref(), if_match.as_deref(), &body)
                };
                if remote.lose_responses && method != Method::Get {
                    status = 500;
                }
                if method == Method::Get {
                    if let Some(series) = id.as_deref().and_then(|id| id.strip_suffix("/instances"))
                    {
                        remote.change_after_instances(series);
                    } else {
                        remote.change_after_read(id.as_deref());
                    }
                }
                drop(remote);
                let _ = request
                    .respond(Response::from_string(reply.to_string()).with_status_code(status));
            }
        });
        Self {
            remote,
            server,
            worker: Some(worker),
        }
    }

    pub fn base(&self) -> String {
        format!("http://{}/calendar/v3/", self.server.server_addr())
    }

    pub fn event(&self, id: &str) -> Value {
        self.remote.lock().unwrap().events[id].clone()
    }

    pub fn seed(&self, mut event: Value) {
        let id = event["id"].as_str().unwrap().to_owned();
        if event.get("start").is_none() {
            event["start"] = json!({"dateTime": "2026-12-14T09:00:00Z"});
            event["end"] = json!({"dateTime": "2026-12-14T10:00:00Z"});
        }
        self.remote.lock().unwrap().store(&id, event);
    }

    pub fn refuse(&self, status: Option<u16>) {
        self.remote.lock().unwrap().refuse = status;
    }

    pub fn writes(&self) -> usize {
        let remote = self.remote.lock().unwrap();
        remote
            .requests
            .iter()
            .filter(|method| *method != "GET")
            .count()
    }

    pub fn only_event(&self) -> Value {
        let remote = self.remote.lock().unwrap();
        assert_eq!(remote.events.len(), 1);
        remote.events.values().next().unwrap().clone()
    }
}

impl Drop for FakeGoogle {
    fn drop(&mut self) {
        self.server.unblock();
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}
