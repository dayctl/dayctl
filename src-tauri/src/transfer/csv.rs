const FORMULA: [char; 6] = ['=', '+', '-', '@', '\t', '\r'];

pub fn parse(
    text: &str,
    limits: super::table::TableLimits,
) -> Result<Vec<Vec<String>>, super::Refusal> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let delimiter = delimiter(text);
    let mut rows = Vec::new();
    let mut row = Vec::new();
    let mut cell = String::new();
    let mut quoted = false;
    let mut characters = text.chars().peekable();
    while let Some(character) = characters.next() {
        match character {
            '"' if quoted && characters.peek() == Some(&'"') => {
                characters.next();
                cell.push('"');
            }
            '"' if quoted => quoted = false,
            '"' if cell.is_empty() => quoted = true,
            _ if quoted => cell.push(character),
            _ if character == delimiter => row.push(std::mem::take(&mut cell)),
            '\r' if characters.peek() == Some(&'\n') => (),
            '\n' | '\r' => {
                row.push(std::mem::take(&mut cell));
                limits.add(&mut rows, std::mem::take(&mut row))?;
            }
            _ => cell.push(character),
        }
    }
    if quoted {
        return Err(super::Refusal::Damaged);
    }
    if !cell.is_empty() || !row.is_empty() {
        row.push(cell);
        limits.add(&mut rows, row)?;
    }
    for cell in rows.iter_mut().flatten() {
        if let Some(rest) = cell.strip_prefix('\'')
            && rest.starts_with(FORMULA)
        {
            *cell = rest.to_owned();
        }
    }
    Ok(rows)
}

fn delimiter(text: &str) -> char {
    let mut quoted = false;
    let mut counts = [(',', 0), (';', 0), ('\t', 0)];
    for character in text.chars() {
        match character {
            '"' => quoted = !quoted,
            '\n' if !quoted => break,
            _ if quoted => (),
            _ => {
                for (candidate, count) in &mut counts {
                    *count += usize::from(*candidate == character);
                }
            }
        }
    }
    let [comma, rest @ ..] = counts;
    rest.into_iter()
        .fold(
            comma,
            |best, next| if next.1 > best.1 { next } else { best },
        )
        .0
}

pub fn write(rows: &[Vec<String>]) -> String {
    let mut text = String::from("\u{feff}");
    for row in rows {
        let cells: Vec<String> = row.iter().map(|cell| encode(cell)).collect();
        text.push_str(&cells.join(","));
        text.push_str("\r\n");
    }
    text
}

fn encode(cell: &str) -> String {
    let guard = if cell.starts_with(FORMULA) { "'" } else { "" };
    if guard.is_empty() && !cell.contains([',', '"', '\n', '\r', ';', '\t']) {
        return cell.to_owned();
    }
    format!("\"{guard}{}\"", cell.replace('"', "\"\""))
}
