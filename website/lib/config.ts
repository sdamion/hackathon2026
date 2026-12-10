export const campaign = {
  id: "community-garden",
  title: "A greener space. A stronger community.",
  name: "The Neighbourhood Garden",
  organiser: "The Green Corner Collective",
  location: "Amsterdam, Netherlands",
  goalMinor: 2_500_000,
  currency: "EUR",
  image:
    "https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=1600&q=85",
};

export function paymentMode(key?: string) {
  return key?.startsWith("live_")
    ? "live"
    : key?.startsWith("test_")
      ? "test"
      : "not_configured";
}
