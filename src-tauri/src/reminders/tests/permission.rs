use super::*;

#[test]
fn alerts_go_to_the_window_in_front_or_when_the_system_refuses() {
    for (denied, in_front) in [(false, true), (true, false)] {
        let fixture = Fixture::new(UTC);
        fixture.run("2026-12-28T08:49:00Z");
        fixture.create(START, END, &[10]);
        fixture.notifier.denied.store(denied, Relaxed);
        fixture.notifier.in_front.store(in_front, Relaxed);

        fixture.run("2026-12-28T08:50:00Z");

        assert_eq!(fixture.presented(), []);
        assert_eq!(fixture.deliveries("2026-12-28T08:50:00Z").active.len(), 1);
        assert_eq!(fixture.deliveries("2026-12-28T10:50:00Z").active.len(), 0);
    }
}

#[test]
fn privacy_hides_the_title_and_location() {
    let mut fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T08:00:00Z");
    fixture.presented();
    fixture.settings.details = false;

    fixture.run("2026-12-28T08:01:00Z");

    let replaced = fixture.presented();
    assert_eq!(replaced[0].title, "Upcoming event");
    assert_eq!(replaced[0].body, "Today at 09:00");
}

#[test]
fn turning_native_alerts_off_withdraws_what_was_registered() {
    let mut fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T08:00:00Z");
    fixture.settings.native = false;

    fixture.run("2026-12-28T08:01:00Z");

    assert_eq!(fixture.withdrawn(), 1);
}

#[test]
fn a_rejected_registration_is_tried_again_and_shown_in_the_app_when_due() {
    let fixture = Fixture::new(UTC);
    fixture.run("2026-12-07T08:00:00Z");
    fixture.create("2026-12-07T10:00:00Z", "2026-12-07T11:00:00Z", &[10]);
    fixture.notifier.rejecting.store(true, Relaxed);

    for now in ["2026-12-07T08:00:01Z", "2026-12-07T08:30:00Z"] {
        fixture.run(now);
        assert_eq!(fixture.presented().len(), 1, "{now}");
    }

    fixture.run("2026-12-07T09:50:00Z");
    assert_eq!(fixture.presented().len(), 1);
    assert_eq!(fixture.deliveries("2026-12-07T09:50:01Z").active.len(), 1);

    fixture.run("2026-12-07T09:51:00Z");
    assert!(fixture.presented().is_empty());
}

#[test]
fn a_rejected_alert_is_missed_when_nothing_else_may_show_it() {
    let mut fixture = Fixture::new(UTC);
    fixture.settings.in_app = false;
    fixture.run("2026-12-07T08:00:00Z");
    fixture.create("2026-12-07T10:00:00Z", "2026-12-07T11:00:00Z", &[10]);
    fixture.notifier.rejecting.store(true, Relaxed);
    fixture.run("2026-12-07T09:50:00Z");

    let found = fixture.deliveries("2026-12-07T09:50:01Z");
    assert!(found.active.is_empty());
    assert!(found.history[0].missed);
}

#[test]
fn an_alert_registered_before_permission_was_withdrawn_is_shown_in_the_app() {
    let fixture = Fixture::new(UTC);
    fixture.run("2026-12-07T08:00:00Z");
    fixture.create("2026-12-07T10:00:00Z", "2026-12-07T11:00:00Z", &[10]);
    fixture.run("2026-12-07T08:00:01Z");
    fixture.notifier.denied.store(true, Relaxed);
    fixture.run("2026-12-07T09:50:00Z");

    assert_eq!(fixture.deliveries("2026-12-07T09:50:01Z").active.len(), 1);
}
