# Native API verification harness

Calls the actual app provider code without Tauri WebView (same Rust sources).
`cargo test --locked` only executes local tests, no credentials or remote calls.
To test explicitly, set temporary process environment variables privately; never pass secrets in command-line arguments, logs, configuration or repo. Use only the authorized synthetic fixture; verify free quota and no payment first. One selected mode, one song task, no retry. Revoke temporary service keys after testing.

From this folder:
- `cargo run --locked -- audioshake` reads FLOATLYRIC_TEST_AUDIOSHAKE_KEY and FLOATLYRIC_TEST_WAV (the exact original 15.34s / 490924-byte mixed fixture; no other audio).
- `cargo run --locked -- llm` reads FLOATLYRIC_TEST_LLM_BASE, FLOATLYRIC_TEST_LLM_MODEL, FLOATLYRIC_TEST_LLM_KEY. Test only the verified free-tier account/model, never paid or fallback. German→Arabic original-only text, IDs matched, timing unchanged.
- `cargo run --locked -- deepseek` reads FLOATLYRIC_TEST_DEEPSEEK_KEY and uses only the official DeepSeek base, `deepseek-flash`, nonthinking and size-bounded output. A real key may incur cost; run a single synthetic 3-line text job only with explicit authorization. Numeric usage counts returned when provided by the API.
- `cargo run --locked -- openrouter` reads FLOATLYRIC_TEST_OPENROUTER_KEY; exact free model google/gemma-4-31b-it:free. No fallback.
- `cargo run --locked -- local-llm` reads FLOATLYRIC_TEST_LOCAL_BASE and FLOATLYRIC_TEST_LOCAL_MODEL; numeric loopback HTTP only, no credential, English→Simplified Chinese.
- `cargo run --locked -- local-asr` reads FLOATLYRIC_TEST_LOCAL_BASE, FLOATLYRIC_TEST_LOCAL_MODEL, FLOATLYRIC_TEST_WAV; numeric loopback only, no credential.

Output is JSON with synthetic text and timings. Redacted status errors only. Native Tauri app credential and UI checks are separate; these tests exercise actual HTTP adapters and real native parsing/storage.
