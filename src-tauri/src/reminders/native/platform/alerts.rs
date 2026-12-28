use super::super::super::alert::Alert;
use super::{ANSWER_WITHIN, CATEGORY, center};
use block2::RcBlock;
use chrono::{DateTime, Datelike, Timelike, Utc};
use objc2::rc::{Retained, autoreleasepool};
use objc2_foundation::{NSArray, NSDateComponents, NSError, NSString, NSTimeZone};
use objc2_user_notifications::{
    UNCalendarNotificationTrigger, UNMutableNotificationContent, UNNotificationRequest,
    UNNotificationSound, UNNotificationTrigger,
};
use std::collections::HashSet;
use std::sync::mpsc;
use std::time::Instant;

pub(super) fn trigger(at: DateTime<Utc>) -> Retained<UNCalendarNotificationTrigger> {
    let components = NSDateComponents::new();

    components.setTimeZone(Some(&NSTimeZone::timeZoneForSecondsFromGMT(0)));
    components.setYear(at.year() as isize);
    components.setMonth(at.month() as isize);
    components.setDay(at.day() as isize);
    components.setHour(at.hour() as isize);
    components.setMinute(at.minute() as isize);
    components.setSecond(at.second() as isize);
    UNCalendarNotificationTrigger::triggerWithDateMatchingComponents_repeats(&components, false)
}

pub fn present(alerts: &[Alert]) -> Vec<String> {
    let (sender, receiver) = mpsc::channel();

    autoreleasepool(|_| {
        let Some(center) = center() else {
            return;
        };

        for alert in alerts {
            let content = UNMutableNotificationContent::new();
            content.setTitle(&NSString::from_str(&alert.title));
            content.setBody(&NSString::from_str(&alert.body));
            content.setCategoryIdentifier(&NSString::from_str(CATEGORY));
            if alert.sound {
                content.setSound(Some(&UNNotificationSound::defaultSound()));
            }
            let trigger = alert.at.map(trigger);
            let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
                &NSString::from_str(&alert.id),
                &content,
                trigger
                    .as_deref()
                    .map(|trigger| -> &UNNotificationTrigger { trigger }),
            );
            let sender = sender.clone();
            let id = alert.id.clone();
            let completion = RcBlock::new(move |error: *mut NSError| {
                if error.is_null() {
                    let _ = sender.send(id.clone());
                }
            });

            center.addNotificationRequest_withCompletionHandler(&request, Some(&completion));
        }
    });
    drop(sender);

    let deadline = Instant::now() + ANSWER_WITHIN;
    let mut accepted = HashSet::new();

    while let Ok(id) = receiver.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
        accepted.insert(id);
    }
    let rejected: Vec<_> = alerts
        .iter()
        .map(|alert| alert.id.clone())
        .filter(|id| !accepted.contains(id))
        .collect();

    if !rejected.is_empty() {
        eprintln!(
            "[dayctl] the system did not accept {} of {} notifications",
            rejected.len(),
            alerts.len()
        );
    }
    rejected
}

pub fn withdraw(ids: &[String]) {
    autoreleasepool(|_| {
        let Some(center) = center() else {
            return;
        };
        let ids: Vec<_> = ids.iter().map(|id| NSString::from_str(id)).collect();
        let ids = NSArray::from_retained_slice(&ids);

        center.removePendingNotificationRequestsWithIdentifiers(&ids);
        center.removeDeliveredNotificationsWithIdentifiers(&ids);
    });
}
