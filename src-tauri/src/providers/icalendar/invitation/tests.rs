use super::super::CalendarResource;
use super::*;

const INVITATION: &str = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a\r\n\
        DTSTAMP:20261201T000000Z\r\nDTSTART:20261217T090000Z\r\nDTEND:20261217T100000Z\r\n\
        ORGANIZER;CN=Ada:mailto:ada@example.test\r\n\
        ATTENDEE;CN=\"Me, Myself\";PARTSTAT=NEEDS-ACTION;RSVP=TRUE;X-KEEP=1:MAILTO:me@exam\r\n ple.test\r\n\
        ATTENDEE;PARTSTAT=DECLINED:mailto:other@example.test\r\nX-UNKNOWN:kept\r\n\
        END:VEVENT\r\nEND:VCALENDAR\r\n";

#[test]
fn answering_changes_only_the_own_participation() {
    let me = ["mailto:me@example.test".to_owned()];
    let resource = CalendarResource::parse(INVITATION).unwrap();
    let described = resource.invitation(&me).unwrap();
    assert_eq!(described["organizer"]["email"], "ada@example.test");
    assert_eq!(described["attendees"][0]["self"], true);
    assert_eq!(described["attendees"][0]["displayName"], "Me, Myself");
    assert_eq!(described["attendees"][1]["responseStatus"], "declined");

    let stamp = "2026-12-20T10:00:00Z".parse().unwrap();
    let answered = resource
        .respond(&me, InvitationResponse::Accepted, stamp)
        .unwrap()
        .serialize();
    let answered = String::from_utf8(answered).unwrap();
    let unfolded = answered.replace("\r\n ", "");
    assert!(unfolded.contains(
        "ATTENDEE;CN=\"Me, Myself\";X-KEEP=1;PARTSTAT=ACCEPTED:MAILTO:me@example.test\r\n"
    ));
    assert!(unfolded.contains("ATTENDEE;PARTSTAT=DECLINED:mailto:other@example.test"));
    assert!(unfolded.contains("X-UNKNOWN:kept"));
    assert!(!unfolded.contains("SEQUENCE"));

    let stranger = ["mailto:nobody@example.test".to_owned()];
    assert!(
        resource
            .respond(&stranger, InvitationResponse::Accepted, stamp)
            .is_err()
    );
    let own = INVITATION.replace("ORGANIZER;", "ORGANIZER;SCHEDULE-AGENT=CLIENT;");
    let own = CalendarResource::parse(&own).unwrap();
    assert!(
        own.respond(&me, InvitationResponse::Accepted, stamp)
            .is_err()
    );
}
