use std::fmt;

#[derive(Clone)]
pub struct ProviderCredential {
    account_id: String,
    subject: String,
    secret: String,
    server: String,
}

impl ProviderCredential {
    pub(crate) fn new(account_id: &str, subject: &str, secret: String) -> Self {
        Self {
            account_id: account_id.to_owned(),
            subject: subject.to_owned(),
            secret,
            server: String::new(),
        }
    }

    pub(crate) fn with_server(mut self, server: &str) -> Self {
        server.clone_into(&mut self.server);
        self
    }
    pub(crate) fn server(&self) -> &str {
        &self.server
    }
    pub(crate) fn secret(&self) -> &str {
        &self.secret
    }
    pub(crate) fn set_secret(&mut self, secret: String) {
        self.secret = secret;
    }
    pub(crate) fn account_id(&self) -> &str {
        &self.account_id
    }
    pub(crate) fn subject(&self) -> &str {
        &self.subject
    }
}

impl fmt::Debug for ProviderCredential {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("ProviderCredential([REDACTED])")
    }
}
