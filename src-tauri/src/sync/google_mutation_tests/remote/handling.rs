use super::Remote;
use serde_json::{Map, Value, json};
use tiny_http::Method;

impl Remote {
    pub(super) fn change_after_instances(&mut self, series: &str) {
        let count = self.instance_reads.entry(series.to_owned()).or_default();
        *count += 1;
        let Some((watched, after, event_id, patch)) = self.after_instances.take() else {
            return;
        };
        if watched != series || *count < after {
            self.after_instances = Some((watched, after, event_id, patch));
            return;
        }
        let Some(mut event) = self.events.get(&event_id).cloned() else {
            return;
        };
        merge(&mut event, &patch);
        self.store(&event_id, event);
    }

    pub(super) fn handle(
        &mut self,
        method: &Method,
        id: Option<&str>,
        if_match: Option<&str>,
        body: &str,
    ) -> (u16, Value) {
        self.requests.push(method.to_string());
        let missing = (404, json!({}));
        if let Some(status) = self.refuse.filter(|_| *method != Method::Get) {
            return (status, json!({}));
        }
        match (method, id) {
            (Method::Get, None) => (
                200,
                json!({"items": self.events.values()
                    .filter(|event| event.get("recurrence").is_none())
                    .collect::<Vec<_>>(), "nextSyncToken": "next"}),
            ),
            (Method::Get, Some(id)) if id.ends_with("/instances") => {
                let series = id.trim_end_matches("/instances");
                (
                    200,
                    json!({"items": self.events.values()
                        .filter(|event| event["recurringEventId"] == series)
                        .collect::<Vec<_>>()}),
                )
            }
            (Method::Get, Some(id)) => self
                .events
                .get(id)
                .map_or(missing, |event| (200, event.clone())),
            (Method::Post, None) => {
                let mut event: Value = serde_json::from_str(body).unwrap();
                let id = event["id"].as_str().unwrap().to_owned();
                strip_nulls(event.as_object_mut().unwrap());
                if self.events.contains_key(&id) {
                    return (409, json!({}));
                }
                self.expand(&id, &event);
                self.store(&id, event)
            }
            (Method::Patch, Some(id)) => {
                let Some(mut event) = self.events.get(id).cloned() else {
                    return missing;
                };
                if if_match.is_some_and(|etag| event["etag"] != etag) {
                    return (412, json!({}));
                }
                merge(&mut event, &serde_json::from_str(body).unwrap());
                self.store(id, event)
            }
            (Method::Delete, Some(id)) => {
                let Some(event) = self.events.get(id) else {
                    return missing;
                };
                if if_match.is_some_and(|etag| event["etag"] != etag) {
                    return (412, json!({}));
                }

                let listed = event["recurringEventId"]
                    .as_str()
                    .is_some_and(|master| self.events.contains_key(master));
                if listed && let Some(event) = self.events.get_mut(id) {
                    event["status"] = json!("cancelled");
                    return (200, json!({}));
                }
                self.events.remove(id);

                self.events
                    .retain(|_, event| event["recurringEventId"] != id);
                (200, json!({}))
            }
            _ => missing,
        }
    }

    pub(super) fn change_after_read(&mut self, read: Option<&str>) {
        let Some((id, patch)) = self.after_read.take() else {
            return;
        };
        if read != Some(id.as_str()) {
            self.after_read = Some((id, patch));
            return;
        }
        let mut event = self.events[&id].clone();
        merge(&mut event, &patch);
        self.store(&id, event);
    }

    fn expand(&mut self, id: &str, master: &Value) {
        let Some(lines) = master["recurrence"].as_array() else {
            return;
        };
        let rule = lines[0].as_str().unwrap();
        let count = rule
            .split(';')
            .find_map(|part| part.strip_prefix("COUNT="))
            .and_then(|count| count.parse::<i64>().ok());
        let (Some(count), Some(start)) = (count, master["start"]["dateTime"].as_str()) else {
            return;
        };
        let step = if rule.contains("WEEKLY") { 7 } else { 1 };
        let parse = |text: &str| chrono::DateTime::parse_from_rfc3339(text).unwrap().to_utc();
        let start = parse(start);
        let length = parse(master["end"]["dateTime"].as_str().unwrap()) - start;
        for index in 0..count {
            let at = start + chrono::Duration::days(index * step);
            let text = |at: chrono::DateTime<chrono::Utc>| {
                at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
            };
            let mut instance = master.clone();
            let object = instance.as_object_mut().unwrap();
            object.remove("recurrence");
            let instance_id = format!("{id}_{}", at.format("%Y%m%dT%H%M%SZ"));
            object.insert("id".into(), instance_id.clone().into());
            object.insert("recurringEventId".into(), id.into());
            object.insert("originalStartTime".into(), json!({"dateTime": text(at)}));
            object.insert("start".into(), json!({"dateTime": text(at)}));
            object.insert("end".into(), json!({"dateTime": text(at + length)}));
            self.store(&instance_id, instance);
        }
    }

    pub(super) fn store(&mut self, id: &str, mut event: Value) -> (u16, Value) {
        for side in ["start", "end"] {
            if event[side].get("date").is_some() == event[side].get("dateTime").is_some() {
                return (400, json!({}));
            }
        }
        self.revision += 1;
        event["etag"] = json!(format!("\"{}\"", self.revision));
        event["status"] = json!("confirmed");
        self.events.insert(id.to_owned(), event.clone());
        (200, event)
    }
}

pub fn merge(target: &mut Value, patch: &Value) {
    let (Some(target), Some(patch)) = (target.as_object_mut(), patch.as_object()) else {
        return;
    };
    for (key, value) in patch {
        if value.is_null() {
            target.remove(key);
        } else if value.is_object() && target.get(key).is_some_and(Value::is_object) {
            merge(target.get_mut(key).unwrap(), value);
        } else {
            target.insert(key.clone(), value.clone());
        }
    }
}

pub fn strip_nulls(object: &mut Map<String, Value>) {
    object.retain(|_, value| !value.is_null());
    for value in object.values_mut() {
        if let Some(object) = value.as_object_mut() {
            strip_nulls(object);
        }
    }
}
