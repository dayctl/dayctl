use oauth2::Scope;

use super::grants::{
    EMAIL_SCOPE, MANAGEMENT_SCOPES, SCOPES, grants_management, grants_required_scopes,
};

fn granted(scopes: impl IntoIterator<Item = &'static str>) -> bool {
    let scopes: Vec<_> = scopes
        .into_iter()
        .map(|scope| Scope::new(scope.to_owned()))
        .collect();
    grants_required_scopes(&scopes)
}

#[test]
fn management_needs_every_extra_permission() {
    let scopes = |wanted: &[&str]| -> Vec<Scope> {
        wanted
            .iter()
            .map(|scope| Scope::new((*scope).to_owned()))
            .collect()
    };
    assert!(grants_management(&scopes(&MANAGEMENT_SCOPES)));
    assert!(!grants_management(&scopes(&MANAGEMENT_SCOPES[1..])));
    assert!(!grants_management(&scopes(&SCOPES)));
}

#[test]
fn the_email_alias_counts_and_every_other_scope_must_match() {
    assert!(granted(SCOPES));
    assert!(granted(SCOPES.map(|scope| {
        if scope == EMAIL_SCOPE { "email" } else { scope }
    })));
    for missing in SCOPES {
        assert!(!granted(
            SCOPES.into_iter().filter(|scope| *scope != missing)
        ));
    }
}
