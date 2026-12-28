use super::super::super::collection::{now, same_content, split_id, unsupported, viewer};
use super::super::CalDavProvider;
use super::{editable, save, stale};
use crate::providers::icalendar::CalendarResource;
use crate::providers::{
    CalendarProvider, InvitationReply, ProviderCredential, ProviderError, ProviderEvent,
    SeriesOperation, SeriesScope,
};

impl CalDavProvider {
    pub(crate) fn answer(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        invitation: &ProviderEvent,
        reply: &InvitationReply,
    ) -> Result<(), ProviderError> {
        let collection = self.collection(credential, calendar_id)?;
        let id = split_id(&invitation.provider_event_id).0;
        let (ical, etag) = self.current(&collection, id)?;

        if invitation.etag.as_deref() != Some(&etag) {
            return Err(stale());
        }

        let resource = CalendarResource::parse(&ical).map_err(|_| unsupported())?;

        save(
            &collection,
            id,
            resource.respond(&reply.addresses, reply.response, now()),
            &etag,
        )
    }

    pub(crate) fn change_recurring(
        &self,
        credential: &mut ProviderCredential,
        operation: SeriesOperation<'_>,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        if operation.series.scope != SeriesScope::Series {
            return Err(unsupported());
        }

        let (name, _) = split_id(operation.instance_id);

        let Some(change) = operation.change else {
            self.delete_event(credential, operation.calendar_id, name, operation.if_match)?;
            return Ok(None);
        };
        let collection = self.collection(credential, operation.calendar_id)?;
        let (ical, etag) = self.current(&collection, name)?;

        if etag != operation.if_match {
            return collection
                .inspect(operation.instance_id)?
                .filter(|found| {
                    found
                        .event
                        .as_ref()
                        .is_some_and(|content| same_content(content, &change.event))
                })
                .map(Some)
                .ok_or_else(stale);
        }

        let edited = editable(&ical)?.edit_series(
            viewer(),
            change,
            &operation.series.previous_starts_at,
            operation.series.rules.as_deref(),
            now(),
        );
        save(&collection, name, edited, &etag)?;
        collection.inspect(operation.instance_id)
    }
}
