use super::*;

#[test]
fn validates_basic_credentials() {
    assert!(validate_credentials("martin", "password").is_ok());
    assert!(validate_credentials("user@example.test", "abc:def").is_ok());

    for username in ["", "user:name", "user\nname"] {
        assert!(validate_credentials(username, "password").is_err());
    }

    for password in ["", "secret\r\n"] {
        assert!(validate_credentials("martin", password).is_err());
    }
}

#[test]
fn accepts_strong_etags() {
    for value in [r#""abc""#, r#""revision-42""#, r#""""#] {
        assert!(strong_etag(value).is_ok());
    }
}

#[test]
fn rejects_unsafe_etags() {
    let oversized = format!("\"{}\"", "x".repeat(2000));

    for value in [
        "",
        "\"",
        "*",
        "abc",
        r#"W/"abc""#,
        "\"abc\"\r\nAuthorization: injected",
        r#""first", "second""#,
        oversized.as_str(),
    ] {
        assert!(strong_etag(value).is_err());
    }
}

#[test]
fn enforces_request_body_limit() {
    assert!(validate_body("test").is_ok());
    assert!(validate_body("").is_err());
    assert!(validate_body(&"x".repeat(MAX_REQUEST_BYTES)).is_ok());
    assert!(validate_body(&"x".repeat(MAX_REQUEST_BYTES + 1)).is_err());
}

#[path = "wire_tests.rs"]
mod wire;
