import { ledgerResponse, type Ledger, type LedgerChange } from "@tripsee/shared";
import { apiFetch } from "./client";

const path = (id: string) => `/sharing/${id}/expenses`;

export const expenseApi = {
  get: (id: string) => apiFetch(path(id)).then(value => ledgerResponse.parse(value)),
  change: (id: string, revision: number, change: LedgerChange, expectedCurrency?: Ledger["currency"]) =>
    apiFetch(path(id), { method: "POST", body: { revision, change, expectedCurrency } }).then(value => ledgerResponse.parse(value)),
};
