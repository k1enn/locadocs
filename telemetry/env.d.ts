// The [previews] block in wrangler.toml makes `wrangler types` keep only bindings shared with previews (none).
// Prod bindings restated here: keep in sync with wrangler.toml. Previews lack them and error on use, by design.
interface Env {
  DB: D1Database
  RL: RateLimit
  ORIGIN: string
}
