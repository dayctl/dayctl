use super::*;
use serde_json::json;

fn change(path: &str, value: JsonValue) -> (Vec<String>, JsonValue) {
    (path.split('.').map(str::to_owned).collect(), value)
}

#[test]
fn keeps_comments_and_unknown_keys_when_updating() {
    let original = "# keep me\n[appearance]\nmode = \"system\" # my note\nfuture = 1\n";
    let updated = apply(original, &[change("appearance.mode", json!("dark"))]).unwrap();

    assert_eq!(
        updated,
        "# keep me\n[appearance]\nmode = \"dark\" # my note\nfuture = 1\n"
    );
}

#[test]
fn keeps_the_comment_above_a_removed_key() {
    let original = "[events]\n# first\nstyle = \"soft\"\n# second\ndefault_duration = 30\n";
    let once = apply(original, &[change("events.style", JsonValue::Null)]).unwrap();

    assert_eq!(once, "[events]\n# first\n# second\ndefault_duration = 30\n");

    let twice = apply(&once, &[change("events.default_duration", JsonValue::Null)]).unwrap();

    assert!(twice.contains("# first\n# second\n"));
    assert_eq!(parse(&twice).unwrap(), json!({ "events": {} }));
}

#[test]
fn creates_only_the_tables_a_value_needs() {
    let updated = apply(
        "",
        &[
            change("layout.sidebar_position", json!("right")),
            change("events.style", JsonValue::Null),
        ],
    )
    .unwrap();

    assert_eq!(updated, "[layout]\nsidebar_position = \"right\"\n");
}

#[test]
fn writes_keys_that_contain_dots() {
    let path = ["keyboard", "keymap", "vim", "calendar.nextDay"].map(str::to_owned);
    let updated = apply("", &[(path.to_vec(), json!(["Mod+j"]))]).unwrap();

    assert_eq!(
        parse(&updated).unwrap(),
        json!({ "keyboard": { "keymap": { "vim": { "calendar.nextDay": ["Mod+j"] } } } })
    );
}

#[test]
fn writes_lists_of_records() {
    let sections = json!([{ "id": "timeline", "visible": false }]);
    let updated = apply("", &[change("layout.sidebar_sections", sections.clone())]).unwrap();

    assert_eq!(
        parse(&updated).unwrap(),
        json!({ "layout": { "sidebar_sections": sections } })
    );
}

#[test]
fn updates_inline_and_dotted_tables_in_place() {
    let inline = "appearance = { mode = \"dark\", future = 1 }\n";
    let updated = apply(inline, &[change("appearance.mode", json!("light"))]).unwrap();

    assert_eq!(
        parse(&updated).unwrap(),
        json!({ "appearance": { "mode": "light", "future": 1 } })
    );

    let dotted = "appearance.mode = \"dark\"\nappearance.future = 1\n";
    let updated = apply(dotted, &[change("appearance.density", json!("compact"))]).unwrap();

    assert_eq!(
        parse(&updated).unwrap(),
        json!({ "appearance": { "mode": "dark", "future": 1, "density": "compact" } })
    );
}

#[test]
fn refuses_to_replace_a_value_with_a_table() {
    assert_eq!(
        apply(
            "appearance = 3\n",
            &[change("appearance.mode", json!("dark"))]
        ),
        Err(ConfigurationFault::NotATable("appearance".to_owned()))
    );
}

#[test]
fn reports_syntax_faults_with_the_parser_message() {
    assert!(matches!(
        parse("mode = "),
        Err(ConfigurationFault::Syntax(_))
    ));
}

#[test]
fn starts_from_a_valid_empty_document() {
    assert_eq!(
        parse(EMPTY_CONFIGURATION).unwrap(),
        json!({ "schema_version": 2 })
    );
}
