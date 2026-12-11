pub mod commands;
pub mod model;
pub mod range;
mod range_request;
pub mod repository;
#[cfg_attr(not(test), allow(dead_code))]
pub mod series;
mod series_request;
mod series_rows;
pub mod validation;

#[cfg(test)]
mod range_tests;
#[cfg(test)]
mod series_create_tests;
#[cfg(test)]
mod series_tests;
#[cfg(test)]
mod tests;
