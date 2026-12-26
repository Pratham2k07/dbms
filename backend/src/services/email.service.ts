import nodemailer from 'nodemailer';

export interface BusPassEmailPayload {
  to: string;
  name: string;
  rollNo: string;
  passId: string;
  routeCode?: string;
  issuedAt: string;
  photoDataUrl?: string;
}

export const isEmailConfigured = (): boolean => {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
};

export const sendBusPassEmail = async (
  payload: BusPassEmailPayload
): Promise<{ sent: boolean; messageId?: string; reason?: string }> => {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = port === 465;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || `"JKLU Shuttle Service" <${user}>`;

  if (!user || !pass) {
    console.warn(
      `[Email Service] SMTP_USER / SMTP_PASS not set in backend/.env. Skipping real email to ${payload.to}.`
    );
    return {
      sent: false,
      reason: 'SMTP credentials not configured in backend/.env'
    };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass }
  });

  const attachments: nodemailer.SendMailOptions['attachments'] = [];
  let photoHtml = '';

  if (payload.photoDataUrl && payload.photoDataUrl.startsWith('data:image/')) {
    const matches = payload.photoDataUrl.match(/^data:(image\/\w+);base64,(.+)$/);
    if (matches) {
      const mimeType = matches[1];
      const base64Data = matches[2];
      const ext = mimeType.split('/')[1] || 'png';
      attachments.push({
        filename: `student-${payload.rollNo}.${ext}`,
        content: Buffer.from(base64Data, 'base64'),
        contentType: mimeType,
        cid: 'studentphoto'
      });
      photoHtml = `<img src="cid:studentphoto" alt="${payload.name}" style="width:72px;height:72px;border-radius:12px;object-fit:cover;border:2px solid #2B8A3E;" />`;
    }
  }

  if (!photoHtml) {
    photoHtml = `<div style="width:72px;height:72px;border-radius:12px;background:#262626;color:#34D399;font-size:28px;font-weight:bold;line-height:72px;text-align:center;">${payload.name.charAt(0).toUpperCase()}</div>`;
  }

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;background:#FBFBF9;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
    <div style="background:#121316;padding:20px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#E8590C;font-weight:bold;">
        JK Lakshmipat University • Transport Cell
      </div>
      <h2 style="margin:6px 0 0 0;font-size:20px;">Shuttle Facility Enrollment Confirmed</h2>
    </div>

    <div style="padding:24px;color:#1F2937;font-size:14px;line-height:1.6;">
      <p style="margin-top:0;">Dear <strong>${payload.name}</strong>,</p>
      <p>
        You have been successfully enrolled in the <strong>JKLU Shuttle Bus Facility</strong>.
        Your transport fee is verified and your <strong>face-scan boarding access</strong> is now active.
      </p>
      <p>
        Please find your official digital <strong>Student Bus Pass</strong> below:
      </p>

      <div style="background:#121316;color:#ffffff;border-radius:14px;padding:18px;margin:20px 0;">
        <table style="width:100%;border-collapse:collapse;">
          <tr>
            <td style="font-size:10px;letter-spacing:1.8px;color:#E8590C;font-weight:bold;text-transform:uppercase;padding-bottom:12px;">
              JKLU STUDENT BUS PASS
            </td>
            <td style="text-align:right;padding-bottom:12px;">
              <span style="background:#14532D;color:#4ADE80;font-size:10px;font-weight:bold;padding:3px 10px;border-radius:999px;">
                PAID
              </span>
            </td>
          </tr>
          <tr>
            <td style="vertical-align:top;width:84px;">
              ${photoHtml}
            </td>
            <td style="vertical-align:top;padding-left:10px;font-family:monospace;font-size:12px;line-height:1.7;">
              <div style="font-size:15px;font-weight:bold;color:#ffffff;font-family:Arial,sans-serif;">${payload.name}</div>
              <div style="color:#D1D5DB;">Roll No: <strong style="color:#ffffff;">${payload.rollNo}</strong></div>
              <div style="color:#4ADE80;">Pass ID: <strong>${payload.passId}</strong></div>
              <div style="color:#D1D5DB;">Route: ${payload.routeCode || 'R-01'}</div>
            </td>
          </tr>
        </table>
        <div style="border-top:1px solid #27272A;margin-top:12px;padding-top:8px;font-size:10px;font-family:monospace;color:#9CA3AF;">
          Issued: ${payload.issuedAt} &nbsp;•&nbsp; Valid for enrolled academic session
        </div>
      </div>

      <p style="font-size:12px;color:#6B7280;margin-bottom:0;">
        Note: Boarding verification is done via automatic face scan inside the shuttle. For any issues, contact the JKLU Transport Desk at +91 141 710 7500.
      </p>
    </div>
  </div>
  `;

  const info = await transporter.sendMail({
    from,
    to: payload.to,
    subject: `JKLU Shuttle Bus Pass — ${payload.passId} (${payload.rollNo})`,
    html,
    attachments
  });

  console.log(`[Email Service] Bus pass email sent to ${payload.to} (messageId: ${info.messageId})`);
  return { sent: true, messageId: info.messageId };
};
