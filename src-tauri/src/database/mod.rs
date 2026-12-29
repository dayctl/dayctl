mod backup;
mod connection;
mod diagnostics;
mod error;
pub mod migrations;
mod schema;

#[cfg(test)]
pub(crate) mod tests;

pub use connection::Database;
pub use error::{Error, MutationKind, Result};
