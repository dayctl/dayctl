use ical_wire::tree::cst::{IcalCst, IcalItem};

pub(super) fn nested_too_deeply(raw: &str) -> bool {
    let unfolded = raw
        .replace("\r\n ", "")
        .replace("\r\n\t", "")
        .replace("\n ", "")
        .replace("\n\t", "");
    let mut depth = 0_usize;

    unfolded.split(['\r', '\n']).any(|line| {
        let name = line.split([':', ';']).next().unwrap_or_default().trim();
        if name.eq_ignore_ascii_case("BEGIN") {
            depth += 1;
        } else if name.eq_ignore_ascii_case("END") {
            depth = depth.saturating_sub(1);
        }
        depth > MAX_DEPTH
    })
}

pub(super) fn valid_envelope(tree: &IcalCst<'_>) -> bool {
    let (Some(begin), Some(end)) = (&tree.begin, &tree.end) else {
        return false;
    };

    begin.params.is_empty()
        && end.params.is_empty()
        && begin
            .raw_value_str()
            .eq_ignore_ascii_case(&end.raw_value_str())
        && tree.items.iter().all(|item| match item {
            IcalItem::Component(child) => valid_envelope(child),
            IcalItem::Prop(line) => {
                !line.name.get().eq_ignore_ascii_case("BEGIN")
                    && !line.name.get().eq_ignore_ascii_case("END")
            }
            IcalItem::Opaque(_) => false,
        })
}

pub(super) const MAX_DEPTH: usize = 8;
