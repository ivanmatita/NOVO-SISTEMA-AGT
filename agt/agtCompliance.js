import crypto from 'crypto';

export const AGT_ENDPOINTS = {
  homologacao: {
    baseUrl: 'https://sifphml.minfin.gov.ao/sigt/fe/v1',
    portalUrl: 'https://portaldoparceiro.hml.minfin.gov.ao/',
  },
  producao: {
    baseUrl: 'https://sifp.minfin.gov.ao/sigt/fe/v1',
    portalUrl: 'https://portaldoparceiro.minfin.gov.ao/',
  },
};

export const AGT_DOCUMENT_STATES = {
  RASCUNHO: 'Rascunho',
  EMITIDO: 'Emitido',
  PENDENTE_TRANSMISSAO: 'Pendente de transmissão',
  TRANSMITIDO: 'Transmitido',
  EM_PROCESSAMENTO: 'Em processamento',
  VALIDADO_AGT: 'Validado pela AGT',
  REJEITADO_AGT: 'Rejeitado pela AGT',
  EM_CONTINGENCIA: 'Em contingência',
  REGULARIZADO: 'Regularizado',
};

export function resolveAgtEnvironment(overrideEnv) {
  const raw = String(
    overrideEnv ||
      process.env.AGT_ENVIRONMENT ||
      process.env.VITE_AGT_MODE ||
      process.env.AGT_MODE ||
      process.env.VITE_APP_ENV ||
      'homologacao'
  )
    .toLowerCase()
    .trim();

  if (raw === 'producao' || raw === 'production' || raw === 'prod' || raw === 'live') {
    return 'producao';
  }
  return 'homologacao';
}

export function getAgtBaseUrl(overrideEnv) {
  const env = resolveAgtEnvironment(overrideEnv);
  if (env === 'producao') {
    return (process.env.AGT_PROD_BASE_URL || AGT_ENDPOINTS.producao.baseUrl).replace(/\/+$/, '');
  }
  return (process.env.AGT_HML_BASE_URL || process.env.AGT_BASE_URL || AGT_ENDPOINTS.homologacao.baseUrl).replace(/\/+$/, '');
}

export function getAgtSchemaVersion() {
  return String(process.env.AGT_SCHEMA_VERSION || '2.0').trim();
}

export function getAgtCredentials() {
  const username = (process.env.AGT_USERNAME || process.env.AGT_API_USERNAME || '').trim();
  const password = (process.env.AGT_PASSWORD || process.env.AGT_API_PASSWORD || '').trim();
  const clientId = (process.env.AGT_CLIENT_ID || '').trim();
  const hasBasicAuth = Boolean(username && password);
  return {
    username,
    password,
    clientId,
    configured: hasBasicAuth,
  };
}

export function getSoftwareValidationNumber() {
  const raw = (process.env.AGT_SOFTWARE_VALIDATION_NUMBER || process.env.SOFTWARE_VALIDATION_NUMBER || '').trim();
  if (!raw || raw === '123456789' || raw === 'C_XXX' || raw === 'C_134') return '';
  return raw;
}

export function getSoftwareInfoDetail() {
  const validationNo = getSoftwareValidationNumber();
  const detail = {
    productId: (process.env.AGT_PRODUCT_ID || 'IMATEC SOFTWARE').trim(),
    productVersion: (process.env.AGT_PRODUCT_VERSION || '2.0.0').trim(),
  };
  if (validationNo) {
    detail.softwareValidationNumber = validationNo;
  }
  return detail;
}

export function round10(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 1e10) / 1e10;
}

export function round2(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function getSupabaseEnvForRequest(req) {
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').toLowerCase();
  const appEnv = String(process.env.VITE_APP_ENV || process.env.VERCEL_GIT_COMMIT_REF || '').toLowerCase();
  const urlEnv = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').toLowerCase();
  const isStaging =
    host.includes('staging') ||
    host.includes('teste') ||
    host.includes('homologacao') ||
    appEnv.includes('staging') ||
    appEnv.includes('teste') ||
    urlEnv.includes('sfnibpxfevhelaikqbiq');

  if (isStaging) {
    return {
      isStaging: true,
      url: 'https://sfnibpxfevhelaikqbiq.supabase.co',
      serviceRoleKey:
        process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY ||
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNmbmlicHhmZXZoZWxhaWtxYmlxIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4NzA1MDI4OCwiZXhwIjoyMTAyNjI2Mjg4fQ.4wVvNNMK8dUTUXsQ8LklD4OBHa-s02VPlY7H0gC0cbw',
    };
  }
  return {
    isStaging: false,
    url: (process.env.SUPABASE_URL || 'https://nawqfidnawokqaheqvar.supabase.co').trim(),
    serviceRoleKey: (
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5hd3FmaWRuYXdva3FhaGVxdmFyIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3ODIxODE0NiwiZXhwIjoyMDkzNzk0MTQ2fQ.ToB7OlAF5FDHEKZMAZLmbvLtHb250qiVFmOUQm1VaOo'
    ).trim(),
  };
}

export function buildComplianceStatusSnapshot(keyDiag) {
  const environment = resolveAgtEnvironment();
  const creds = getAgtCredentials();
  const softwareDetail = getSoftwareInfoDetail();
  const certified = Boolean(softwareDetail.softwareValidationNumber);
  return {
    producer: {
      name: 'IMATEC Angola',
      productId: softwareDetail.productId,
      productVersion: softwareDetail.productVersion,
      softwareValidationNumber: softwareDetail.softwareValidationNumber || null,
      certified,
      certificationStatus: certified ? 'CERTIFICADO_OFICIAL' : 'PENDENTE_HOMOLOGACAO_AGT',
    },
    environment,
    endpointBaseUrl: getAgtBaseUrl(environment),
    portalUrl: AGT_ENDPOINTS[environment].portalUrl,
    schemaVersion: getAgtSchemaVersion(),
    credentialsConfigured: creds.configured,
    privateKeyConfigured: Boolean(keyDiag?.configured),
    publicKeyVersion: keyDiag?.keyVersion || 'V1',
    algorithm: keyDiag?.algorithm || 'RS256',
    publicKeyFingerprint: keyDiag?.publicKeyFingerprint || null,
    keyBits: keyDiag?.keyBits || null,
    allowFakeSimulation: false,
    readyForAgtHomologation: Boolean(creds.configured && keyDiag?.configured),
    pendingRequirements: [
      ...(!creds.configured ? ['Credenciais oficiais da API AGT (AGT_USERNAME / AGT_PASSWORD) não configuradas no servidor Vercel'] : []),
      ...(!keyDiag?.configured ? ['Chave privada RSA >=2048 bits do produtor não configurada em AGT_PRIVATE_KEY'] : []),
      ...(!certified ? ['Número oficial de certificação do software (AGT_SOFTWARE_VALIDATION_NUMBER) ainda não atribuído pela AGT'] : []),
    ],
    timestamp: new Date().toISOString(),
  };
}
