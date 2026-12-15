import pkg from "jsonwebtoken";
const { sign, verify } = pkg;
import crypto from "crypto";
import dotenv from "dotenv";

dotenv.config();

let fallbackPrivateKeyObj = null;
let fallbackPrivateKeyPem = null;

function extractPublicKeyMetadata(privateKeyObj) {
  try {
    const publicKeyObj = crypto.createPublicKey(privateKeyObj);
    const publicKeyPem = publicKeyObj.export({ type: "spki", format: "pem" });
    const keyDetails = publicKeyObj.asymmetricKeyDetails || {};
    const fingerprint = crypto
      .createHash("sha256")
      .update(publicKeyPem)
      .digest("hex");
    return {
      publicKeyPem,
      publicKeyFingerprint: fingerprint,
      keyBits: keyDetails.modulusLength || null,
    };
  } catch {
    return { publicKeyPem: null, publicKeyFingerprint: null, keyBits: null };
  }
}

/**
 * Normaliza strings de chaves PEM (remove aspas, suporta \n escapado, base64 de PEM e PEM em linha única com espaços)
 */
export function normalizeKey(key) {
  if (!key || typeof key !== "string") return null;
  let clean = key.trim();
  clean = clean.replace(/^["']|["']$/g, "");
  clean = clean.replace(/\\n/g, "\n").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();

  // Caso tenha sido armazenada em Base64 puro (ex: AGT_PRIVATE_KEY_BASE64 ou copy-paste sem quebras)
  if (!clean.includes("-----BEGIN") && /^[A-Za-z0-9+/=\s]+$/.test(clean) && clean.length > 100) {
    try {
      const decoded = Buffer.from(clean.replace(/\s+/g, ""), "base64").toString("utf8").trim();
      if (decoded.includes("-----BEGIN")) {
        clean = decoded.replace(/\\n/g, "\n").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
      }
    } catch {}
  }

  // Reconstrução segura caso o ambiente (ex: painel Vercel) tenha convertido quebras de linha PEM em espaços
  const pemMatch = clean.match(/^(-----BEGIN [A-Z0-9 ]+-----)([\s\S]+?)(-----END [A-Z0-9 ]+-----)$/);
  if (pemMatch && !clean.includes("\n")) {
    const header = pemMatch[1];
    const bodyRaw = pemMatch[2].replace(/\s+/g, "");
    const footer = pemMatch[3];
    const wrapped = (bodyRaw.match(/.{1,64}/g) || []).join("\n");
    clean = `${header}\n${wrapped}\n${footer}`;
  }

  return clean.trim();
}

export function getAGTKeyVersion() {
  return String(process.env.AGT_KEY_VERSION || process.env.AGT_PUBLIC_KEY_VERSION || "V1").trim() || "V1";
}

/**
 * Valida rigorosamente se a string corresponde a uma chave privada RSA válida (>= 2048 bits)
 */
export function parseAndValidateRSAPrivateKey(keyStr) {
  const normalized = normalizeKey(keyStr);
  if (!normalized) {
    return { ok: false, errorType: "NOT_CONFIGURED", error: "Chave não configurada" };
  }

  // Prevenção explícita de confusão entre chave pública, certificado e chave privada
  if (normalized.includes("BEGIN PUBLIC KEY") || normalized.includes("BEGIN RSA PUBLIC KEY")) {
    return { ok: false, errorType: "PUBLIC_KEY_PROVIDED", error: "Chave pública fornecida no lugar de chave privada" };
  }
  if (normalized.includes("BEGIN CERTIFICATE")) {
    return { ok: false, errorType: "CERTIFICATE_PROVIDED", error: "Certificado fornecido no lugar de chave privada" };
  }

  try {
    const keyObj = crypto.createPrivateKey(normalized);
    if (keyObj.type !== "private") {
      return { ok: false, errorType: "NOT_PRIVATE_KEY", error: "Tipo de chave não é privado" };
    }
    if (keyObj.asymmetricKeyType !== "rsa") {
      return { ok: false, errorType: "NOT_RSA", error: `Tipo de chave não é RSA (${keyObj.asymmetricKeyType})` };
    }
    const pubMeta = extractPublicKeyMetadata(keyObj);
    if (pubMeta.keyBits && pubMeta.keyBits < 2048) {
      return { ok: false, errorType: "WEAK_KEY", error: `Tamanho RSA insuficiente (${pubMeta.keyBits} bits). Exigido >= 2048 bits.` };
    }
    return { ok: true, keyObj, pem: normalized, keyType: "RSA", ...pubMeta };
  } catch (err) {
    return { ok: false, errorType: "INVALID_KEY_FORMAT", error: err.message };
  }
}

/**
 * Retorna diagnóstico seguro sobre o estado da chave AGT (sem expor chave privada)
 */
export function getAGTKeyDiagnostic() {
  const envKey = process.env.AGT_PRIVATE_KEY || process.env.AGT_PRIVATE_KEY_BASE64 || process.env.PRIVATE_KEY;
  const keyVersion = getAGTKeyVersion();
  if (!envKey || envKey.trim().length === 0) {
    return {
      configured: false,
      normalized: false,
      keyType: "NONE",
      algorithm: "RS256",
      keyVersion,
      keyBits: null,
      publicKeyPem: null,
      publicKeyFingerprint: null,
      import: "not_configured",
      errorType: "NOT_CONFIGURED",
      source: "none"
    };
  }

  const normalized = normalizeKey(envKey);
  const validation = parseAndValidateRSAPrivateKey(envKey);

  if (validation.ok) {
    return {
      configured: true,
      normalized: true,
      keyType: "RSA",
      algorithm: "RS256",
      keyVersion,
      keyBits: validation.keyBits,
      publicKeyPem: validation.publicKeyPem,
      publicKeyFingerprint: validation.publicKeyFingerprint,
      import: "success",
      source: "environment"
    };
  }

  return {
    configured: true,
    normalized: Boolean(normalized),
    keyType: validation.keyType || "UNKNOWN",
    algorithm: "RS256",
    keyVersion,
    keyBits: null,
    publicKeyPem: null,
    publicKeyFingerprint: null,
    import: "failed",
    errorType: validation.errorType || "INVALID_KEY_FORMAT",
    error: validation.error
  };
}

/**
 * Exporta apenas a chave pública PEM e fingerprint SHA-256 (nunca expõe chave privada)
 */
export function getAGTPublicKeyInfo() {
  const diag = getAGTKeyDiagnostic();
  const keyVersion = getAGTKeyVersion();
  if (diag.configured && diag.publicKeyPem) {
    return {
      configured: true,
      source: "environment",
      algorithm: "RS256",
      keyVersion,
      keyBits: diag.keyBits,
      fingerprint: diag.publicKeyFingerprint,
      publicKeyPem: diag.publicKeyPem,
    };
  }
  const signing = getAGTSigningKey();
  const meta = extractPublicKeyMetadata(signing.key);
  return {
    configured: Boolean(signing.configured),
    source: signing.source,
    algorithm: "RS256",
    keyVersion,
    keyBits: meta.keyBits || 2048,
    fingerprint: meta.publicKeyFingerprint,
    publicKeyPem: meta.publicKeyPem,
    warning: signing.configured ? null : "Chave temporária de homologação local (defina AGT_PRIVATE_KEY no servidor antes da submissão oficial à AGT).",
  };
}

/**
 * Verifica assinatura JWS RS256 usando a chave pública correspondente
 */
export function verifyRS256(jwsToken, overridePublicKeyPem = null) {
  try {
    let publicPem = overridePublicKeyPem ? normalizeKey(overridePublicKeyPem) : null;
    if (!publicPem) {
      const info = getAGTPublicKeyInfo();
      publicPem = info.publicKeyPem;
    }
    if (!publicPem) {
      return { valid: false, error: "Chave pública RSA indisponível para verificação." };
    }
    const decoded = verify(jwsToken, publicPem, { algorithms: ["RS256"] });
    return { valid: true, decoded };
  } catch (err) {
    return { valid: false, error: err.message };
  }
}

/**
 * Obtém a chave de assinatura AGT de forma segura, isolada e resiliente
 */
export function getAGTSigningKey() {
  const envKey = process.env.AGT_PRIVATE_KEY || process.env.AGT_PRIVATE_KEY_BASE64 || process.env.PRIVATE_KEY;
  const validation = parseAndValidateRSAPrivateKey(envKey);

  if (validation.ok) {
    return {
      key: validation.keyObj,
      pem: validation.pem,
      source: "environment",
      configured: true
    };
  }

  // Se a chave configurada for inválida ou não existir, geramos uma chave temporária para homologação / staging
  if (!fallbackPrivateKeyObj) {
    if (envKey && envKey.trim().length > 0) {
      console.warn(`⚠️ [AGT-RS256-SIGNER] AGT_PRIVATE_KEY inválida (${validation.errorType}: ${validation.error}). A utilizar chave RSA temporária de 2048-bit para manter o sistema operacional.`);
    } else {
      console.warn("⚠️ [AGT-RS256-SIGNER] AGT_PRIVATE_KEY não configurada. A utilizar chave RSA temporária de 2048-bit de homologação.");
    }

    try {
      const { privateKey } = crypto.generateKeyPairSync("rsa", {
        modulusLength: 2048,
        privateKeyEncoding: {
          type: "pkcs8",
          format: "pem"
        }
      });
      fallbackPrivateKeyPem = privateKey;
      fallbackPrivateKeyObj = crypto.createPrivateKey(privateKey);
    } catch (err) {
      console.error("[AGT-RS256-SIGNER] Erro crítico ao gerar chave RSA de fallback:", err.message);
      throw new Error(`Falha ao inicializar motor criptográfico AGT: ${err.message}`);
    }
  }

  return {
    key: fallbackPrivateKeyObj,
    pem: fallbackPrivateKeyPem,
    source: "fallback",
    configured: false,
    warning: validation.error
  };
}

/**
 * Alias compatível com chamadas existentes
 */
export function getPrivateKey() {
  const signingKey = getAGTSigningKey();
  return signingKey.key;
}

/**
 * Função principal para assinar payload usando RS256 do jsonwebtoken
 * @param {object} payload - O payload a ser assinado
 * @returns {string} Assinatura compacta JWS em formato String
 */
export function signRS256(payload) {
  try {
    const signingKey = getAGTSigningKey();
    return sign(payload, signingKey.key, {
      algorithm: "RS256",
      noTimestamp: true
    });
  } catch (error) {
    console.error("[AGT-RS256-SIGNER] Erro ao assinar payload:", error.message);
    throw new Error(`Falha no processo de assinatura digital RS256: ${error.message}`);
  }
}
