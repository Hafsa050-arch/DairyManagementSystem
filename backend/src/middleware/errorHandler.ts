import { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/errors';
import { env } from '../config/env';

interface MysqlError extends Error {
  code?: string;
  errno?: number;
  sqlMessage?: string;
}

/**
 * Centralized error handler returning consistent format:
 * { error: { code, message, details } }
 */
export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? null,
      },
    });
    return;
  }

  const mysqlErr = err as MysqlError;
  if (mysqlErr.code === 'ER_DUP_ENTRY') {
    const msg = parseDuplicateMessage(mysqlErr.sqlMessage ?? '');
    res.status(409).json({
      error: {
        code: 'DUPLICATE_ENTRY',
        message: msg,
        details: null,
      },
    });
    return;
  }

  if (mysqlErr.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
    res.status(400).json({
      error: {
        code: 'CONSTRAINT_VIOLATION',
        message: 'A database validation rule was violated. Please verify your values.',
        details: env.NODE_ENV !== 'production' ? mysqlErr.sqlMessage : null,
      },
    });
    return;
  }

  if (
    mysqlErr.code === 'ER_ROW_IS_REFERENCED_2' ||
    mysqlErr.code === 'ER_ROW_IS_REFERENCED'
  ) {
    res.status(409).json({
      error: {
        code: 'RECORD_IN_USE',
        message: 'Cannot delete this record because it is referenced by other data.',
        details: null,
      },
    });
    return;
  }

  if (mysqlErr.code === 'ER_NO_REFERENCED_ROW_2') {
    res.status(400).json({
      error: {
        code: 'INVALID_REFERENCE',
        message: 'Referenced record does not exist.',
        details: null,
      },
    });
    return;
  }

  console.error('[Unhandled Error]', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred',
      details: env.NODE_ENV !== 'production' ? err.message : null,
    },
  });
}

function parseDuplicateMessage(sqlMessage: string): string {
  if (sqlMessage.includes('uq_one_active_subscription_per_customer')) {
    return 'This customer already has an ACTIVE subscription.';
  }
  if (sqlMessage.includes('uq_delivery_sub_date')) {
    return 'A delivery already exists for this subscription on that date.';
  }
  if (sqlMessage.includes('uq_bill_customer_month')) {
    return 'A bill already exists for this customer and month.';
  }
  if (sqlMessage.includes('uq_plan_product')) {
    return 'This product is already added to the plan.';
  }
  if (sqlMessage.includes('phone')) {
    return 'A record with this phone number already exists.';
  }
  if (sqlMessage.includes('username')) {
    return 'This username is already taken.';
  }
  if (sqlMessage.includes('product_name')) {
    return 'A product with this name already exists.';
  }
  if (sqlMessage.includes('category_name')) {
    return 'A category with this name already exists.';
  }
  if (sqlMessage.includes('plan_name')) {
    return 'A plan with this name already exists.';
  }
  return 'A duplicate record already exists.';
}
