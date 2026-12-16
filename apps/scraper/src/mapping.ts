import type {
  Currency,
  ImportRowInsert,
  MaxSyncTableInsert,
} from "@piga/db/schema";
import type { Transaction } from "israeli-bank-scrapers-core/lib/transactions.js";
import { z } from "zod";

const currencies = new Map<string, Currency["iso_numeric_code"]>([
  ["ILS", 376],
  ["NIS", 376],
  ["USD", 840],
  ["EUR", 978],
  ["₪", 376],
  ["$", 840],
  ["€", 978],
]);
const money = z.number().refine((value) =>
  /^-?\d{1,10}(?:\.\d{1,2})?$/.test(String(value))
);
const reference = z.union([z.string().trim().min(1), z.int()]).transform(String)
  .refine((value) => !/^(?:undefined|null)?(?:_\d+)?$/i.test(value));
const text = z.string().trim().catch("");
const metadata = z.object({
  purchaseDate: z.union([
    z.iso.date(),
    z.iso.datetime({ local: true, offset: true }),
  ]).catch(""),
  comments: text,
  planName: text,
  shortCardNumber: text,
  merchantData: z.object({ address: text }).catch({ address: "" }),
  dealData: z.object({
    refNbr: reference.catch(""),
    amountIls: z.union([
      z.number(),
      z.string().trim().regex(/^-?\d+(?:\.\d+)?$/).transform(Number),
    ]).pipe(money).nullish().catch(null),
  }).catch({ refNbr: "" }),
  paymentCurrency: z.int().min(1).max(999).optional().catch(undefined),
});

const payment = z.object({
  identifier: reference,
  amount: money,
  currency: z.int().min(1).max(999),
  date: z.union([z.iso.date(), z.iso.datetime({ local: true, offset: true })]),
});

function mapTransaction(row: Transaction) {
  const raw = metadata.catch(() => metadata.parse({})).parse(
    row.rawTransaction,
  );
  // MAX negates null payment amounts to zero. Never pair that with the original currency.
  const chargedCurrency = currencies.get(row.chargedCurrency ?? "") ??
    raw.paymentCurrency;
  const useOriginal = !chargedCurrency && !row.chargedAmount &&
    row.type !== "installments" && !row.installments;
  const result = payment.safeParse({
    // Keep the key of transactions already imported by the old scraper.
    identifier: raw.dealData.refNbr || row.identifier,
    amount: useOriginal ? row.originalAmount : row.chargedAmount,
    currency: useOriginal
      ? currencies.get(row.originalCurrency)
      : chargedCurrency,
    date: raw.purchaseDate || row.date,
  });
  return { raw, result };
}

function makeEntry(
  row: Transaction,
  raw: z.output<typeof metadata>,
  { identifier, amount, currency, date }: z.output<typeof payment>,
) {
  const address = raw.merchantData.address;
  const comments = raw.comments || row.memo || "";
  const description = [row.description, comments, raw.planName, address].filter(
    Boolean,
  ).join(" | ");
  const ils = raw.dealData.amountIls ?? (currency === 376 ? -amount : null);
  return {
    transaction: {
      ref_nbr: identifier,
      actual_payment_amount: String(-amount),
      payment_currency: currency,
      purchase_date: date.replace(/(?:Z|[+-]\d{2}:\d{2})$/, ""),
      merchant_name: row.description,
      comments,
      plan_name: raw.planName,
      short_card_number: raw.shortCardNumber,
      merchant_address: address,
      deal_amount_ils: ils == null ? null : String(ils),
    } satisfies Omit<MaxSyncTableInsert, "purchase_date"> & {
      purchase_date: string;
    },
    mappedImportRow: {
      date: date.slice(0, 10),
      amount: String(amount),
      description: description || null,
      amount_nis: ils == null ? null : String(-ils),
    } satisfies ImportRowInsert,
  };
}

export function mapMaxTransactions(rows: readonly Transaction[]) {
  const entries = new Map<string, ReturnType<typeof makeEntry>>();
  let pending = 0;
  let invalid = 0;
  const fields = new Set<string>();
  for (const row of rows) {
    if (row.status === "pending") {
      pending++;
      continue;
    }
    const { raw, result } = mapTransaction(row);
    if (!result.success) {
      invalid++;
      for (const issue of result.error.issues) fields.add(issue.path.join("."));
      continue;
    }
    const entry = makeEntry(row, raw, result.data);
    const ref = entry.transaction.ref_nbr;
    const previous = entries.get(ref);
    if (previous && JSON.stringify(previous) !== JSON.stringify(entry)) {
      throw new Error("Conflicting MAX transaction references");
    }
    entries.set(ref, entry);
  }
  return {
    entries: [...entries.values()],
    pending,
    invalid,
    fields: [...fields],
  };
}
