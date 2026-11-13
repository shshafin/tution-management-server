import { Request, Response } from 'express';
import httpStatus from 'http-status';
import catchAsync from '../../shared/catchAsync';
import sendResponse from '../../shared/sendResponse';
import { PaymentService } from './payment.service';
import config from '../../config';
import { pickInvoiceId } from '../../utils/payment.utils';

const initPayment = catchAsync(async (req: Request, res: Response) => {
  const tutorId = req.user.userId;
  const { packageId } = req.body;

  const result = await PaymentService.initPayment(tutorId, packageId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Payment URL generated successfully',
    data: result,
  });
});

const handleSuccess = catchAsync(async (req: Request, res: Response) => {
  const invoiceId = pickInvoiceId({
    ...req.query,
    ...req.body,
  } as Record<string, unknown>);

  try {
    await PaymentService.verifyAndConfirmPayment(invoiceId as string);

    res.redirect(
      `${config.frontend_payment_success_url}?invoiceId=${invoiceId}`,
    );
  } catch (error: any) {
    res.redirect(
      `${config.frontend_payment_fail_url}?error=verification_failed`,
    );
  }
});

const handleCancel = catchAsync(async (req: Request, res: Response) => {
  const failUrl =
    config.frontend_payment_fail_url ||
    `${config.frontend_url}/tutor/dashboard/packages`;
  res.redirect(failUrl as string);
});

const getMyPaymentHistory = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.getMyPaymentHistoryFromDB(
    req.user.userId,
    req.query,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Payment history retrieved successfully',
    meta: result.meta,
    data: result.result,
  });
});

const getAllPayments = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.getAllPaymentHistoryFromDB(req.query);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'All payment history retrieved successfully',
    meta: result.meta,
    data: result.result,
  });
});

const handleWebhook = catchAsync(async (req: Request, res: Response) => {
  const payload = {
    ...(req.query || {}),
    ...(req.body || {}),
  } as Record<string, unknown>;

  const invoiceId = pickInvoiceId(payload);

  if (invoiceId) {
    try {
      await PaymentService.verifyAndConfirmPayment(invoiceId);
    } catch {
      // Pending/failed payments should still ACK so Zinipay does not retry forever.
    }
  }

  res.status(200).send('OK');
});

const verifyPaymentManually = catchAsync(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const result = await PaymentService.verifyPaymentManuallyByAdminFromDB(id);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: 'Payment verified manually and credits added successfully!',
      data: result,
    });
  },
);

export const PaymentController = {
  initPayment,
  handleSuccess,
  handleCancel,
  getMyPaymentHistory,
  getAllPayments,
  handleWebhook,
  verifyPaymentManually,
};
