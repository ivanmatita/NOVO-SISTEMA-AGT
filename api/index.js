/**
 * api/index.js
 * Roteador Serverless Unificado para Vercel (Hobby Plan Compliant: 1 Serverless Function).
 * Encaminha todas as chamadas /api/* para os respetivos handlers isolados em api/_handlers/.
 * Preserva 100% dos contratos de API, isolamento multi-tenant e segurança.
 */

import { setCORS } from './_env.js';
import authSaasHandler from './_handlers/auth-saas.js';
import acessosHandler from './_handlers/acessos.js';
import configEmpresaHandler from './_handlers/config-empresa.js';
import crmHandler from './_handlers/crm.js';
import exerciciosFiscaisHandler from './_handlers/exercicios-fiscais.js';
import healthHandler from './_handlers/health.js';
import invoicesHandler from './_handlers/invoices.js';
import licencasHandler from './_handlers/licencas.js';
import migracaoHandler from './_handlers/migracao.js';
import posHandler from './_handlers/pos.js';
import secureClientesHandler from './_handlers/secure-clientes.js';
import secureFornecedoresHandler from './_handlers/secure-fornecedores.js';
import secureLocaisTrabalhoHandler from './_handlers/secure-locais-trabalho.js';
import secureRhHandler from './_handlers/secure-rh.js';
import systemUsersHandler from './_handlers/system-users.js';
import reportsHandler from './_handlers/reports.js';
import accountingHandler from './_handlers/accounting.js';
import userActivitiesHandler from './_handlers/user-activities.js';
import stockSyncHandler from './_handlers/stock-sync.js';
import stockExitHandler from './_handlers/stock-exit.js';
import stockEnterpriseHandler from './_handlers/stock-enterprise.js';
import stockAgentsHandler from './_handlers/stock-agents.js';
import stockProducaoHandler from './_handlers/stock-producao.js';
import schoolHandler from './_handlers/school.js';
import verticalsHandler from './_handlers/verticals.js';
import agtHandler from './_handlers/agt.js';

export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const host = req.headers?.host || 'localhost';
  let pathname = '';
  try {
    const parsedUrl = new URL(req.url || '', `http://${host}`);
    pathname = parsedUrl.pathname;
  } catch (e) {
    pathname = req.url || '';
  }

  // 1. Autenticação e Onboarding SaaS
  if (pathname.startsWith('/api/auth') || pathname === '/api/auth') {
    return authSaasHandler(req, res);
  }

  // 1.5. Gestão Segura de Acessos a Múltiplas Empresas
  if (pathname.startsWith('/api/acessos') || pathname === '/api/acessos') {
    return acessosHandler(req, res);
  }

  // 2. CRM Global (Exclusivo Super Admin / Imatec Angola)
  if (pathname.startsWith('/api/crm') || pathname === '/api/crm') {
    return crmHandler(req, res);
  }

  // 3. Clientes (Multi-tenant Seguro)
  if (pathname.startsWith('/api/secure-clientes') || pathname === '/api/secure-clientes') {
    return secureClientesHandler(req, res);
  }

  // 4. Fornecedores (Multi-tenant Seguro)
  if (pathname.startsWith('/api/secure-fornecedores') || pathname === '/api/secure-fornecedores') {
    return secureFornecedoresHandler(req, res);
  }

  // 5. Locais de Trabalho (Multi-tenant Seguro)
  if (pathname.startsWith('/api/secure-locais-trabalho') || pathname === '/api/secure-locais-trabalho') {
    return secureLocaisTrabalhoHandler(req, res);
  }

  // 6. Recursos Humanos (Colaboradores, Processamento Salarial, Assiduidade, Profissões, Faltas, Rescisões)
  if (
    pathname.startsWith('/api/secure-rh') ||
    pathname.startsWith('/api/employees') ||
    pathname.startsWith('/api/colaboradores') ||
    pathname.startsWith('/api/professions') ||
    pathname.startsWith('/api/profissoes') ||
    pathname.startsWith('/api/labor-terminations') ||
    pathname.startsWith('/api/hr')
  ) {
    return secureRhHandler(req, res);
  }

  // 6. Faturação e Documentos Fiscais
  if (pathname.startsWith('/api/invoices') || pathname === '/api/invoices') {
    return invoicesHandler(req, res);
  }

  // 7. POS, Caixas, Pontos de Venda, Configurações e Autenticação de Operador
  if (
    pathname.startsWith('/api/pos') ||
    pathname.startsWith('/api/pos-auth') ||
    pathname.startsWith('/api/pos-points') ||
    pathname.startsWith('/api/cost-centers') ||
    pathname.startsWith('/api/caixas') ||
    pathname.startsWith('/api/caixa-movements') ||
    pathname.startsWith('/api/pos-user-configs')
  ) {
    return posHandler(req, res);
  }

  // 8. Configurações da Empresa
  if (pathname.startsWith('/api/config-empresa') || pathname === '/api/config-empresa') {
    return configEmpresaHandler(req, res);
  }

  // 9. Exercícios Fiscais
  if (pathname.startsWith('/api/exercicios-fiscais') || pathname === '/api/exercicios-fiscais') {
    return exerciciosFiscaisHandler(req, res);
  }

  // 10. Utilizadores da Empresa
  if (pathname.startsWith('/api/system-users') || pathname === '/api/system-users') {
    return systemUsersHandler(req, res);
  }

  // 11. Licenças SaaS e Planos Centrais
  if (pathname.startsWith('/api/licencas') || pathname === '/api/licencas' || pathname.startsWith('/api/planos') || pathname === '/api/planos') {
    return licencasHandler(req, res);
  }

  // 12. Migração de Empresas (Staging -> Produção)
  if (pathname.startsWith('/api/migracao') || pathname === '/api/migracao') {
    return migracaoHandler(req, res);
  }

  // 12.5. Stock Saída — Vendas e verificação de disponibilidade
  if (pathname.startsWith('/api/stock/exit-sale') || pathname.startsWith('/api/stock/check-stock')) {
    return stockExitHandler(req, res);
  }

  // 12.6. Stock Enterprise — Overview, Operações, Movimentos, Produtos, Transferências, Inventário, Alertas, Configurações
  if (
    pathname === '/api/products' ||
    pathname.startsWith('/api/products/') ||
    pathname.startsWith('/api/stock/overview') ||
    pathname.startsWith('/api/stock/movements') ||
    pathname.startsWith('/api/stock/operation') ||
    pathname.startsWith('/api/stock/transfer') ||
    pathname.startsWith('/api/stock/inventory') ||
    pathname.startsWith('/api/stock/alerts') ||
    pathname.startsWith('/api/stock/settings')
  ) {
    return stockEnterpriseHandler(req, res);
  }

  // 12.6.5. Stock Agentes IA — Equipa Multiagente Gemini
  if (pathname.startsWith('/api/stock/agents')) {
    return stockAgentsHandler(req, res);
  }

  // 12.6.6. Stock Produção — Gestão de Produção & Stock
  if (pathname.startsWith('/api/stock/producoes')) {
    return stockProducaoHandler(req, res);
  }

  // 12.7. Stock — Sincronização Automática Compras → Stock (Idempotente)
  if (pathname.startsWith('/api/stock')) {
    return stockSyncHandler(req, res);
  }

  // 13. Relatórios Fiscais e de Gestão (Profit & Loss / Proveitos e Custos)
  if (pathname.startsWith('/api/reports') || pathname === '/api/reports') {
    return reportsHandler(req, res);
  }

  // 14. Contabilidade Geral (Balancete, Lançamentos, Apuramento IVA, Diários, Pagamentos)
  if (pathname.startsWith('/api/accounting') || pathname === '/api/accounting') {
    return accountingHandler(req, res);
  }

  // 15. Gestão de Atividades e Métricas de Sessão
  if (pathname.startsWith('/api/user-activities') || pathname === '/api/user-activities') {
    return userActivitiesHandler(req, res);
  }

  // 15.5. Gestão Escolar Completa (Alunos, Docentes, Turmas, Propinas, Notas, Seguranças, Projetos, Admin)
  if (pathname.startsWith('/api/school')) {
    return schoolHandler(req, res);
  }

  // 15.6. Farmácia, Agronegócio & Stand Automóvel + Clima Tempo Real Angola
  if (pathname.startsWith('/api/farmacia') || pathname.startsWith('/api/agro') || pathname.startsWith('/api/stand')) {
    return verticalsHandler(req, res);
  }

  // 15.7. Conformidade & Integração AGT Angola (Séries, Faturação Electrónica, RSA/JWS, Monitorização)
  if (pathname.startsWith('/api/agt')) {
    return agtHandler(req, res);
  }

  // 16. Health check e métricas / estatísticas
  if (pathname === '/api/health' || pathname.startsWith('/api/health') || pathname === '/api/stats') {
    return healthHandler(req, res);
  }

  // Fallback 404 JSON explícito para rotas /api/* desconhecidas
  return res.status(404).json({ error: 'Rota API não encontrada', path: pathname });
}
