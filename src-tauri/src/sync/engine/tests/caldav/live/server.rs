use crate::providers::caldav::{CalDavTransport, DavRequest, PutCondition};

pub(super) struct Live {
    server: String,
    root: Vec<u8>,
}

impl Live {
    pub(super) fn from_environment() -> Self {
        let value = |name| std::env::var(name).expect(name);

        Self {
            server: value("DAYCTL_CALDAV_URL"),
            root: std::fs::read(value("DAYCTL_CALDAV_CA")).unwrap(),
        }
    }

    pub(super) fn transport(&self) -> CalDavTransport {
        CalDavTransport::trusting(&self.server, self.root.clone()).unwrap()
    }

    pub(super) fn url(&self, path: &str) -> reqwest::Url {
        self.transport().endpoint().resolve(path).unwrap()
    }

    pub(super) fn get(&self, name: &str) -> String {
        let url = self.url(&format!("/user/live/{name}"));
        let response = self
            .transport()
            .execute(&url, "user", "pass", DavRequest::Get)
            .unwrap();
        String::from_utf8(response.body).unwrap()
    }

    pub(super) fn create_calendar(&self, name: &str) {
        let body = format!(
            "<c:mkcalendar xmlns:d=\"DAV:\" xmlns:c=\"urn:ietf:params:xml:ns:caldav\"><d:set><d:prop>\
             <d:displayname>{name}</d:displayname></d:prop></d:set></c:mkcalendar>"
        );
        let status = std::process::Command::new("curl")
            .args([
                "--silent",
                "--fail",
                "--user",
                "user:pass",
                "--request",
                "MKCALENDAR",
            ])
            .arg("--cacert")
            .arg(std::env::var("DAYCTL_CALDAV_CA_PEM").expect("DAYCTL_CALDAV_CA_PEM"))
            .args(["--header", "Content-Type: application/xml", "--data", &body])
            .arg(self.url(&format!("/user/{name}/")).as_str())
            .status()
            .unwrap();
        assert!(status.success(), "MKCALENDAR {name}");
    }

    pub(super) fn signal(&self, signal: &str) {
        let pid = std::env::var("DAYCTL_CALDAV_SERVER_PID").expect("DAYCTL_CALDAV_SERVER_PID");
        let status = std::process::Command::new("kill")
            .args([signal, &pid])
            .status()
            .unwrap();
        assert!(status.success());
    }

    pub(super) fn put(&self, name: &str, ical: &str) {
        let response = self
            .transport()
            .execute(
                &self.url(&format!("/user/live/{name}")),
                "user",
                "pass",
                DavRequest::Put {
                    ical,
                    condition: PutCondition::Create,
                },
            )
            .unwrap();
        assert!(response.is_success(), "PUT {}", response.status);
    }

    pub(super) fn remove(&self, name: &str) {
        let url = self.url(&format!("/user/live/{name}"));
        let transport = self.transport();
        let etag = transport
            .execute(&url, "user", "pass", DavRequest::Get)
            .unwrap()
            .etag()
            .unwrap()
            .to_owned();
        let response = transport
            .execute(&url, "user", "pass", DavRequest::Delete { etag: &etag })
            .unwrap();
        assert!(response.is_success(), "DELETE {}", response.status);
    }
}
