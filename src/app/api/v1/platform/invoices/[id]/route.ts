import { operated } from "@/server/operator";
import { InvoiceInput, changeInvoice } from "@/server/platform";
export const PATCH = operated(async ({ s, params, read }) => changeInvoice(s, params.id!, await read(InvoiceInput)));
