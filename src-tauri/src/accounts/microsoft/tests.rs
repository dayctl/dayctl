use super::*;

#[test]
fn only_a_calendar_grant_is_accepted_and_no_mail_scope_is_requested() {
    let scope = |name: &str| vec![Scope::new(name.to_owned())];
    assert!(grants_calendars(&scope("calendars.read")));
    assert!(grants_calendars(&scope(
        "https://graph.microsoft.com/Calendars.Read"
    )));
    assert!(!grants_calendars(&scope("User.Read")));
    assert!(!SCOPES.iter().any(|scope| scope.contains("Mail")));
}
