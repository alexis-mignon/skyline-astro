#!/bin/sh
set -eu
cargo build --locked --release --target wasm32-unknown-unknown
mkdir -p web/pkg
cp target/wasm32-unknown-unknown/release/skyline_astro.wasm web/pkg/
