use reqwest::StatusCode;

use super::revocation_confirmed;

#[test]
fn only_successful_google_revocation_response_confirms_revocation() {
    assert!(revocation_confirmed(StatusCode::OK));
    assert!(!revocation_confirmed(StatusCode::BAD_REQUEST));
    assert!(!revocation_confirmed(StatusCode::SERVICE_UNAVAILABLE));
}
