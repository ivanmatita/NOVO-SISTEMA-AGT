import dotenv from "dotenv";
import { getAgtBaseUrl, getAgtCredentials, resolveAgtEnvironment } from "./agtCompliance.js";

dotenv.config();

function getAuthHeaders(environment) {
  const creds = getAgtCredentials();
  const bearer = (process.env.AGT_BEARER_TOKEN || "").trim();
  const headers = {
    "Accept": "application/json",
    "X-Environment": environment === "producao" ? "PRODUCTION" : "HOMOLOGATION",
  };
  if (creds.configured) {
    const auth = Buffer.from(`${creds.username}:${creds.password}`).toString("base64");
    headers["Authorization"] = `Basic ${auth}`;
  } else if (bearer) {
    headers["Authorization"] = `Bearer ${bearer}`;
  }
  if (creds.clientId) {
    headers["X-Client-Id"] = creds.clientId;
  }
  return headers;
}

function isAuthenticatedConfigured() {
  const creds = getAgtCredentials();
  const bearer = (process.env.AGT_BEARER_TOKEN || "").trim();
  return creds.configured || Boolean(bearer);
}

function resolveFullUrl(endpointOrUrl, overrideEnv) {
  const baseUrl = getAgtBaseUrl(overrideEnv);
  if (!endpointOrUrl) {
    return process.env.AGT_VALIDATION_URL || `${baseUrl}/validarDocumento`;
  }
  if (endpointOrUrl.startsWith("http://") || endpointOrUrl.startsWith("https://")) {
    return endpointOrUrl;
  }
  const cleanPath = endpointOrUrl.startsWith("/") ? endpointOrUrl : `/${endpointOrUrl}`;
  return `${baseUrl}${cleanPath}`;
}

/**
 * Valida o estado de um NIF junto da AGT
 * Não simula aprovação quando credenciais oficiais estão ausentes.
 */
export async function validateNif(nif, options = {}) {
  const cleanNif = String(nif || "").trim();
  if (!cleanNif) {
    return { valido: false, estado: "INVALIDO", mensagem: "NIF não fornecido." };
  }

  // Formato angolano básico: 9 a 15 caracteres alfanuméricos válidos antes de consultar AGT
  if (cleanNif === "999999999") {
    return {
      valido: true,
      estado: "CONSUMIDOR_FINAL",
      mensagem: "NIF genérico de Consumidor Final aceite localmente."
    };
  }

  const env = resolveAgtEnvironment(options.environment);
  if (!isAuthenticatedConfigured()) {
    return {
      valido: false,
      pendingCredentials: true,
      estado: "PENDENTE_CREDENCIAIS_AGT",
      mensagem: `Validação remota do NIF ${cleanNif} requer credenciais oficiais da AGT configuradas no servidor (${env}).`
    };
  }

  const baseUrl = getAgtBaseUrl(env);
  const url = `${baseUrl}/validarNif/${encodeURIComponent(cleanNif)}`;
  const timeoutMs = Number(process.env.AGT_TIMEOUT || 10000);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: getAuthHeaders(env),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      return {
        valido: false,
        estado: "ERRO_AGT",
        status: response.status,
        mensagem: `Erro AGT (${response.status}): ${errorText || response.statusText}`
      };
    }

    const data = await response.json();
    return {
      valido: data.activo === true,
      estado: data.estado || (data.activo ? "ACTIVO" : "INACTIVO"),
      mensagem: data.mensagem || ""
    };
  } catch (err) {
    clearTimeout(timeoutId);
    return {
      valido: false,
      transient: true,
      estado: "FALHA_COMUNICACAO",
      mensagem: `Falha de comunicação com AGT: ${err.message}`
    };
  }
}

/**
 * Cliente HTTP GET para a API oficial da AGT Angola
 */
export async function getFromAGT(endpointOrUrl = null, options = {}) {
  const env = resolveAgtEnvironment(options.environment);
  const url = resolveFullUrl(endpointOrUrl || process.env.AGT_STATUS_URL || "/consultarFactura", env);

  if (!isAuthenticatedConfigured()) {
    return {
      success: false,
      status: 503,
      pendingCredentials: true,
      errorType: "CREDENTIALS_MISSING",
      environment: env,
      endpoint: url,
      error: "Credenciais oficiais da API AGT (AGT_USERNAME / AGT_PASSWORD) não configuradas no servidor."
    };
  }

  const maxRetries = Number(process.env.AGT_RETRY_COUNT || 3);
  const timeoutMs = Number(process.env.AGT_TIMEOUT || 15000);
  let attempt = 0;
  let lastError = null;

  while (attempt < maxRetries) {
    attempt++;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: getAuthHeaders(env),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        if ([400, 401, 403, 404, 422].includes(response.status)) {
          return {
            success: false,
            status: response.status,
            transient: false,
            error: `Erro AGT ${response.status}: ${errText || response.statusText}`
          };
        }
        throw new Error(`Erro AGT ${response.status}: ${errText || response.statusText}`);
      }

      const data = await response.json();
      return { success: true, status: response.status, environment: env, data };
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
  }

  return {
    success: false,
    status: 503,
    transient: true,
    environment: env,
    error: lastError?.message || "Falha de comunicação com o serviço AGT"
  };
}

/**
 * Cliente HTTP POST para a API oficial da AGT Angola (Homologação vs Produção)
 * Nunca simula respostas de sucesso/aprovação quando faltam credenciais.
 */
export async function postToAGT(arg1, arg2, options = {}) {
  let payload, url;
  if (typeof arg1 === "string" && (arg1.startsWith("/") || arg1.startsWith("http"))) {
    url = arg1;
    payload = arg2;
  } else {
    payload = arg1;
    url = arg2;
  }

  const env = resolveAgtEnvironment(options.environment);
  const fullUrl = resolveFullUrl(url, env);

  if (!isAuthenticatedConfigured()) {
    return {
      success: false,
      status: 503,
      pendingCredentials: true,
      errorType: "CREDENTIALS_MISSING",
      environment: env,
      endpoint: fullUrl,
      error: "Credenciais oficiais da API AGT (AGT_USERNAME / AGT_PASSWORD) não configuradas no servidor. Nenhuma submissão foi simulada."
    };
  }

  const maxRetries = Number(process.env.AGT_RETRY_COUNT || 3);
  const timeoutMs = Number(process.env.AGT_TIMEOUT || 15000);
  let attempt = 0;
  let lastError = null;

  while (attempt < maxRetries) {
    attempt++;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(fullUrl, {
        method: "POST",
        headers: {
          ...getAuthHeaders(env),
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const isJson = response.headers.get("content-type")?.includes("application/json");

      if (!response.ok) {
        if (isJson && [400, 401, 403, 422, 429].includes(response.status)) {
          const jsonData = await response.json().catch(() => ({}));
          let errMsg = `Erro AGT (${response.status})`;
          if (Array.isArray(jsonData.errorList) && jsonData.errorList.length > 0) {
            errMsg = jsonData.errorList.map(e => `[${e.idError || e.code || "E"}] ${e.descriptionError || e.message}`).join(" | ");
          } else if (jsonData.descriptionError || jsonData.message || jsonData.error) {
            errMsg = `[${jsonData.idError || response.status}] ${jsonData.descriptionError || jsonData.message || jsonData.error}`;
          }
          return {
            success: false,
            status: response.status,
            transient: response.status === 429,
            environment: env,
            data: jsonData,
            error: errMsg
          };
        }

        const errText = await response.text().catch(() => "");
        throw new Error(`Erro AGT ${response.status}: ${errText || response.statusText}`);
      }

      const data = await response.json();
      return { success: true, status: response.status, environment: env, data };
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
  }

  return {
    success: false,
    status: 503,
    transient: true,
    environment: env,
    error: lastError?.message || "Erro persistente de comunicação com a AGT"
  };
}
