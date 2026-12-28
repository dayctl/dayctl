mod cells;
use cells::{column, date_styles, moment};

use std::io::{Cursor, Read};

use roxmltree::{Document, Node, ParsingOptions};
use zip::ZipArchive;

use super::Refusal;
use super::table::TableLimits;

const MAX_ENTRIES: usize = 2_000;
const MAX_UNPACKED_BYTES: u64 = 48 * 1024 * 1024;
const MAX_NODES: u32 = 4_000_000;

struct Workbook<'a> {
    archive: ZipArchive<Cursor<&'a [u8]>>,
    remaining: u64,
}

impl Workbook<'_> {
    fn read(&mut self, name: &str) -> Result<Option<String>, Refusal> {
        let Ok(entry) = self.archive.by_name(name) else {
            return Ok(None);
        };
        let mut text = Vec::new();
        entry
            .take(self.remaining + 1)
            .read_to_end(&mut text)
            .map_err(|_| Refusal::Damaged)?;
        self.remaining = self
            .remaining
            .checked_sub(text.len() as u64)
            .ok_or(Refusal::TooLarge)?;
        String::from_utf8(text)
            .map(Some)
            .map_err(|_| Refusal::Damaged)
    }
}

fn xml(text: &str) -> Result<Document<'_>, Refusal> {
    let options = ParsingOptions {
        allow_dtd: false,
        nodes_limit: MAX_NODES,
        ..ParsingOptions::default()
    };
    Document::parse_with_options(text, options).map_err(|_| Refusal::Damaged)
}

fn named<'a, 'i>(
    parent: Node<'a, 'i>,
    name: &'static str,
) -> impl Iterator<Item = Node<'a, 'i>> + use<'a, 'i> {
    parent
        .descendants()
        .filter(move |node| node.is_element() && node.tag_name().name() == name)
}

fn text_of(node: Node<'_, '_>) -> String {
    named(node, "t")
        .filter(|part| {
            !part
                .ancestors()
                .any(|parent| parent.tag_name().name() == "rPh")
        })
        .filter_map(|part| part.text())
        .collect()
}

fn first_sheet(workbook: &mut Workbook<'_>) -> Result<(String, bool), Refusal> {
    let book = workbook.read("xl/workbook.xml")?.ok_or(Refusal::Damaged)?;
    let book = xml(&book)?;
    let since_1904 = named(book.root(), "workbookPr")
        .any(|settings| matches!(settings.attribute("date1904"), Some("1" | "true")));
    let id = named(book.root(), "sheet")
        .next()
        .and_then(|sheet| {
            sheet
                .attributes()
                .find(|attribute| attribute.name() == "id" && attribute.namespace().is_some())
                .map(|attribute| attribute.value().to_owned())
        })
        .ok_or(Refusal::Damaged)?;
    let relations = workbook
        .read("xl/_rels/workbook.xml.rels")?
        .ok_or(Refusal::Damaged)?;
    let relations = xml(&relations)?;
    let target = named(relations.root(), "Relationship")
        .find(|relation| relation.attribute("Id") == Some(id.as_str()))
        .and_then(|relation| relation.attribute("Target"))
        .ok_or(Refusal::Damaged)?;
    let path = match target.strip_prefix('/') {
        Some(absolute) => absolute.to_owned(),
        None => format!("xl/{target}"),
    };
    Ok((path, since_1904))
}

pub fn parse(bytes: &[u8], limits: TableLimits) -> Result<Vec<Vec<String>>, Refusal> {
    let archive = ZipArchive::new(Cursor::new(bytes)).map_err(|_| Refusal::Damaged)?;
    if archive.len() > MAX_ENTRIES {
        return Err(Refusal::TooLarge);
    }
    let mut workbook = Workbook {
        archive,
        remaining: MAX_UNPACKED_BYTES,
    };
    let (path, since_1904) = first_sheet(&mut workbook)?;
    let strings = match workbook.read("xl/sharedStrings.xml")? {
        Some(text) => named(xml(&text)?.root(), "si").map(text_of).collect(),
        None => Vec::new(),
    };
    let dates = match workbook.read("xl/styles.xml")? {
        Some(text) => date_styles(&text)?,
        None => Vec::new(),
    };
    let sheet = workbook.read(&path)?.ok_or(Refusal::Damaged)?;
    let sheet = xml(&sheet)?;
    let mut rows = Vec::new();
    for row in named(sheet.root(), "row") {
        let mut cells: Vec<String> = Vec::new();
        for cell in row.children().filter(|node| node.tag_name().name() == "c") {
            let index = cell
                .attribute("r")
                .map_or(Some(cells.len()), column)
                .ok_or(Refusal::Damaged)?;
            if index >= limits.columns {
                return Err(Refusal::TooLarge);
            }
            let value = named(cell, "v")
                .next()
                .and_then(|value| value.text())
                .unwrap_or_default();
            let text = match cell.attribute("t") {
                Some("s") => value
                    .parse::<usize>()
                    .ok()
                    .and_then(|index| strings.get(index).cloned())
                    .ok_or(Refusal::Damaged)?,
                Some("inlineStr") => text_of(cell),
                Some("b") => if value == "1" { "true" } else { "false" }.to_owned(),
                Some("str" | "d") => value.to_owned(),
                Some("e") => String::new(),
                _ => {
                    let dated = cell
                        .attribute("s")
                        .and_then(|style| style.parse::<usize>().ok())
                        .and_then(|style| dates.get(style).copied())
                        .unwrap_or(false);
                    value
                        .parse::<f64>()
                        .ok()
                        .filter(|_| dated)
                        .and_then(|serial| moment(serial, since_1904))
                        .unwrap_or_else(|| value.to_owned())
                }
            };
            if cells.len() <= index {
                cells.resize(index + 1, String::new());
            }
            cells[index] = text;
        }
        limits.add(&mut rows, cells)?;
    }
    Ok(rows)
}

#[cfg(test)]
mod tests;
