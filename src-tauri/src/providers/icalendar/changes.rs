use super::super::mutation::EventChange;
use super::invitation;
use super::series;
use super::writer;
use super::{CalendarResource, CodecError};
use chrono::{DateTime, Utc};

impl<'a> CalendarResource<'a> {
    pub fn edit_occurrence(
        &self,
        day: &str,
        viewer: chrono_tz::Tz,
        change: &EventChange,
        stamp: DateTime<Utc>,
    ) -> Result<Self, CodecError> {
        series::edit_occurrence(&self.0, day, viewer, change, stamp).map(Self)
    }

    pub fn remove_occurrence(
        &self,
        day: &str,
        viewer: chrono_tz::Tz,
        stamp: DateTime<Utc>,
    ) -> Result<Self, CodecError> {
        series::remove_occurrence(&self.0, day, viewer, stamp).map(Self)
    }

    pub fn edit_series(
        &self,
        viewer: chrono_tz::Tz,
        change: &EventChange,
        previous_starts_at: &str,
        rules: Option<&[String]>,
        stamp: DateTime<Utc>,
    ) -> Result<Self, CodecError> {
        series::edit_series(&self.0, viewer, change, previous_starts_at, rules, stamp).map(Self)
    }

    pub fn respond(
        &self,
        addresses: &[String],
        response: super::super::InvitationResponse,
        stamp: DateTime<Utc>,
    ) -> Result<Self, CodecError> {
        invitation::respond(&self.0, addresses, response, stamp).map(Self)
    }

    pub fn edit_event(
        &self,
        change: &EventChange,
        stamp: DateTime<Utc>,
    ) -> Result<Self, CodecError> {
        writer::edit_event(&self.0, change, stamp).map(Self)
    }
}
