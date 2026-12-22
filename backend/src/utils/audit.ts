import { DbExecutor } from '../config/db';

export async function logAudit(
  db: DbExecutor,
  params: {
    userId: number | null;
    action: string;
    entityType: string;
    entityId?: number | null;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await db.execute(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?)`,
    [
      params.userId,
      params.action,
      params.entityType,
      params.entityId ?? null,
      params.details ? JSON.stringify(params.details) : null,
    ],
  );
}

export async function logInventoryMovement(
  db: DbExecutor,
  params: {
    productId: number;
    movementType: 'PURCHASE' | 'SALE' | 'DELIVERY' | 'ADJUSTMENT';
    qtyChange: number;
    stockBefore: number;
    stockAfter: number;
    refType?: string;
    refId?: number | null;
    reason?: string | null;
    createdBy?: number | null;
  },
): Promise<void> {
  await db.execute(
    `INSERT INTO inventory_movements
       (product_id, movement_type, qty_change, stock_before, stock_after, ref_type, ref_id, reason, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      params.productId,
      params.movementType,
      params.qtyChange,
      params.stockBefore,
      params.stockAfter,
      params.refType ?? null,
      params.refId ?? null,
      params.reason ?? null,
      params.createdBy ?? null,
    ],
  );
}
