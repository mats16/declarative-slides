/** 書き方の誤りなどで止めるときの例外（Python の sys.exit(文) に当たる）。message は人と AI に見せる文。 */
export class OdError extends Error {
  override name = "OdError";
}
