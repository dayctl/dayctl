use chrono::{DateTime, Utc};
use ical_wire::component::vevent::VEVENT;
use ical_wire::tree::cst::{IcalCst, IcalItem};
use ical_wire::tree::line::IcalLine;
use ical_wire::tree::param::node::IcalParamNode;
use serde_json::{Map, Value, json};

use super::writer::{finished, touch};
use super::{CodecError, property, recurrence};
use crate::providers::InvitationResponse;

type Result<T> = std::result::Result<T, CodecError>;

fn param(line: &IcalLine<'_>, name: &str) -> Option<String> {
    line.params
        .iter()
        .find(|param| param.name.get().eq_ignore_ascii_case(name))
        .and_then(|param| param.values.first())
        .map(|value| value.get().trim_matches('"').to_owned())
}

fn address(line: &IcalLine<'_>) -> Option<String> {
    let value = line.raw_value_str();
    let scheme = value.get(..7)?;
    if !scheme.eq_ignore_ascii_case("mailto:") {
        return param(line, "EMAIL");
    }
    Some(value[7..].trim().to_owned()).filter(|email| !email.is_empty())
}

fn is_mine(line: &IcalLine<'_>, addresses: &[String]) -> bool {
    let value = line.raw_value_str();
    let email = address(line);
    addresses.iter().any(|mine| {
        mine.eq_ignore_ascii_case(value.trim())
            || email.as_ref().is_some_and(|email| {
                mine.get(..7)
                    .is_some_and(|scheme| scheme.eq_ignore_ascii_case("mailto:"))
                    && mine[7..].eq_ignore_ascii_case(email)
            })
    })
}

fn person(line: &IcalLine<'_>, addresses: &[String]) -> Map<String, Value> {
    let email = address(line);
    let mut found = Map::new();
    if let Some(name) = param(line, "CN").filter(|name| Some(name) != email.as_ref()) {
        found.insert("displayName".into(), name.into());
    }
    if let Some(email) = email {
        found.insert("email".into(), email.into());
    }
    if is_mine(line, addresses) {
        found.insert("self".into(), true.into());
    }
    found
}

fn status(line: &IcalLine<'_>) -> &'static str {
    match param(line, "PARTSTAT")
        .unwrap_or_default()
        .to_ascii_uppercase()
        .as_str()
    {
        "ACCEPTED" => "accepted",
        "TENTATIVE" => "tentative",
        "DECLINED" => "declined",
        _ => "needsAction",
    }
}

fn master<'c, 'a>(calendar: &'c IcalCst<'a>) -> Option<&'c IcalCst<'a>> {
    calendar
        .components::<VEVENT>()
        .find(|event| matches!(property(event, "RECURRENCE-ID"), Ok(None)))
        .or_else(|| calendar.components::<VEVENT>().next())
}

fn server_replies(event: &IcalCst<'_>) -> bool {
    matches!(property(event, "ORGANIZER"), Ok(Some(organizer))
        if param(organizer, "SCHEDULE-AGENT")
            .is_none_or(|agent| agent.eq_ignore_ascii_case("SERVER")))
}

pub(super) fn describe(calendar: &IcalCst<'_>, addresses: &[String]) -> Option<Value> {
    let event = master(calendar)?;
    let attendees: Vec<Value> = recurrence::lines(event, "ATTENDEE")
        .map(|line| {
            let mut found = person(line, addresses);
            found.insert("responseStatus".into(), status(line).into());
            if param(line, "ROLE").is_some_and(|role| role.eq_ignore_ascii_case("OPT-PARTICIPANT"))
            {
                found.insert("optional".into(), true.into());
            }
            Value::Object(found)
        })
        .collect();
    let mut described = json!({ "attendees": attendees, "serverReplies": server_replies(event) });
    if let Ok(Some(organizer)) = property(event, "ORGANIZER") {
        described["organizer"] = person(organizer, addresses).into();
    }
    let link = ["CONFERENCE", "X-GOOGLE-CONFERENCE"]
        .into_iter()
        .flat_map(|name| recurrence::lines(event, name))
        .map(|line| line.raw_value_str().into_owned())
        .find(|link| link.starts_with("https://"));
    if let Some(link) = link {
        described["hangoutLink"] = link.into();
    }
    Some(described)
}

fn mine<'c, 'a>(event: &'c IcalCst<'a>, addresses: &[String]) -> Option<&'c IcalLine<'a>> {
    recurrence::lines(event, "ATTENDEE").find(|line| is_mine(line, addresses))
}

pub(super) fn respond<'a>(
    calendar: &IcalCst<'a>,
    addresses: &[String],
    response: InvitationResponse,
    stamp: DateTime<Utc>,
) -> Result<IcalCst<'a>> {
    let event = master(calendar).ok_or(CodecError::InvalidEvent)?;
    if !server_replies(event) {
        return Err(CodecError::UnsupportedEvent);
    }
    let previous = status(mine(event, addresses).ok_or(CodecError::UnsupportedEvent)?);
    let mut edited = calendar.clone();
    for item in &mut edited.items {
        let IcalItem::Component(event) = item else {
            continue;
        };
        let answered = event
            .begin
            .as_ref()
            .is_some_and(|line| line.raw_value_str().eq_ignore_ascii_case("VEVENT"))
            && mine(event, addresses).is_some_and(|line| status(line) == previous);
        if !answered {
            continue;
        }
        for item in &mut event.items {
            if let IcalItem::Prop(line) = item
                && line.name.get().eq_ignore_ascii_case("ATTENDEE")
                && is_mine(line, addresses)
            {
                answer(line, response);
            }
        }
        touch(event, stamp, false)?;
    }
    finished(edited)
}

fn answer(line: &mut IcalLine<'_>, response: InvitationResponse) {
    line.params.retain(|param| {
        !["PARTSTAT", "RSVP"]
            .iter()
            .any(|name| param.name.get().eq_ignore_ascii_case(name))
    });
    line.params.push(IcalParamNode::parse(match response {
        InvitationResponse::Accepted => "PARTSTAT=ACCEPTED",
        InvitationResponse::Tentative => "PARTSTAT=TENTATIVE",
        InvitationResponse::Declined => "PARTSTAT=DECLINED",
    }));
    line.wire = Default::default();
}

#[cfg(test)]
mod tests;
