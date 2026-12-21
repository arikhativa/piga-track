import type {
  Currency,
  ImportRowInsert,
  MaxSyncTableInsert,
} from "@piga/db/schema";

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
const money = z
  .number()
  .refine((value) => /^-?\d{1,10}(?:\.\d{1,2})?$/.test(String(value)));
const reference = z
  .union([z.string().trim().min(1), z.int()])
  .transform(String)
  .refine((value) => !/^(?:undefined|null)?(?:_\d+)?$/i.test(value));
const text = z.string().trim().catch("");
const metadata = z.object({
  purchaseDate: z.union([
    z.iso.date(),
    z.iso.datetime({ local: true, offset: true }),
  ]),
  merchantName: z.string().trim(),
  actualPaymentAmount: z.number().nullable(),
  originalAmount: z.number().nullish(),
  originalCurrency: text,
  planTypeId: z.int().optional().catch(undefined),
  fundsTransferReceiverOrTransfer: text,
  fundsTransferComment: text,
  promotionClub: text,
  promotionAmount: z.union([z.string(), z.number()]).nullish(),
  comments: text,
  planName: text,
  shortCardNumber: text,
  merchantData: z.object({ address: text }).catch({ address: "" }),
  dealData: z
    .object({
      refNbr: reference.catch(""),
      arn: reference.optional().catch(undefined),
      amountIls: z
        .union([
          z.number(),
          z
            .string()
            .trim()
            .regex(/^-?\d+(?:\.\d+)?$/)
            .transform(Number),
        ])
        .pipe(money)
        .nullish()
        .catch(null),
    })
    .catch({ refNbr: "" }),
  paymentCurrency: z.int().min(1).max(999).optional().catch(undefined),
});

const payment = z.object({
  identifier: reference,
  amount: money,
  currency: z.int().min(1).max(999),
  date: z.union([z.iso.date(), z.iso.datetime({ local: true, offset: true })]),
});

type Transaction = z.output<typeof metadata>;

function mapTransaction(raw: Transaction, start: Date, end: Date) {
  const numbers = raw.comments.match(/\d+/g);
  const part = numbers && numbers.length >= 2 ? Number(numbers[0]) : 0;
  const installments =
    ["תשלומים", "קרדיט", "קרדיט-מחוץ למסגרת"].includes(raw.planName) ||
    raw.planTypeId === 2 ||
    raw.planTypeId === 3;
  // Filter by installment month but retain the original purchase date for imports.
  const date = new Date(raw.purchaseDate);
  if (installments && part > 1) {
    const day = date.getDate();
    date.setMonth(date.getMonth() + part, 0);
    date.setDate(Math.min(day, date.getDate()));
  }
  if (!Number.isFinite(date.getTime())) {
    throw new Error("Invalid MAX transaction date");
  }
  if (date < start || date > end) return;
  const useOriginal = !raw.paymentCurrency && !raw.actualPaymentAmount &&
    !installments && !part;
  const amount = useOriginal ? raw.originalAmount : raw.actualPaymentAmount;
  const { refNbr, arn } = raw.dealData;
  return payment.safeParse({
    identifier: refNbr || (arn && part ? `${arn}_${part}` : arn),
    amount: amount == null ? null : -amount,
    currency: useOriginal
      ? currencies.get(raw.originalCurrency)
      : raw.paymentCurrency,
    date: raw.purchaseDate,
  });
}

function makeEntry(
  raw: Transaction,
  { identifier, amount, currency, date }: z.output<typeof payment>,
) {
  const address = raw.merchantData.address;
  const transfer = raw.fundsTransferReceiverOrTransfer &&
    [raw.fundsTransferReceiverOrTransfer, raw.fundsTransferComment]
      .filter(Boolean)
      .join(": ");
  const promotion = [raw.promotionClub, raw.promotionAmount]
    .filter((value) => value != null && value !== "")
    .join(": ");
  const comments = raw.comments ||
    [transfer, promotion].filter(Boolean).join(" | ");
  const description = [raw.merchantName, comments, raw.planName, address]
    .filter(Boolean)
    .join(" | ");
  const ils = raw.dealData.amountIls ?? (currency === 376 ? -amount : null);
  return {
    transaction: {
      ref_nbr: identifier,
      actual_payment_amount: String(-amount),
      payment_currency: currency,
      purchase_date: date.replace(/(?:Z|[+-]\d{2}:\d{2})$/, ""),
      merchant_name: raw.merchantName,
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

export function mapMaxTransactions(
  rows: readonly Record<string, unknown>[],
  start: Date,
  end: Date,
) {
  const entries = new Map<string, ReturnType<typeof makeEntry>>();
  let pending = 0;
  let invalid = 0;
  const fields = new Set<string>();
  for (const row of rows) {
    if (!row.planName) continue;
    if (row.paymentDate === null) {
      pending++;
      continue;
    }
    const parsed = metadata.safeParse(row);
    if (!parsed.success) {
      invalid++;
      for (const issue of parsed.error.issues) fields.add(issue.path.join("."));
      continue;
    }
    const result = mapTransaction(parsed.data, start, end);
    if (!result) continue;
    if (!result.success) {
      invalid++;
      for (const issue of result.error.issues) fields.add(issue.path.join("."));
      continue;
    }
    const entry = makeEntry(parsed.data, result.data);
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
