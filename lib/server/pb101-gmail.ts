
import {
  createDecipheriv,
} from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const PB101_SENDER_EMAIL =
  "pablo@pickleballkingdomlynnwood.com";

type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  signal?: AbortSignal;
  deliveryId?: string;
};

function decryptRefreshToken(
  encryptedToken: string
): string {
  const keyHex =
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;

  if (
    !keyHex ||
    !/^[0-9a-fA-F]{64}$/.test(keyHex)
  ) {
    throw new Error(
      "Google token encryption key is missing or invalid."
    );
  }

  const parts = encryptedToken.split(":");

  if (
    parts.length !== 4 ||
    parts[0] !== "v1"
  ) {
    throw new Error(
      "Unsupported Gmail token format."
    );
  }

  const [, ivEncoded, tagEncoded, dataEncoded] =
    parts;

  const key = Buffer.from(keyHex, "hex");
  const iv = Buffer.from(ivEncoded, "base64url");
  const tag = Buffer.from(tagEncoded, "base64url");
  const encrypted = Buffer.from(
    dataEncoded,
    "base64url"
  );

  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error(
      "Invalid encrypted Gmail token."
    );
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    iv
  );

  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}

function encodeHeader(value: string): string {
  return `=?UTF-8?B?${Buffer.from(
    value,
    "utf8"
  ).toString("base64")}?=`;
}

function validateHeader(
  value: string,
  field: string
) {
  if (/[\r\n]/.test(value)) {
    throw new Error(
      `Invalid ${field}: line breaks are not allowed.`
    );
  }
}

export const EMAIL_ADDRESS = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

export class PB101GmailError extends Error {
  constructor(message: string, readonly safeToRetry = false, readonly uncertain = false) {
    super(message);
  }
}

function gmailSignal(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(7_000);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function requestGoogleToken(signal?: AbortSignal) {
  const clientId =
    process.env.GOOGLE_CLIENT_ID;
  const clientSecret =
    process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Google OAuth credentials are missing."
    );
  }

  const { data, error } = await supabaseAdmin
    .from("pb101_google_oauth")
    .select("sender_email, refresh_token")
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) {
    throw new Error(
      "Gmail is not connected."
    );
  }

  if (
    data.sender_email?.toLowerCase() !==
    PB101_SENDER_EMAIL
  ) {
    throw new Error(
      "Unexpected Gmail sending account."
    );
  }

  const refreshToken = decryptRefreshToken(
    data.refresh_token
  );

  const tokenResponse = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type":
          "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      cache: "no-store",
      signal: gmailSignal(signal),
    }
  );

  const tokenData = await tokenResponse.json().catch(() => ({})) as {
    error?: string;
    access_token?: string;
    scope?: string;
  };
  if (!tokenResponse.ok || !tokenData.access_token) {
    if (tokenData.error === "invalid_grant") {
      throw new Error("Gmail authorization has expired or been revoked. Reconnect Gmail.");
    }
    throw new Error(`Google could not refresh the Gmail connection (HTTP ${tokenResponse.status}).`);
  }
  if (tokenData.scope && !tokenData.scope.split(" ").includes("https://www.googleapis.com/auth/gmail.send")) {
    throw new Error("The Gmail connection is missing permission to send email. Reconnect Gmail.");
  }
  return tokenData.access_token;
}

export async function verifyPB101Gmail() {
  const token = await requestGoogleToken();
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: gmailSignal(),
  });
  if (!response.ok) {
    throw new Error(`Google could not verify the authorized Gmail account (HTTP ${response.status}).`);
  }
  const identity = await response.json() as { email?: string; email_verified?: boolean };
  if (!identity.email_verified || identity.email?.toLowerCase() !== PB101_SENDER_EMAIL) {
    throw new Error("Gmail returned a different or unverified sending account. Reconnect Gmail.");
  }
  return token;
}

export async function sendPB101Email({
  to,
  subject,
  text,
  signal,
  deliveryId,
}: SendEmailInput, accessToken?: string): Promise<string> {
  validateHeader(to, "recipient");
  validateHeader(subject, "subject");

  if (
    !EMAIL_ADDRESS.test(to)
  ) {
    throw new Error(
      "A valid recipient email is required."
    );
  }

  if (!subject.trim() || !text.trim()) {
    throw new Error(
      "Email subject and message are required."
    );
  }

  const token = accessToken ?? await requestGoogleToken(signal);
  const normalizedText = text.replace(
    /\r?\n/g,
    "\r\n"
  );

  const message = [
    `From: ${PB101_SENDER_EMAIL}`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    ...(deliveryId ? [`Message-ID: <pb101-${deliveryId}@pickleballkingdomlynnwood.com>`] : []),
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(
      normalizedText,
      "utf8"
    ).toString("base64"),
  ].join("\r\n");

  const raw = Buffer.from(
    message,
    "utf8"
  ).toString("base64url");

  const sendResponse = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization:
          `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
      cache: "no-store",
      signal: gmailSignal(signal),
    }
  ).catch(() => {
    throw new PB101GmailError("Gmail did not confirm delivery. Check Gmail Sent before taking further action.", false, true);
  });

  if (!sendResponse.ok) {
    const details = await sendResponse.json().catch(() => null) as {
      error?: { errors?: { reason?: string }[] };
    } | null;
    const rateLimited = sendResponse.status === 429 || (
      sendResponse.status === 403 && details?.error?.errors?.some(({ reason }) =>
        reason === "rateLimitExceeded" || reason === "userRateLimitExceeded")
    );
    const uncertain = sendResponse.status >= 500;
    throw new PB101GmailError(
      uncertain
        ? `Gmail did not confirm delivery (HTTP ${sendResponse.status}). Check Gmail Sent.`
        : `Gmail rejected the message (HTTP ${sendResponse.status}).`,
      Boolean(rateLimited),
      uncertain
    );
  }

  const result = await sendResponse.json().catch(() => null) as { id?: string } | null;
  if (!result?.id) {
    throw new PB101GmailError("Gmail returned no message ID. Check Gmail Sent.", false, true);
  }
  return result.id;
}
