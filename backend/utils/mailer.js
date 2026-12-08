const nodemailer = require("nodemailer");

const isConfigured = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

let transporter = null;
const getTransporter = () => {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
};

// Sends the 6-digit login code.
// If SMTP is not configured (local development), the code is printed in the
// backend terminal instead so you can still log in.
const sendOtpEmail = async ({ to, name, code, minutes }) => {
  if (!isConfigured()) {
    console.log("\n========================================================");
    console.log("[DEV] Email is not configured (SMTP_USER / SMTP_PASS in .env).");
    console.log(`[DEV] Login code for ${to}: ${code}  (valid ${minutes} minutes)`);
    console.log("========================================================\n");
    return;
  }

  await getTransporter().sendMail({
    from: process.env.MAIL_FROM || `TokenEstate <${process.env.SMTP_USER}>`,
    to,
    subject: `Your TokenEstate login code: ${code}`,
    text: `Hi ${name || "there"},\n\nYour TokenEstate verification code is ${code}.\nIt expires in ${minutes} minutes.\n\nIf you did not try to log in, change your password.\n\nTokenEstate`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;background:#0f131b;color:#e5e7eb;border-radius:12px">
        <h2 style="margin:0 0 8px;color:#4edea3">TokenEstate</h2>
        <p>Hi ${name || "there"},</p>
        <p>Your verification code is:</p>
        <p style="font-size:32px;letter-spacing:8px;font-weight:bold;color:#ffffff;margin:16px 0">${code}</p>
        <p>It expires in ${minutes} minutes.</p>
        <p style="color:#9ca3af;font-size:13px">If you did not try to log in, change your password.</p>
      </div>`,
  });
};

module.exports = { sendOtpEmail, isConfigured };
