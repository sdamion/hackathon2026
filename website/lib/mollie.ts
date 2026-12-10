import { decimalAmount, CURRENCY } from "./audit";

export type MolliePayment = {
  id: string;
  mode: "live" | "test";
  status: string;
  amount: { currency: string; value: string };
  amountRefunded?: { value: string };
  amountChargedBack?: { value: string };
  paidAt?: string;
  metadata?: { reference?: string };
  _links: { checkout?: { href: string } };
};

export async function mollieRequest(
  key: string,
  path: string,
  init?: RequestInit,
): Promise<MolliePayment> {
  const response = await fetch("https://api.mollie.com/v2/payments" + path, {
    ...init,
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error("Mollie could not process this request. Please try again.");
  return response.json();
}

export function createMolliePayment(
  key: string,
  origin: string,
  reference: string,
  amountMinor: number,
  description: string,
) {
  return mollieRequest(key, "", {
    method: "POST",
    headers: { "Idempotency-Key": reference },
    body: JSON.stringify({
      amount: { currency: CURRENCY, value: decimalAmount(amountMinor) },
      description,
      method: "creditcard",
      redirectUrl: origin + "/?payment=" + reference,
      webhookUrl: origin + "/api/webhooks/mollie",
      metadata: { reference },
    }),
  });
}

export function paymentMatches(
  payment: MolliePayment,
  expected: {
    reference: string;
    amount_minor: number;
    currency: string;
    mode: string;
    payment_id: string | null;
  },
) {
  return (
    payment.id === expected.payment_id &&
    payment.metadata?.reference === expected.reference &&
    payment.amount.currency === expected.currency &&
    payment.amount.value === decimalAmount(expected.amount_minor) &&
    payment.mode === expected.mode
  );
}

export function providerMinor(value?: string): number {
  if (!value) return 0;
  if (!/^\d+\.\d{2}$/.test(value))
    throw new Error("Unexpected payment-provider amount.");
  const [whole, fraction] = value.split(".");
  const result = Number(whole) * 100 + Number(fraction);
  if (!Number.isSafeInteger(result))
    throw new Error("Payment-provider amount is too large.");
  return result;
}
