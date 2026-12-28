use super::super::timezone::{self};
use super::super::writer::{utc_value, write_date, write_raw};
use super::super::{CalendarResource, property};
use super::Result;
use super::reading::{describe, moment, times};
use crate::events::portable::{Portable, PortableContent, PortableItem};
use crate::events::series::Details;
use crate::recurrence::{Schedule, Zone};
use chrono::{DateTime, TimeDelta, Utc};
use ical_wire::prop::IcalProp;
use ical_wire::tree::cst::{IcalCst, IcalItem};
use std::collections::BTreeSet;

pub(super) struct Writer {
    calendar: IcalCst<'static>,
    zones: BTreeSet<String>,
    stamp: String,
}

impl Writer {
    fn zone(&mut self, schedule: &Schedule) -> Result<()> {
        if let Schedule::Timed {
            zone: Zone::Named(zone),
            start,
            ..
        } = schedule
            && self.zones.insert(zone.name().to_owned())
            && let Some(definition) = timezone::definition(*zone, chrono::Datelike::year(start) - 1)
        {
            self.calendar.push_component(definition?);
        }
        Ok(())
    }

    fn write(&mut self, portable: &Portable) -> Result<()> {
        let mut event = IcalCst::empty("VEVENT");
        let (series, exceptions) = match &portable.content {
            PortableContent::Event(input) => {
                let details = Details {
                    title: input.title.clone(),
                    location: input.location.clone(),
                    description: input.description.clone(),
                };
                describe(&mut event, &portable.uid, &details, &self.stamp)?;
                write_date(&mut event, "DTSTART", &input.starts_at, input.all_day)?;
                write_date(&mut event, "DTEND", &input.ends_at, input.all_day)?;
                self.calendar.push_component(event);
                return Ok(());
            }
            PortableContent::Series(series, exceptions) => (series, exceptions),
        };
        let schedule = &series.schedule;
        self.zone(schedule)?;
        describe(&mut event, &portable.uid, &series.details, &self.stamp)?;
        times(&mut event, schedule)?;
        if let Some(rule) = &series.recurrence.rule {
            write_raw(&mut event, &format!("RRULE:{rule}"))?;
        }
        let removed = exceptions
            .iter()
            .filter(|exception| exception.replacement.is_none())
            .map(|exception| exception.position);
        let exdates: BTreeSet<_> = series
            .recurrence
            .exdates
            .iter()
            .copied()
            .chain(removed)
            .collect();
        for (name, dates) in [
            ("RDATE", series.recurrence.rdates.iter().copied().collect()),
            ("EXDATE", exdates),
        ] {
            for date in dates {
                write_raw(&mut event, &moment(name, schedule, date)?)?;
            }
        }
        self.calendar.push_component(event);
        for exception in exceptions {
            let Some(replacement) = &exception.replacement else {
                continue;
            };
            self.zone(&replacement.schedule)?;
            let mut event = IcalCst::empty("VEVENT");
            describe(&mut event, &portable.uid, &replacement.details, &self.stamp)?;
            write_raw(
                &mut event,
                &moment("RECURRENCE-ID", schedule, exception.position)?,
            )?;
            times(&mut event, &replacement.schedule)?;
            self.calendar.push_component(event);
        }
        Ok(())
    }

    fn copy(&mut self, ical: &str) -> Result<()> {
        let source = CalendarResource::parse(ical)?;
        for item in &source.0.items {
            let IcalItem::Component(component) = item else {
                continue;
            };
            let zone = property(component, "TZID")
                .ok()
                .flatten()
                .map(|line| line.raw_value_str().into_owned());
            if zone.is_some_and(|zone| !self.zones.insert(zone)) {
                continue;
            }
            self.calendar
                .push_component(component.as_ref().clone().into_static());
        }
        Ok(())
    }
}

pub fn export(
    name: &str,
    items: &[PortableItem],
    stamp: DateTime<Utc>,
) -> Result<(Vec<u8>, usize)> {
    let mut calendar = IcalCst::v2();
    calendar.push(IcalProp::text("PRODID", vec![], "-//dayctl//EN"));
    calendar.push(IcalProp::text("X-WR-CALNAME", vec![], name.to_owned()));
    let mut writer = Writer {
        calendar,
        zones: BTreeSet::new(),
        stamp: utc_value(stamp - TimeDelta::nanoseconds(stamp.timestamp_subsec_nanos().into()))?,
    };
    let mut skipped = 0;
    for item in items {
        let written = match item {
            PortableItem::Resource(ical) => writer.copy(ical),
            PortableItem::Event(portable) => writer.write(portable),
        };
        skipped += usize::from(written.is_err());
    }
    Ok((writer.calendar.to_bytes(), skipped))
}
