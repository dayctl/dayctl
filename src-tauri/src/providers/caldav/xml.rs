use reqwest::Url;
use roxmltree::{Document, Node};

use super::{CalDavTransport, DavRequest, DavResponse, Depth};
use crate::providers::{ProviderError, SyncReason};

pub(super) const DAV: &str = "DAV:";
pub(super) const CALDAV: &str = "urn:ietf:params:xml:ns:caldav";
pub(super) const CALSERVER: &str = "http://calendarserver.org/ns/";
pub(super) const APPLE: &str = "http://apple.com/ns/ical/";

const NAMESPACES: &str = concat!(
    r#"xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" "#,
    r#"xmlns:cs="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/""#,
);

pub(super) struct Login<'a> {
    pub transport: &'a CalDavTransport,
    pub username: &'a str,
    pub password: &'a str,
}

impl Login<'_> {
    pub fn send(&self, url: &Url, request: DavRequest<'_>) -> Result<DavResponse, ProviderError> {
        self.transport
            .execute(url, self.username, self.password, request)
    }

    pub fn propfind(&self, url: &Url, depth: Depth, props: &str) -> Result<String, ProviderError> {
        let xml = format!("<d:propfind {NAMESPACES}><d:prop>{props}</d:prop></d:propfind>");

        multistatus(self.send(url, DavRequest::Propfind { depth, xml: &xml })?)
    }

    pub fn set_displayname(&self, url: &Url, name: &str) -> Result<(), ProviderError> {
        let xml = format!(
            "<d:propertyupdate {NAMESPACES}><d:set><d:prop><d:displayname>{}</d:displayname>\
             </d:prop></d:set></d:propertyupdate>",
            escape(name)
        );
        let response = self.send(url, DavRequest::Proppatch { xml: &xml })?;
        let status = response.status;
        let body = response.ensure_success()?.body;

        if status != 207 {
            return Ok(());
        }

        let body = String::from_utf8(body).map_err(|_| malformed())?;
        let document = parse(&body)?;
        let refused = document
            .descendants()
            .filter(|node| node.has_tag_name((DAV, "status")))
            .filter_map(|node| node.text())
            .any(|status| {
                !status
                    .split_whitespace()
                    .nth(1)
                    .is_some_and(|code| code.starts_with('2'))
            });

        if refused {
            return Err(ProviderError::new(
                crate::providers::ProviderErrorKind::Permission,
                SyncReason::PermissionDenied,
            ));
        }

        Ok(())
    }

    pub fn sync_collection(&self, url: &Url, token: &str) -> Result<String, ProviderError> {
        let xml = format!(
            "<d:sync-collection {NAMESPACES}><d:sync-token>{}</d:sync-token>\
             <d:sync-level>1</d:sync-level><d:prop><d:getetag/></d:prop></d:sync-collection>",
            escape(token)
        );

        multistatus(self.send(
            url,
            DavRequest::Report {
                depth: Depth::Zero,
                xml: &xml,
            },
        )?)
    }

    pub fn multiget(&self, url: &Url, hrefs: &[String]) -> Result<String, ProviderError> {
        let hrefs: String = hrefs
            .iter()
            .map(|href| format!("<d:href>{}</d:href>", escape(href)))
            .collect();
        let xml = format!(
            "<c:calendar-multiget {NAMESPACES}><d:prop><d:getetag/><c:calendar-data/></d:prop>\
             {hrefs}</c:calendar-multiget>"
        );

        multistatus(self.send(
            url,
            DavRequest::Report {
                depth: Depth::One,
                xml: &xml,
            },
        )?)
    }
}

fn multistatus(response: DavResponse) -> Result<String, ProviderError> {
    let response = response.ensure_success()?;

    if response.status != 207 {
        return Err(malformed());
    }

    String::from_utf8(response.body).map_err(|_| malformed())
}

pub(super) fn malformed() -> ProviderError {
    ProviderError::malformed(SyncReason::InvalidXml)
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

pub(super) struct Entry<'a, 'i> {
    pub href: String,
    pub status: Option<u16>,
    props: Vec<Node<'a, 'i>>,
}

impl<'a, 'i> Entry<'a, 'i> {
    pub fn prop(&self, namespace: &str, name: &str) -> Option<Node<'a, 'i>> {
        self.props
            .iter()
            .copied()
            .find(|node| node.has_tag_name((namespace, name)))
    }

    pub fn text(&self, namespace: &str, name: &str) -> Option<String> {
        let text: String = self
            .prop(namespace, name)?
            .descendants()
            .filter_map(|node| node.is_text().then(|| node.text()).flatten())
            .collect();

        (!text.trim().is_empty()).then(|| text.to_owned())
    }

    pub fn hrefs(&self, namespace: &str, name: &str) -> Vec<String> {
        self.prop(namespace, name)
            .into_iter()
            .flat_map(|node| node.children())
            .filter(|node| node.has_tag_name((DAV, "href")))
            .filter_map(|node| node.text())
            .map(|href| href.trim().to_owned())
            .collect()
    }
}

pub(super) fn parse(body: &str) -> Result<Document<'_>, ProviderError> {
    let document = Document::parse(body).map_err(|_| malformed())?;

    if !document.root_element().has_tag_name((DAV, "multistatus")) {
        return Err(malformed());
    }

    Ok(document)
}

pub(super) fn entries<'a, 'i>(
    document: &'a Document<'i>,
) -> Result<Vec<Entry<'a, 'i>>, ProviderError> {
    fn child<'a, 'i>(node: Node<'a, 'i>, name: &str) -> Option<Node<'a, 'i>> {
        node.children().find(|item| item.has_tag_name((DAV, name)))
    }
    let status = |node: Node<'_, '_>| {
        child(node, "status")
            .and_then(|status| status.text())
            .and_then(|status| status.split_whitespace().nth(1))
            .and_then(|code| code.parse::<u16>().ok())
    };

    document
        .root_element()
        .children()
        .filter(|node| node.has_tag_name((DAV, "response")))
        .map(|response| {
            let props = response
                .children()
                .filter(|node| node.has_tag_name((DAV, "propstat")))
                .filter(|node| status(*node).is_some_and(|code| (200..300).contains(&code)))
                .filter_map(|node| child(node, "prop"))
                .flat_map(|prop| prop.children().filter(Node::is_element))
                .collect();

            Ok(Entry {
                href: child(response, "href")
                    .and_then(|href| href.text())
                    .map(|href| href.trim().to_owned())
                    .ok_or_else(malformed)?,
                status: status(response),
                props,
            })
        })
        .collect()
}
