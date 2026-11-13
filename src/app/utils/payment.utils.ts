import axios from 'axios';
import httpStatus from 'http-status';
import config from '../config';
import AppError from '../errors/appError';

const zinipayHeaders = () => ({
  'zini-api-key': config.zinipay.api_key,
  'Content-Type': 'application/json',
});

const zinipayErrorMessage = (error: any, fallback: string) => {
  const data = error?.response?.data;
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message;
  }
  if (Array.isArray(data?.errors) && data.errors[0]?.message) {
    return data.errors[0].message;
  }
  return fallback;
};

export const extractInvoiceId = (paymentResponse: any): string | undefined => {
  if (typeof paymentResponse?.invoice_id === 'string' && paymentResponse.invoice_id) {
    return paymentResponse.invoice_id;
  }
  if (typeof paymentResponse?.invoiceId === 'string' && paymentResponse.invoiceId) {
    return paymentResponse.invoiceId;
  }

  const url = paymentResponse?.payment_url;
  if (typeof url === 'string' && url) {
    const last = url.split('/').filter(Boolean).pop();
    if (last) return last.split('?')[0];
  }

  return undefined;
};

export const pickInvoiceId = (
  source: Record<string, unknown> | undefined | null,
): string | undefined => {
  if (!source) return undefined;
  const value = source.invoice_id || source.invoiceId || source.invoiceID;
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (Array.isArray(value) && typeof value[0] === 'string' && value[0].trim()) {
    return value[0].trim();
  }
  return undefined;
};

export const initiatePayment = async (paymentData: any) => {
  const payload = {
    cus_name: paymentData.cus_name,
    cus_email: paymentData.cus_email,
    amount: Number(paymentData.amount),
    redirect_url: config.zinipay.redirect_url,
    cancel_url: config.zinipay.cancel_url,
    webhook_url: config.zinipay.webhook_url,
    metadata: {
      tutorId: paymentData.tutorId,
      packageId: paymentData.packageId,
    },
  };

  try {
    const response = await axios.post(
      config.zinipay.create_url as string,
      payload,
      { headers: zinipayHeaders(), timeout: 20000 },
    );
    return response.data;
  } catch (error: any) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      zinipayErrorMessage(error, 'Payment gateway request failed'),
      zinipayErrorMessage(error, 'Payment gateway request failed'),
    );
  }
};

export const verifyPayment = async (invoiceId: string) => {
  try {
    const response = await axios.post(
      config.zinipay.verify_url as string,
      {
        invoice_id: invoiceId,
        invoiceId: invoiceId,
      },
      { headers: zinipayHeaders(), timeout: 20000 },
    );
    return response.data;
  } catch (error: any) {
    return null;
  }
};
