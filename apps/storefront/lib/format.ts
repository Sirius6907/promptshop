/** Format a Medusa amount (minor units / cents) as a currency string. */
export function formatPrice(
  amountCents: number | null | undefined,
  currencyCode = "usd"
): string {
  if (typeof amountCents !== "number" || Number.isNaN(amountCents)) {
    return "—"
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currencyCode.toUpperCase(),
  }).format(amountCents / 100)
}
