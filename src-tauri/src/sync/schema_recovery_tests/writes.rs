use super::*;

fn outbox_rows(connection: &rusqlite::Connection) -> Vec<String> {
    let mut statement = connection
        .prepare(
            "SELECT id || operation || event_id || mutation || status || ifnull(base_etag, '')
             FROM sync_outbox ORDER BY id",
        )
        .unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

fn upsert(title: &str) -> String {
    StoredMutation::encode(StoredMutationV1::upsert(EventInput {
        title: title.to_owned(),
        starts_at: "2026-12-08T09:00:00.000Z".to_owned(),
        ends_at: "2026-12-08T10:00:00.000Z".to_owned(),
        ..EventInput::default()
    }))
    .unwrap()
}

fn remote(id: &str, etag: &str) -> String {
    json!({"id": id, "etag": etag, "status": "confirmed", "summary": "Sent",
        "start": {"dateTime": "2026-12-08T09:00:00Z"}, "end": {"dateTime": "2026-12-08T10:00:00Z"}})
    .to_string()
}

fn serve_writes(requests: usize) -> (String, std::thread::JoinHandle<Vec<String>>) {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = std::thread::spawn(move || {
        let mut writes = Vec::new();
        for _ in 0..requests {
            let mut request = server
                .recv_timeout(std::time::Duration::from_secs(5))
                .unwrap()
                .expect("expected another request");
            let method = request.method().clone();
            let mut body = String::new();
            request.as_reader().read_to_string(&mut body).unwrap();
            let response = match method {
                Method::Post => {
                    writes.push("create".to_owned());
                    let sent: Value = serde_json::from_str(&body).unwrap();
                    Response::from_string(remote(sent["id"].as_str().unwrap(), "c1"))
                }
                Method::Patch => {
                    writes.push("update".to_owned());
                    Response::from_string(remote("provider-event", "etag-2"))
                }
                Method::Delete => {
                    writes.push("delete".to_owned());
                    Response::from_string("").with_status_code(204)
                }
                _ if request.url().contains("/events/") => {
                    Response::from_string("{}").with_status_code(404)
                }
                _ => Response::from_string(page(&[], None, Some("next"))),
            };
            request.respond(response).unwrap();
        }
        writes.sort();
        writes
    });
    (format!("http://{address}/calendar/v3/"), worker)
}

#[test]
fn queued_changes_survive_recovery_and_are_then_sent() {
    let fixture = legacy(12);
    let drifted = fixture.database.raw();
    for (operation, etag, mutation) in [
        ("create", None, upsert("Sent")),
        ("update", Some("etag-1"), upsert("Sent")),
        (
            "delete",
            Some("etag-9"),
            StoredMutation::encode(StoredMutationV1::delete(Some("remote-delete".to_owned())))
                .unwrap(),
        ),
    ] {
        drifted
            .execute(
                "UPDATE sync_outbox SET mutation = ?2, base_etag = ?3 WHERE operation = ?1",
                rusqlite::params![operation, mutation, etag],
            )
            .unwrap();
    }

    drifted.execute("DELETE FROM sync_conflicts", []).unwrap();
    let queued = outbox_rows(&drifted);
    drop(drifted);
    let database = Arc::new(Database::new(fixture.database.path()));
    database.with(|_| Ok(())).unwrap();
    assert_eq!(outbox_rows(&fixture.database.raw()), queued);
    let (base, worker) = serve_writes(7);
    let api = GoogleApi::with_base_url(&base, false).unwrap();
    let engine = SyncEngine::with_api(database, api);

    let report = engine
        .sync_account_with_credential(&fixture.account_id, "token")
        .unwrap();

    assert_eq!(worker.join().unwrap(), ["create", "delete", "update"]);
    assert_eq!(report.outcome, SyncOutcome::Successful);
    assert!(outbox_rows(&fixture.database.raw()).is_empty());
}
