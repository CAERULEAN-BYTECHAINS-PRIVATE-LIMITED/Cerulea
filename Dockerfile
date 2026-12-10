FROM rust:1.85-bookworm AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    clang libclang-dev llvm protobuf-compiler pkg-config libssl-dev \
    && rm -rf /var/lib/apt/lists/*
RUN rustup target add wasm32-unknown-unknown && rustup component add rust-src

WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY .cargo/config.toml .cargo/config.toml
COPY cerulea-primitives cerulea-primitives
COPY cerulea-blueprint  cerulea-blueprint
COPY cerulea-platform-api cerulea-platform-api
COPY cerulea-node       cerulea-node
COPY cerulea-runtime    cerulea-runtime
COPY cerulea-pallets    cerulea-pallets
COPY tools          tools

RUN cargo build --release --locked -p cerulea-node

###############################################################################
# Stage 3: Minimal runtime image (~100 MB vs ~2 GB builder)
###############################################################################
FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    libssl3 ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /build/target/release/cerulea-node /usr/local/bin/cerulea-node
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# Keys are generated or mounted at runtime — never baked into the image (CHN-076, SEC-024).
RUN chmod +x /usr/local/bin/cerulea-node /usr/local/bin/docker-entrypoint.sh

# P2P | RPC | Prometheus
EXPOSE 30333 9944 9615

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
