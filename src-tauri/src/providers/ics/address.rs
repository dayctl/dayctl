use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Reach {
    Public,
    Private,
    Forbidden,
}

pub fn reach(address: IpAddr) -> Reach {
    match address {
        IpAddr::V4(address) => v4(address),
        IpAddr::V6(address) => v6(address),
    }
}

fn v4(address: Ipv4Addr) -> Reach {
    let [first, second, third, _] = address.octets();
    if address.is_loopback()
        || address.is_link_local()
        || address.is_multicast()
        || address.is_broadcast()
        || first == 0
        || first >= 240
    {
        Reach::Forbidden
    } else if address.is_private()
        || (first == 100 && (64..128).contains(&second))
        || (first == 198 && matches!(second, 18 | 19))
        || (first == 192 && second == 0 && matches!(third, 0 | 2))
        || (first == 198 && second == 51 && third == 100)
        || (first == 203 && second == 0 && third == 113)
    {
        Reach::Private
    } else {
        Reach::Public
    }
}

fn v6(address: Ipv6Addr) -> Reach {
    let segments = address.segments();
    let embedded = |high: u16, low: u16| {
        let ([a, b], [c, d]) = (high.to_be_bytes(), low.to_be_bytes());
        v4(Ipv4Addr::new(a, b, c, d))
    };
    match segments {
        [0, 0, 0, 0, 0, 0xffff, high, low] | [0x64, 0xff9b, 0, 0, 0, 0, high, low] => {
            embedded(high, low)
        }
        [0x2002, high, low, ..] => embedded(high, low),
        [0, 0, 0, 0, 0, 0, _, _] | [0x2001, 0, ..] => Reach::Forbidden,
        [first, ..] if first & 0xffc0 == 0xfe80 || first >= 0xff00 => Reach::Forbidden,
        [first, ..] if first & 0xe000 == 0x2000 && !(first == 0x2001 && segments[1] == 0xdb8) => {
            Reach::Public
        }
        _ => Reach::Private,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_global_addresses_are_public() {
        for (address, expected) in [
            ("93.184.216.34", Reach::Public),
            ("2606:4700::1111", Reach::Public),
            ("64:ff9b::5db8:d822", Reach::Public),
            ("10.0.0.5", Reach::Private),
            ("172.20.1.1", Reach::Private),
            ("192.168.1.10", Reach::Private),
            ("100.100.1.1", Reach::Private),
            ("fd00::1", Reach::Private),
            ("::ffff:192.168.1.10", Reach::Private),
            ("64:ff9b::a00:5", Reach::Private),
            ("127.0.0.1", Reach::Forbidden),
            ("0.0.0.0", Reach::Forbidden),
            ("169.254.169.254", Reach::Forbidden),
            ("255.255.255.255", Reach::Forbidden),
            ("224.0.0.1", Reach::Forbidden),
            ("::1", Reach::Forbidden),
            ("::", Reach::Forbidden),
            ("::ffff:127.0.0.1", Reach::Forbidden),
            ("2002:7f00:1::", Reach::Forbidden),
            ("fe80::1", Reach::Forbidden),
            ("ff02::1", Reach::Forbidden),
        ] {
            assert_eq!(reach(address.parse().unwrap()), expected, "{address}");
        }
    }
}
