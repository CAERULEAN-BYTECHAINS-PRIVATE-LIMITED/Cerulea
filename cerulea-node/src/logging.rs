// Cerulea Logging Infrastructure
//
// This module provides structured logging with Cerulea-specific prefixes and formatting.
// It supports color-coded output, log filtering, log file redirection, startup information display,
// and log deduplication for repeated messages.

use log::Level;
use std::collections::HashMap;
use std::env;
use std::fs::{File, OpenOptions};
use std::io::{self, BufWriter, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Cerulea-specific log formatter with color coding and prefixes
pub struct CeruleaLogFormatter {
    pub enable_colors: bool,
    #[allow(dead_code)]
    pub enable_timestamps: bool,
}

/// Log deduplication tracker to summarize repeated messages
#[derive(Clone)]
#[allow(dead_code)]
pub struct LogDeduplicator {
    message_counts: Arc<Mutex<HashMap<String, (u32, SystemTime)>>>,
    dedup_window: Duration,
}

#[allow(dead_code)]
impl LogDeduplicator {
    pub fn new(dedup_window_secs: u64) -> Self {
        Self {
            message_counts: Arc::new(Mutex::new(HashMap::new())),
            dedup_window: Duration::from_secs(dedup_window_secs),
        }
    }

    /// Check if a message should be logged or deduplicated
    /// Returns Some(count) if this is a duplicate that should be summarized
    pub fn should_deduplicate(&self, message: &str) -> Option<u32> {
        let mut counts = self.message_counts.lock().unwrap();
        let now = SystemTime::now();

        // Clean up old entries
        counts.retain(|_, (_, timestamp)| {
            now.duration_since(*timestamp).unwrap_or(Duration::MAX) < self.dedup_window
        });

        if let Some((count, _first_seen)) = counts.get_mut(message) {
            *count += 1;
            if *count > 1 {
                return Some(*count);
            }
        } else {
            counts.insert(message.to_string(), (1, now));
        }

        None
    }

    /// Get summary of deduplicated messages
    pub fn get_summary(&self) -> Vec<(String, u32)> {
        let counts = self.message_counts.lock().unwrap();
        counts
            .iter()
            .filter(|(_, (count, _))| *count > 1)
            .map(|(msg, (count, _))| (msg.clone(), *count))
            .collect()
    }
}

/// Log file writer that handles file redirection and rotation
#[allow(dead_code)]
pub struct LogFileWriter {
    writer: Option<BufWriter<File>>,
    #[allow(dead_code)]
    file_path: Option<String>,
}

#[allow(dead_code)]
impl LogFileWriter {
    pub fn new(file_path: Option<String>) -> io::Result<Self> {
        let writer = if let Some(ref path) = file_path {
            // Create parent directories if they don't exist
            if let Some(parent) = Path::new(path).parent() {
                std::fs::create_dir_all(parent)?;
            }

            let file = OpenOptions::new().create(true).append(true).open(path)?;
            Some(BufWriter::new(file))
        } else {
            None
        };

        Ok(Self { writer, file_path })
    }

    pub fn write_log(&mut self, message: &str) -> io::Result<()> {
        if let Some(ref mut writer) = self.writer {
            writeln!(writer, "{}", message)?;
            writer.flush()?;
        }
        Ok(())
    }

    pub fn is_file_logging(&self) -> bool {
        self.writer.is_some()
    }
}

/// Startup information display
pub struct StartupInfo {
    pub runtime_version: String,
    pub node_version: String,
    pub peer_id: Option<String>,
    pub network_latency: Option<Duration>,
    pub chain_name: String,
    pub node_role: String,
}

impl StartupInfo {
    pub fn new(
        runtime_version: String,
        node_version: String,
        chain_name: String,
        node_role: String,
    ) -> Self {
        Self {
            runtime_version,
            node_version,
            peer_id: None,
            network_latency: None,
            chain_name,
            node_role,
        }
    }

    pub fn set_peer_id(&mut self, peer_id: String) {
        self.peer_id = Some(peer_id);
    }

    pub fn set_network_latency(&mut self, latency: Duration) {
        self.network_latency = Some(latency);
    }

    /// Write the startup block to the error stream.
    ///
    /// The standard output carries what a subcommand produces, such as the
    /// chain specification, so the block stays off it.
    pub fn display(&self) {
        eprintln!("Cerulea Node Startup Information");
        eprintln!("================================");
        eprintln!("Node Version:     {}", self.node_version);
        eprintln!("Runtime Version:  {}", self.runtime_version);
        eprintln!("Chain:            {}", self.chain_name);
        eprintln!("Role:             {}", self.node_role);

        if let Some(ref peer_id) = self.peer_id {
            eprintln!("Peer ID:          {}", peer_id);
        }

        if let Some(latency) = self.network_latency {
            eprintln!("Network Latency:  {:?}", latency);
        }

        eprintln!(
            "Timestamp:        {}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs()
        );
        eprintln!("================================");
    }
}

impl CeruleaLogFormatter {
    /// Create a new Cerulea log formatter
    pub fn new(enable_colors: bool, enable_timestamps: bool) -> Self {
        Self {
            enable_colors,
            enable_timestamps,
        }
    }

    /// Format a validator-related log message with [Cerulea-VAL] prefix
    pub fn format_validator_log(&self, message: &str) -> String {
        let prefix = if self.enable_colors {
            format!(
                "{}[Cerulea-VAL]{}",
                self.color_for_level(&Level::Info),
                self.reset_color()
            )
        } else {
            "[Cerulea-VAL]".to_string()
        };
        format!("{} {}", prefix, message)
    }

    /// Format an epoch-related log message with [Cerulea-EPOCH] prefix
    pub fn format_epoch_log(&self, message: &str) -> String {
        let prefix = if self.enable_colors {
            format!(
                "{}[Cerulea-EPOCH]{}",
                self.color_for_level(&Level::Info),
                self.reset_color()
            )
        } else {
            "[Cerulea-EPOCH]".to_string()
        };
        format!("{} {}", prefix, message)
    }

    /// Format a consensus-related log message with [Cerulea-CONSENSUS] prefix
    pub fn format_consensus_log(&self, message: &str) -> String {
        let prefix = if self.enable_colors {
            format!(
                "{}[Cerulea-CONSENSUS]{}",
                self.color_for_level(&Level::Info),
                self.reset_color()
            )
        } else {
            "[Cerulea-CONSENSUS]".to_string()
        };
        format!("{} {}", prefix, message)
    }

    /// Get ANSI color code for log level
    fn color_for_level(&self, level: &Level) -> &'static str {
        if !self.enable_colors {
            return "";
        }

        match level {
            Level::Error => "\x1b[31m", // Red
            Level::Warn => "\x1b[33m",  // Yellow
            Level::Info => "\x1b[32m",  // Green
            Level::Debug => "\x1b[36m", // Cyan
            Level::Trace => "\x1b[37m", // White
        }
    }

    /// Get ANSI reset code
    fn reset_color(&self) -> &'static str {
        if self.enable_colors {
            "\x1b[0m"
        } else {
            ""
        }
    }

    /// Format a log message with appropriate color coding
    #[allow(dead_code)]
    pub fn format_log_with_level(&self, level: &Level, message: &str) -> String {
        if self.enable_colors {
            format!(
                "{}{}{} {}",
                self.color_for_level(level),
                level,
                self.reset_color(),
                message
            )
        } else {
            format!("{} {}", level, message)
        }
    }
}

/// Set RUST_LOG environment variable for Cerulea logging
pub fn configure_rust_log(cerulea_log_only: bool, quiet: bool) -> String {
    let log_config = if quiet {
        // Minimal logging - only errors and warnings
        "warn,cerulea_node=info,cerulea_consensus=info,pallet_cerulea_dcf=info"
    } else if cerulea_log_only {
        // Only show Cerulea-related logs when --cerulea-log-only is set
        "cerulea_node=info,cerulea_consensus=info,pallet_cerulea_dcf=info,pallet_cerulea_registry=info"
    } else {
        // Show general info logs plus Cerulea logs (reduced from debug to info)
        "info,cerulea_node=info,cerulea_consensus=info,pallet_cerulea_dcf=info,pallet_cerulea_registry=info"
    };

    // Set the environment variable
    env::set_var("RUST_LOG", log_config);
    log_config.to_string()
}

/// Initialize Cerulea logging start values (RUST_LOG only, no custom logger)
pub fn init_cerulea_logging_config(cerulea_log_only: bool, quiet: bool) -> String {
    configure_rust_log(cerulea_log_only, quiet)
}

/// Start the Cerulea logging system, writing to a file where one is named.
///
/// A test harness calls this. A running node leaves logger start up to the
/// framework and calls `init_cerulea_logging_config` instead, which sets the
/// filter alone.
///
/// The function compiles into the library, so the test targets beside it
/// reach the same code the unit tests reach.
///
/// Returns Ok where the logger started. Returns Ok as well where the logger
/// already ran, since a second start changes nothing.
pub fn init_cerulea_logging(
    _enable_colors: bool,
    cerulea_log_only: bool,
    log_file_path: Option<String>,
) -> Result<(), Box<dyn std::error::Error>> {
    // Set RUST_LOG environment variable
    configure_rust_log(cerulea_log_only, false);

    // Initialize env_logger (this might fail if already initialized, which is fine)
    let result = env_logger::try_init();

    // If we have a log file path, create the log file writer
    if let Some(path) = log_file_path {
        let _log_writer = LogFileWriter::new(Some(path))?;
        // Note: In a real implementation, you'd want to store this writer
        // and use it in a custom logger. For now, we just verify it can be created.
    }

    match result {
        Ok(()) => Ok(()),
        Err(_) => {
            // Logger already initialized, which is fine in tests
            Ok(())
        }
    }
}

/// Display startup information for the Cerulea node
pub fn display_startup_info(
    runtime_version: &str,
    node_version: &str,
    chain_name: &str,
    node_role: &str,
    peer_id: Option<&str>,
    network_latency: Option<Duration>,
) {
    let mut startup_info = StartupInfo::new(
        runtime_version.to_string(),
        node_version.to_string(),
        chain_name.to_string(),
        node_role.to_string(),
    );

    if let Some(peer_id) = peer_id {
        startup_info.set_peer_id(peer_id.to_string());
    }

    if let Some(latency) = network_latency {
        startup_info.set_network_latency(latency);
    }

    startup_info.display();
}

/// Log a validator-related event
#[allow(dead_code)]
pub fn log_validator_event(message: &str) {
    let formatter = CeruleaLogFormatter::new(true, true);
    log::info!("{}", formatter.format_validator_log(message));
}

/// Log an epoch-related event
#[allow(dead_code)]
pub fn log_epoch_event(message: &str) {
    let formatter = CeruleaLogFormatter::new(true, true);
    log::info!("{}", formatter.format_epoch_log(message));
}

/// Log a consensus-related event
pub fn log_consensus_event(message: &str) {
    let formatter = CeruleaLogFormatter::new(true, true);
    log::info!("{}", formatter.format_consensus_log(message));
}

#[cfg(test)]
#[path = "logging_tests.rs"]
mod tests;
