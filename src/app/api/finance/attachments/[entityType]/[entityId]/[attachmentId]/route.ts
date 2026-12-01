import { NextResponse } from "next/server";
import { canViewMyTransactions } from "@/domain/finance/calculations";
import { getAdminServices } from "@/lib/firebase/admin";
import { verifySession } from "@/server/auth/session";
import {
  financeIsEnabled,
  financeRecordReached,
} from "@/server/services/finance-service";
import { can, FINANCE_ENTITY_PERMISSIONS } from "@/domain/access/permissions";

async function authorized(
  entityType: string,
  entityId: string,
  attachmentId: string,
  write = false,
) {
  const actor = await verifySession();
  if (!actor)
    return {
      error: NextResponse.json({ error: "unauthenticated" }, { status: 401 }),
    };
  const collection =
    entityType === "transaction"
      ? "financialTransactions"
      : entityType === "vatSettlement"
        ? "vatSettlements"
        : entityType === "invoice"
          ? "invoices"
          : entityType === "bankTransaction"
            ? "bankTransactions"
            : null;
  if (!collection)
    return {
      error: NextResponse.json({ error: "invalidInput" }, { status: 400 }),
    };
  const { db, storage } = getAdminServices();
  const [entity, attachment] = await Promise.all([
    db.collection(collection).doc(entityId).get(),
    db.collection("financeAttachments").doc(attachmentId).get(),
  ]);
  const entityData = entity.data();
  const fileData = attachment.data();
  const validFile =
    attachment.exists &&
    fileData?.organizationId === actor.organizationId &&
    fileData?.entityType === entityType &&
    fileData?.entityId === entityId;
  if (!(await financeIsEnabled(db, actor.organizationId)))
    return {
      error: NextResponse.json({ error: "financeDisabled" }, { status: 409 }),
    };
  const permissions =
    FINANCE_ENTITY_PERMISSIONS[
      entityType as keyof typeof FINANCE_ENTITY_PERMISSIONS
    ];
  // Staff only reach records of consultants in their employee groups.
  const manager =
    can(actor, write ? permissions.edit : permissions.view) &&
    entity.exists &&
    (await financeRecordReached(
      db,
      actor,
      entityType as keyof typeof FINANCE_ENTITY_PERMISSIONS,
      entityData!,
    ));
  const consultantCanRead =
    !write &&
    entityData?.consultantId === actor.id &&
    entityType === "transaction" &&
    canViewMyTransactions(actor);
  if (
    !entity.exists ||
    entityData?.organizationId !== actor.organizationId ||
    !validFile
  )
    return { error: NextResponse.json({ error: "notFound" }, { status: 404 }) };
  if (!manager && !consultantCanRead)
    return {
      error: NextResponse.json({ error: "forbidden" }, { status: 403 }),
    };
  return { actor, db, storage, attachment, fileData: fileData! };
}

export async function GET(
  _request: Request,
  {
    params,
  }: {
    params: Promise<{
      entityType: string;
      entityId: string;
      attachmentId: string;
    }>;
  },
) {
  const p = await params;
  const value = await authorized(p.entityType, p.entityId, p.attachmentId);
  if ("error" in value) return value.error;
  const [contents] = await value.storage
    .bucket()
    .file(String(value.fileData.storagePath))
    .download();
  return new Response(new Uint8Array(contents), {
    headers: {
      "Content-Type": String(value.fileData.contentType),
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(String(value.fileData.name))}`,
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(
  _request: Request,
  {
    params,
  }: {
    params: Promise<{
      entityType: string;
      entityId: string;
      attachmentId: string;
    }>;
  },
) {
  const p = await params;
  const value = await authorized(
    p.entityType,
    p.entityId,
    p.attachmentId,
    true,
  );
  if ("error" in value) return value.error;
  // A booked salary's payslip is shared with the person's Pay slips.
  if (value.fileData.payslipId)
    return NextResponse.json({ error: "attachmentIsPayslip" }, { status: 409 });
  await value.storage
    .bucket()
    .file(String(value.fileData.storagePath))
    .delete({ ignoreNotFound: true });
  await value.attachment.ref.delete();
  // Removing the generated invoice PDF means the invoice has none until it
  // is generated again.
  if (value.fileData.generated === true && p.entityType === "invoice")
    await value.db.collection("invoices").doc(p.entityId).update({
      pdfStoragePath: null,
      pdfAttachmentId: null,
      pdfGeneratedAt: null,
    });
  return NextResponse.json({ ok: true });
}
