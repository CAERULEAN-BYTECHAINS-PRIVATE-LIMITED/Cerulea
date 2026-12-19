use cerulea_node::{command, logging, node_command};
use clap::Parser;

fn main() -> sc_cli::Result<()> {
    let entry = node_command::NodeCommand::parse();

    // Set RUST_LOG environment variable (but don't initialize logger)
    let _log_config = logging::init_cerulea_logging_config(entry.cerulea_log_only, entry.quiet);

    // Display startup information only if not in quiet mode
    if !entry.quiet {
        logging::display_startup_info(
            env!("CARGO_PKG_VERSION"),
            env!("CARGO_PKG_VERSION"),
            "Cerulea",
            "Node",
            None, // Peer ID will be set later in service startup
            None, // Network latency will be measured later
        );
    }

    command::run()
}
