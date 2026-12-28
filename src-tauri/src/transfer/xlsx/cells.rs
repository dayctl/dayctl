use super::super::Refusal;
use super::{named, xml};
use chrono::{NaiveDate, TimeDelta};
use std::collections::HashMap;

pub(super) fn is_date_format(code: &str) -> bool {
    let mut quoted = false;
    let mut bracketed = false;
    code.to_ascii_lowercase()
        .chars()
        .any(|character| match character {
            '"' => {
                quoted = !quoted;
                false
            }
            '[' => {
                bracketed = true;
                false
            }
            ']' => {
                bracketed = false;
                false
            }
            'y' | 'd' | 'h' | 's' => !quoted && !bracketed,
            _ => false,
        })
}

pub(super) fn date_styles(styles: &str) -> Result<Vec<bool>, Refusal> {
    let document = xml(styles)?;
    let custom: HashMap<&str, bool> = named(document.root(), "numFmt")
        .filter_map(|format| {
            Some((
                format.attribute("numFmtId")?,
                is_date_format(format.attribute("formatCode")?),
            ))
        })
        .collect();
    Ok(named(document.root(), "cellXfs")
        .next()
        .into_iter()
        .flat_map(|formats| named(formats, "xf"))
        .map(|format| {
            let id = format.attribute("numFmtId").unwrap_or("0");
            custom
                .get(id)
                .copied()
                .unwrap_or_else(|| matches!(id.parse::<u32>(), Ok(14..=22 | 45..=47)))
        })
        .collect())
}

pub(super) fn moment(serial: f64, since_1904: bool) -> Option<String> {
    if !(0.0..3_000_000.0).contains(&serial) {
        return None;
    }
    let seconds = (serial * 86_400.0).round() as i64;
    if serial < 1.0 {
        let time = NaiveDate::default().and_time(Default::default()) + TimeDelta::seconds(seconds);
        return Some(time.format("%H:%M:%S").to_string());
    }
    let base = if since_1904 {
        NaiveDate::from_ymd_opt(1904, 1, 1)?
    } else {
        NaiveDate::from_ymd_opt(1899, 12, 30)?
    };
    let moment = base.and_time(Default::default()) + TimeDelta::seconds(seconds);
    let format = if seconds % 86_400 == 0 {
        "%Y-%m-%d"
    } else {
        "%Y-%m-%d %H:%M:%S"
    };
    Some(moment.format(format).to_string())
}

pub(super) fn column(reference: &str) -> Option<usize> {
    let letters = reference
        .bytes()
        .take_while(u8::is_ascii_alphabetic)
        .try_fold(0_usize, |total, letter| {
            total
                .checked_mul(26)?
                .checked_add(usize::from(letter.to_ascii_uppercase() - b'A') + 1)
        })?;
    letters.checked_sub(1)
}
