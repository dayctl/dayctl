use std::io::Write;

use zip::write::{SimpleFileOptions, ZipWriter};

use super::*;

fn book(sheet: &str, extra: &[(&str, &str)]) -> Vec<u8> {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    let relation = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    let workbook = format!(
        "<workbook xmlns:r=\"{relation}\"><sheets><sheet name=\"One\" r:id=\"rId7\"/></sheets></workbook>"
    );
    let mut files = vec![
        ("xl/workbook.xml", workbook.as_str()),
        (
            "xl/_rels/workbook.xml.rels",
            "<Relationships><Relationship Id=\"rId7\" Target=\"worksheets/data.xml\"/></Relationships>",
        ),
        ("xl/worksheets/data.xml", sheet),
    ];
    files.extend_from_slice(extra);
    for (name, text) in files {
        writer
            .start_file(name, SimpleFileOptions::default())
            .unwrap();
        writer.write_all(text.as_bytes()).unwrap();
    }
    writer.finish().unwrap().into_inner()
}

#[test]
fn a_workbook_yields_text_dates_and_gaps() {
    let sheet = "<worksheet><sheetData>\
            <row><c r=\"A1\" t=\"s\"><v>0</v></c><c r=\"C1\" t=\"inlineStr\"><is><t>Start</t></is></c></row>\
            <row><c r=\"A2\" t=\"str\"><v>Lunch</v></c><c r=\"C2\" s=\"1\"><v>46373.5</v></c>\
            <c r=\"D2\" s=\"2\"><v>0.75</v></c><c r=\"E2\"><v>12</v></c></row></sheetData></worksheet>";
    let extra = [
        (
            "xl/sharedStrings.xml",
            "<sst><si><r><t>Ti</t></r><r><t>tle</t></r><rPh><t>x</t></rPh></si></sst>",
        ),
        (
            "xl/styles.xml",
            "<styleSheet><numFmts><numFmt numFmtId=\"164\" formatCode=\"h:mm\"/></numFmts>\
                 <cellXfs><xf numFmtId=\"0\"/><xf numFmtId=\"22\"/><xf numFmtId=\"164\"/></cellXfs></styleSheet>",
        ),
    ];
    let rows = parse(&book(sheet, &extra), TableLimits::default()).unwrap();
    assert_eq!(rows[0], ["Title", "", "Start"]);
    assert_eq!(
        rows[1],
        ["Lunch", "", "2026-12-17 12:00:00", "18:00:00", "12"]
    );
}

#[test]
fn oversized_and_foreign_archives_are_refused() {
    let limits = TableLimits::default();
    assert_eq!(parse(b"PK nothing", limits), Err(Refusal::Damaged));
    let entity = "<!DOCTYPE x [<!ENTITY a \"b\">]><worksheet/>";
    assert_eq!(parse(&book(entity, &[]), limits), Err(Refusal::Damaged));
    let bomb = " ".repeat(MAX_UNPACKED_BYTES as usize + 1);
    let bomb = book("<worksheet/>", &[("xl/sharedStrings.xml", &bomb)]);
    assert!(bomb.len() < 1024 * 1024);
    assert_eq!(parse(&bomb, limits), Err(Refusal::TooLarge));
    let wide = "<worksheet><row><c r=\"ZZZZ1\"><v>1</v></c></row></worksheet>";
    assert_eq!(parse(&book(wide, &[]), limits), Err(Refusal::TooLarge));
}
