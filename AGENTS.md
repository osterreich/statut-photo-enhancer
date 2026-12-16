## Change scope

Make only the changes the user requests or that are required to implement the request. Preserve surrounding behavior. If a requirement is unclear and the answer would affect the implementation, ask the user before changing code.

## External services and configuration

Access AWS (including Amplify and Cognito) or any other external service for this project only when the user explicitly asks for that specific access. This applies to read-only checks through consoles, CLIs, APIs, connectors, and public endpoints. Only the user changes external service configuration. Use the local repository to diagnose issues and give the user the exact settings to apply themselves.

## MVP scope

Implement the happy path with the least code and only essential security and data integrity checks. Automatic and manual retries, recovery flows, and dead-letter queues are out of scope.

## Next.js

Use APIs compatible with the installed Next.js version. Consult local documentation in `node_modules/next/dist/docs/` when necessary.

## Feature flag naming

Define feature flag helpers in `src/server/config/feature-flags.ts` using the `is<Feature>Enabled()` naming pattern. Environment variable names for feature flags must use the exact `<FEATURE>_ENABLED` pattern. The currently approved names are `FREE_BETA_ENABLED` and `AI_PROCESSING_ENABLED`; do not introduce `SKIP_`, `DISABLE_`, or other alternative prefixes.
