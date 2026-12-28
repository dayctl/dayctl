use super::super::DavResponse;
use super::DAV;
use crate::providers::{ProviderError, SyncReason};
use roxmltree::{Document, Node};

pub struct Entry<'a, 'i> {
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

pub fn parse(body: &str) -> Result<Document<'_>, ProviderError> {
    let document = Document::parse(body).map_err(|_| malformed())?;

    if !document.root_element().has_tag_name((DAV, "multistatus")) {
        return Err(malformed());
    }

    Ok(document)
}

pub fn entries<'a, 'i>(document: &'a Document<'i>) -> Result<Vec<Entry<'a, 'i>>, ProviderError> {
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

pub(super) fn multistatus(response: DavResponse) -> Result<String, ProviderError> {
    let response = response.ensure_success()?;

    if response.status != 207 {
        return Err(malformed());
    }

    String::from_utf8(response.body).map_err(|_| malformed())
}

pub fn malformed() -> ProviderError {
    ProviderError::malformed(SyncReason::InvalidXml)
}
