import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(process.cwd(), '.env') });

export default {
  node_env: process.env.NODE_ENV,
  port: process.env.PORT || 5000,
  db_url: process.env.DB_URL,
  bcrypt_salt_rounds: process.env.BCRYPT_SALT_ROUNDS,

  // JWT Config
  jwt_access_secret: process.env.JWT_ACCESS_SECRET,
  jwt_access_expires_in: process.env.JWT_ACCESS_EXPIRES_IN,
  jwt_refresh_secret: process.env.JWT_REFRESH_SECRET,
  jwt_refresh_expires_in: process.env.JWT_REFRESH_EXPIRES_IN,

  // Mailer Config
  smtp_host: process.env.SMTP_HOST,
  smtp_port: process.env.SMTP_PORT,
  smtp_user: process.env.SMTP_USER,
  smtp_pass: process.env.SMTP_PASS,

  // Cloudinary Config
  cloudinary_cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  cloudinary_api_key: process.env.CLOUDINARY_API_KEY,
  cloudinary_api_secret: process.env.CLOUDINARY_API_SECRET,

  // SMS & OTP Config
  sms_api_key: process.env.SMS_API_KEY,
  sms_sender_id: process.env.SMS_SENDER_ID,
  otp_expiry_minutes: process.env.OTP_EXPIRY_MINUTES || 5,

  // email Config
  email_user: process.env.EMAIL_USER,
  email_pass: process.env.EMAIL_PASS,

  // URLs
  frontend_url: process.env.FRONTEND_URL,

  // Local Bangladesh OSM geo index (SQLite FTS5). No runtime third-party geocoding.
  // Absolute path or path relative to process.cwd() (server project root).
  geo_db_path: process.env.GEO_DB_PATH,

  zinipay: {
    api_key: process.env.ZINIPAY_API_KEY,
    create_url: process.env.ZINIPAY_CREATE_URL,
    verify_url: process.env.ZINIPAY_VERIFY_URL,
    redirect_url: process.env.ZINIPAY_REDIRECT_URL,
    cancel_url: process.env.ZINIPAY_CANCEL_URL,
    webhook_url: process.env.ZINIPAY_WEBHOOK_URL,
  },
  frontend_payment_success_url: process.env.FRONTEND_PAYMENT_SUCCESS_URL,
  frontend_payment_fail_url: process.env.FRONTEND_PAYMENT_FAIL_URL,
};
