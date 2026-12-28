use oauth2::Scope;

pub(super) const EMAIL_SCOPE: &str = "https://www.googleapis.com/auth/userinfo.email";

pub(super) const SCOPES: [&str; 4] = [
    "openid",
    EMAIL_SCOPE,
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
];

pub(super) const MANAGEMENT_SCOPES: [&str; 3] = [
    "https://www.googleapis.com/auth/calendar.acls",
    "https://www.googleapis.com/auth/calendar.calendars",
    "https://www.googleapis.com/auth/calendar.calendarlist",
];

pub(super) fn grants_required_scopes(granted: &[Scope]) -> bool {
    SCOPES.iter().all(|required| {
        granted.iter().any(|scope| {
            scope.as_str() == *required || (*required == EMAIL_SCOPE && scope.as_str() == "email")
        })
    })
}

pub(super) fn grants_management(granted: &[Scope]) -> bool {
    MANAGEMENT_SCOPES
        .iter()
        .all(|required| granted.iter().any(|scope| scope.as_str() == *required))
}

pub fn exchange_failure(code: &str) -> &'static str {
    match code {
        "invalid_client" | "unauthorized_client" | "invalid_request" => {
            "Google rejected the OAuth client of this build. Check GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET, then rebuild."
        }
        _ => "Google did not accept the authorization. Try again.",
    }
}

pub fn verify_expected_subject(
    expected_subject: Option<&str>,
    actual_subject: &str,
) -> Result<(), &'static str> {
    if expected_subject.is_some_and(|expected| expected != actual_subject) {
        return Err("The authorized Google account does not match the account being reconnected.");
    }
    Ok(())
}
