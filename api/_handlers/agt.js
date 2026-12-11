/**
 * api/_handlers/agt.js
 * Handler Serverless Unificado para AGT (Conformidade, Séries, Facturação, RSA/JWS, Contingência).
 * Mantém paridade completa com Express server.ts na Vercel.
 */
import { setCORS } from '../_env.js';
import { getAGTKeyDiagnostic } from '../../agt/rs256.signer.js';
import {
  solicitarSerieController,
  validateNifController,
  validateDocumentControllerNew,
  registerInvoiceController,
  consultarFacturaController,
  listarSeriesController,
  obterEstadoController,
  listarFacturasController,
  agtWebhookController,
  agtPublicKeyController,
  agtVerifyJwsController,
  agtComplianceSummaryController,
  agtProcessQueueController,
} from '../../agt/agt.controllers.js';
import { validateDocumentController } from '../../agt/validate-document.controller.js';

export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (typeof req.body === 'string') {
    try { req.body = JSON.parse(req.body); } catch { req.body = {}; }
  }

  const host = req.headers?.host || 'localhost';
  let pathname = '';
  let searchParams = new URLSearchParams();
  try {
    const parsed = new URL(req.url || '', `http://${host}`);
    pathname = parsed.pathname.replace(/\/+$/, '');
    searchParams = parsed.searchParams;
  } catch {
    pathname = String(req.url || '').split('?')[0];
  }
  req.query = Object.fromEntries(searchParams.entries());

  if (pathname === '/api/agt/status-key' || pathname === '/api/agt/key-status') {
    return res.status(200).json(getAGTKeyDiagnostic());
  }
  if (pathname === '/api/agt/public-key') {
    return agtPublicKeyController(req, res);
  }
  if (pathname === '/api/agt/verify-jws' && req.method === 'POST') {
    return agtVerifyJwsController(req, res);
  }
  if (pathname === '/api/agt/compliance-summary') {
    return agtComplianceSummaryController(req, res);
  }
  if (pathname === '/api/agt/solicitar-serie' && req.method === 'POST') {
    return solicitarSerieController(req, res);
  }
  if (pathname === '/api/agt/listar-series' && req.method === 'POST') {
    return listarSeriesController(req, res);
  }
  if (pathname === '/api/agt/register-invoice' && req.method === 'POST') {
    return registerInvoiceController(req, res);
  }
  if (pathname === '/api/agt/consultar-factura' && req.method === 'POST') {
    return consultarFacturaController(req, res);
  }
  if (pathname === '/api/agt/obter-estado' && req.method === 'POST') {
    return obterEstadoController(req, res);
  }
  if (pathname === '/api/agt/listar-facturas' && req.method === 'POST') {
    return listarFacturasController(req, res);
  }
  if (pathname === '/api/agt/validate' && req.method === 'POST') {
    return validateDocumentController(req, res);
  }
  if (pathname === '/api/agt/validate-document' && req.method === 'POST') {
    return validateDocumentControllerNew(req, res);
  }
  if (pathname.startsWith('/api/agt/validate-nif/')) {
    req.params = { nif: decodeURIComponent(pathname.replace('/api/agt/validate-nif/', '')) };
    return validateNifController(req, res);
  }
  if (pathname === '/api/agt/process-queue' && req.method === 'POST') {
    return agtProcessQueueController(req, res);
  }
  if (pathname === '/api/agt/webhook') {
    if (req.method !== 'POST') {
      return res.status(405).json({ success: false, message: 'Método não permitido. Apenas POST.' });
    }
    return agtWebhookController(req, res);
  }

  return res.status(404).json({ success: false, error: `Rota AGT não encontrada: ${pathname}` });
}
