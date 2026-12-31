import nodemailer from 'nodemailer';

export interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailResult {
  sent: boolean;
  reason?: string;
  messageId?: string;
}

export interface RegistrationConfirmationEmailParams {
  to: string;
  companyName: string;
  userName: string;
  confirmationUrl: string;
}

export interface PasswordRecoveryEmailParams {
  to: string;
  userName: string;
  recoveryUrl: string;
}

export interface AccountActivatedEmailParams {
  to: string;
  companyName: string;
  userName: string;
  loginUrl: string;
}

const DEFAULT_FROM = 'IMATEC Software <registo@imatec.co.ao>';
const SUPPORT_EMAIL = 'registo@imatec.co.ao';
const SUPPORT_URL = 'https://imatec.co.ao';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const portRaw = process.env.SMTP_PORT?.trim();
  const secureRaw = process.env.SMTP_SECURE?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM?.trim() || DEFAULT_FROM;

  const port = portRaw ? Number(portRaw) : 587;
  const secure =
    secureRaw !== undefined
      ? secureRaw.toLowerCase() === 'true' || secureRaw === '1'
      : port === 465;

  return { host, port, secure, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  const { host, user, pass } = getSmtpConfig();
  return Boolean(host && user && pass);
}

export function resolveAppUrl(req?: any, isStaging = false): string {
  const envUrl = process.env.VITE_APP_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');

  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() || 'https';
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  if (host) {
    const scheme = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : proto;
    return `${scheme}://${host}`.replace(/\/+$/, '');
  }

  return isStaging ? 'https://novo-sistema-agt-staging.vercel.app' : 'https://imatec.co.ao';
}

export async function sendEmail({
  to,
  subject,
  html,
  text,
}: SendEmailParams): Promise<SendEmailResult> {
  const { host, port, secure, user, pass, from } = getSmtpConfig();

  if (!host || !user || !pass) {
    console.warn('[EMAIL-SERVICE] SMTP não configurado');
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) ? port : 587,
      secure,
      auth: {
        user,
        pass,
      },
    });

    const info = await transporter.sendMail({
      from,
      to,
      subject,
      html,
      text,
    });

    return {
      sent: true,
      messageId: info.messageId,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro desconhecido ao enviar email';
    console.error('[EMAIL-SERVICE] Falha ao enviar email:', message);
    return {
      sent: false,
      reason: 'SEND_FAILED',
    };
  }
}

function buildEmailLayout(params: {
  title: string;
  preheader: string;
  bodyHtml: string;
  securityNotice: string;
}): string {
  const { title, preheader, bodyHtml, securityNotice } = params;

  return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${escapeHtml(preheader)}
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(15,23,42,0.08);border:1px solid #e2e8f0;">
          <!-- Header / Branding -->
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 100%);padding:28px 32px;text-align:center;">
              <div style="display:inline-block;padding:8px 16px;border-radius:8px;background-color:rgba(255,255,255,0.12);margin-bottom:10px;">
                <span style="font-size:20px;font-weight:800;letter-spacing:1.2px;color:#ffffff;">IMATEC</span>
                <span style="font-size:20px;font-weight:400;letter-spacing:0.8px;color:#93c5fd;"> SOFTWARE</span>
              </div>
              <p style="margin:0;font-size:13px;color:#cbd5e1;letter-spacing:0.3px;">
                Sistema de Gestão Empresarial &amp; Faturação Certificada AGT
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:32px;">
              ${bodyHtml}
            </td>
          </tr>

          <!-- Security Notice -->
          <tr>
            <td style="padding:0 32px 24px 32px;">
              <div style="background-color:#f8fafc;border-left:4px solid #1e40af;border-radius:6px;padding:14px 16px;">
                <p style="margin:0;font-size:12px;line-height:1.5;color:#475569;">
                  <strong style="color:#0f172a;">Aviso de Segurança:</strong> ${escapeHtml(securityNotice)}
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 32px;text-align:center;">
              <p style="margin:0 0 6px 0;font-size:12px;color:#64748b;">
                Precisa de ajuda? Contacte a nossa equipa de suporte:
              </p>
              <p style="margin:0 0 10px 0;font-size:12px;color:#334155;">
                <a href="mailto:${SUPPORT_EMAIL}" style="color:#1d4ed8;text-decoration:none;font-weight:600;">${SUPPORT_EMAIL}</a>
                &nbsp;&bull;&nbsp;
                <a href="${SUPPORT_URL}" style="color:#1d4ed8;text-decoration:none;font-weight:600;">${SUPPORT_URL}</a>
              </p>
              <p style="margin:0;font-size:11px;color:#94a3b8;">
                &copy; ${new Date().getFullYear()} IMATEC Software. Todos os direitos reservados.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendRegistrationConfirmationEmail({
  to,
  companyName,
  userName,
  confirmationUrl,
}: RegistrationConfirmationEmailParams): Promise<SendEmailResult> {
  const safeCompany = escapeHtml(companyName);
  const safeUser = escapeHtml(userName);
  const safeUrl = escapeHtml(confirmationUrl);

  const subject = `Confirme o seu registo na IMATEC Software — ${companyName}`;

  const bodyHtml = `
    <h1 style="margin:0 0 16px 0;font-size:22px;font-weight:700;color:#0f172a;">
      Bem-vindo(a) à IMATEC Software, ${safeUser}!
    </h1>
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">
      O registo da empresa <strong>${safeCompany}</strong> foi iniciado com sucesso na plataforma <strong>IMATEC ERP</strong>.
    </p>
    <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#334155;">
      Para ativar a sua conta e concluir a configuração inicial, clique no botão abaixo para confirmar o seu endereço de email:
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
         style="display:inline-block;background-color:#1d4ed8;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;padding:14px 32px;border-radius:8px;letter-spacing:0.4px;">
        CONFIRMAR REGISTO
      </a>
    </div>
    <p style="margin:0 0 8px 0;font-size:13px;color:#64748b;">
      Se o botão não funcionar, copie e cole o seguinte link seguro no seu navegador:
    </p>
    <p style="margin:0;font-size:12px;word-break:break-all;color:#1d4ed8;">
      <a href="${safeUrl}" style="color:#1d4ed8;text-decoration:underline;">${safeUrl}</a>
    </p>
  `;

  const html = buildEmailLayout({
    title: subject,
    preheader: `Confirme o registo da empresa ${companyName} na IMATEC Software.`,
    bodyHtml,
    securityNotice:
      'Este link é pessoal, intransmissível e tem validade limitada. A IMATEC Software nunca solicita a sua palavra-passe por email. Se não solicitou este registo, ignore esta mensagem.',
  });

  const text = [
    `Bem-vindo(a) à IMATEC Software, ${userName}!`,
    `O registo da empresa ${companyName} foi iniciado com sucesso.`,
    `Para confirmar o registo, aceda ao link: ${confirmationUrl}`,
    `Suporte: ${SUPPORT_EMAIL} | ${SUPPORT_URL}`,
  ].join('\n\n');

  return sendEmail({ to, subject, html, text });
}

export async function sendPasswordRecoveryEmail({
  to,
  userName,
  recoveryUrl,
}: PasswordRecoveryEmailParams): Promise<SendEmailResult> {
  const safeUser = escapeHtml(userName);
  const safeUrl = escapeHtml(recoveryUrl);

  const subject = 'Recuperação de Palavra-passe — IMATEC Software';

  const bodyHtml = `
    <h1 style="margin:0 0 16px 0;font-size:22px;font-weight:700;color:#0f172a;">
      Recuperação de Acesso
    </h1>
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">
      Olá, <strong>${safeUser}</strong>.
    </p>
    <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#334155;">
      Recebemos um pedido para redefinir a palavra-passe da sua conta na <strong>IMATEC Software</strong>. Clique no botão abaixo para definir uma nova palavra-passe de forma segura:
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
         style="display:inline-block;background-color:#1d4ed8;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;padding:14px 32px;border-radius:8px;letter-spacing:0.4px;">
        REDEFINIR PALAVRA-PASSE
      </a>
    </div>
    <p style="margin:0 0 8px 0;font-size:13px;color:#64748b;">
      Se o botão não funcionar, copie e cole o seguinte link seguro no seu navegador:
    </p>
    <p style="margin:0;font-size:12px;word-break:break-all;color:#1d4ed8;">
      <a href="${safeUrl}" style="color:#1d4ed8;text-decoration:underline;">${safeUrl}</a>
    </p>
  `;

  const html = buildEmailLayout({
    title: subject,
    preheader: 'Pedido de recuperação de palavra-passe na IMATEC Software.',
    bodyHtml,
    securityNotice:
      'Se não solicitou a recuperação da palavra-passe, a sua conta permanece segura e pode ignorar este email. Nunca partilhe este link com terceiros.',
  });

  const text = [
    `Olá, ${userName}.`,
    'Recebemos um pedido para redefinir a palavra-passe da sua conta na IMATEC Software.',
    `Aceda ao link seguro: ${recoveryUrl}`,
    `Suporte: ${SUPPORT_EMAIL} | ${SUPPORT_URL}`,
  ].join('\n\n');

  return sendEmail({ to, subject, html, text });
}

export async function sendAccountActivatedEmail({
  to,
  companyName,
  userName,
  loginUrl,
}: AccountActivatedEmailParams): Promise<SendEmailResult> {
  const safeCompany = escapeHtml(companyName);
  const safeUser = escapeHtml(userName);
  const safeUrl = escapeHtml(loginUrl);

  const subject = `Conta Ativada — ${companyName} | IMATEC Software`;

  const bodyHtml = `
    <h1 style="margin:0 0 16px 0;font-size:22px;font-weight:700;color:#0f172a;">
      A sua conta está ativa!
    </h1>
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">
      Olá, <strong>${safeUser}</strong>.
    </p>
    <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#334155;">
      A conta da empresa <strong>${safeCompany}</strong> foi confirmada e ativada com sucesso na <strong>IMATEC Software</strong>. Já pode aceder ao sistema utilizando o seu email e a palavra-passe definida no registo.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
         style="display:inline-block;background-color:#0f766e;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;padding:14px 32px;border-radius:8px;letter-spacing:0.4px;">
        ACEDER AO SISTEMA
      </a>
    </div>
    <p style="margin:0 0 8px 0;font-size:13px;color:#64748b;">
      Link de acesso direto:
    </p>
    <p style="margin:0;font-size:12px;word-break:break-all;color:#1d4ed8;">
      <a href="${safeUrl}" style="color:#1d4ed8;text-decoration:underline;">${safeUrl}</a>
    </p>
  `;

  const html = buildEmailLayout({
    title: subject,
    preheader: `A conta da empresa ${companyName} foi ativada na IMATEC Software.`,
    bodyHtml,
    securityNotice:
      'Por razões de segurança, nunca enviamos palavras-passe por email. Caso tenha dúvidas, contacte o suporte oficial.',
  });

  const text = [
    `Olá, ${userName}.`,
    `A conta da empresa ${companyName} foi ativada com sucesso na IMATEC Software.`,
    `Aceda ao sistema em: ${loginUrl}`,
    `Suporte: ${SUPPORT_EMAIL} | ${SUPPORT_URL}`,
  ].join('\n\n');

  return sendEmail({ to, subject, html, text });
}
