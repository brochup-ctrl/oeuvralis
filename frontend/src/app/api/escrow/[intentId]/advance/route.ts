import { NextRequest, NextResponse } from "next/server";
import { ESCROW_STAGES, getEscrowStore } from "@/lib/serverStore";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ intentId: string }> }
) {
  const { intentId } = await context.params;
  const store = getEscrowStore();
  const record = store.get(intentId);
  if (!record) {
    return NextResponse.json({ detail: "Transaction d'entiercement introuvable." }, { status: 404 });
  }

  const nextIdx = Math.min(ESCROW_STAGES.length - 1, record.stage_index + 1);
  record.stage_index = nextIdx;
  record.status = ESCROW_STAGES[nextIdx];
  record.updated_at = new Date().toISOString();
  store.set(intentId, record);

  return NextResponse.json(record);
}
