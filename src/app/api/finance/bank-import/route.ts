import { NextResponse } from "next/server";
import { getAdminServices } from "@/lib/firebase/admin";
import { verifySession } from "@/server/auth/session";
import { bankImportSchema } from "@/server/validators/finance";
import {
  FinanceError,
  financeIsEnabled,
} from "@/server/services/finance-service";
import {
  commitBankImport,
  previewBankImport,
} from "@/server/services/bank-transaction-service";

/** Previews a bank CSV export, or saves the rows chosen to import or skip. */
export async function POST(request: Request) {
  const actor = await verifySession();
  if (!actor)
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const parsed = bankImportSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json({ error: "invalidInput" }, { status: 400 });
  const { db } = getAdminServices();
  try {
    if (!(await financeIsEnabled(db, actor.organizationId)))
      throw new FinanceError("financeDisabled", 409);
    if (!parsed.data.commit)
      return NextResponse.json({
        ok: true,
        ...(await previewBankImport(
          db,
          actor,
          parsed.data.csv,
          parsed.data.bank,
        )),
      });
    return NextResponse.json({
      ok: true,
      ...(await commitBankImport(db, actor, parsed.data)),
    });
  } catch (error) {
    if (error instanceof FinanceError)
      return NextResponse.json({ error: error.code }, { status: error.status });
    console.error("Bank import failed", {
      actorId: actor.id,
      organizationId: actor.organizationId,
      errorClass: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json(
      { error: "financeOperationFailed" },
      { status: 500 },
    );
  }
}
