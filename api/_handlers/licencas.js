/**
 * api/licencas.js
 * Handler Serverless de Gestão, Solicitação, Consumo e Aprovação de Licenças SaaS.
 * 100% Nativo, isolamento multi-tenant seguro e auditoria completa.
 */

import { getEnvConfig, setCORS } from '../_env.js';
import { authenticateRequest } from '../_auth.js';
import {
  fetchOfficialPlansCatalog,
  getCompanyBillingSnapshot,
  ensureBillingThresholdAlerts,
  OFFICIAL_PLAN_CATALOG,
  resolvePlanPrice,
  resolvePlanSpec
} from '../_billingControl.js';

export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  const config = getEnvConfig(req);
  const host = req.headers?.host || 'localhost';
  let pathname = '';
  let searchParams = new URLSearchParams();

  try {
    const url = new URL(req.url || '', `http://${host}`);
    pathname = url.pathname;
    searchParams = url.searchParams;
  } catch (e) {
    pathname = req.url || '';
  }

  // Endpoint público para consulta dos 4 planos comerciais oficiais (Fonte Única Supabase)
  if ((pathname === '/api/planos' || pathname.startsWith('/api/planos')) && req.method === 'GET') {
    const plans = await fetchOfficialPlansCatalog(config, `Bearer ${config.serviceRoleKey}`);
    return res.status(200).json(Array.isArray(plans) && plans.length > 0 ? plans : OFFICIAL_PLAN_CATALOG);
  }

  const auth = await authenticateRequest(req);
  if (!auth.authenticated) {
    return res.status(401).json({ error: auth.message || 'Não autenticado.' });
  }

  const { user, empresa_id, isSuperAdmin } = auth;
  const srvAuth = `Bearer ${config.serviceRoleKey}`;

  // --- GET /api/licencas e /api/licencas/consumo ---------------------------------
  if (req.method === 'GET') {
    try {
      const reqEmpId = searchParams.get('empresa_id');
      if (!isSuperAdmin && reqEmpId && empresa_id && String(reqEmpId) !== String(empresa_id)) {
        return res.status(403).json({
          error: 'Acesso negado: não é permitido consultar licenças ou faturação de outra empresa.',
          code: 'FORBIDDEN_CROSS_TENANT'
        });
      }

      if (pathname.includes('/consumo')) {
        const targetId = isSuperAdmin ? (reqEmpId || empresa_id) : empresa_id;
        if (!targetId) return res.status(400).json({ error: 'Empresa não identificada.' });
        const snapshot = await getCompanyBillingSnapshot(targetId, config, srvAuth);
        if (snapshot && snapshot.alerta_limiar !== 'NORMAL') {
          ensureBillingThresholdAlerts(targetId, snapshot, config, srvAuth, user?.email || 'Sistema IMATEC').catch(() => {});
        }
        return res.status(200).json({
          empresa_id: targetId,
          billing_metrics: snapshot,
          official_plans: await fetchOfficialPlansCatalog(config, srvAuth)
        });
      }

      if (isSuperAdmin && !reqEmpId) {
        const licRes = await fetch(
          `${config.supabaseUrl}/rest/v1/licencas_empresas?select=*,empresas(id,nome,nome_empresa,nif,email,telefone)&order=created_at.desc`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': srvAuth } }
        );
        const allLicencas = await licRes.json();

        const histRes = await fetch(
          `${config.supabaseUrl}/rest/v1/historico_licencas?select=*&order=created_at.desc&limit=50`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': srvAuth } }
        );
        const historico = await histRes.json();

        return res.status(200).json({
          isSuperAdmin: true,
          licencas: Array.isArray(allLicencas) ? allLicencas : [],
          historico: Array.isArray(historico) ? historico : []
        });
      } else {
        const targetId = isSuperAdmin ? (reqEmpId || empresa_id) : empresa_id;
        if (!targetId) {
          return res.status(400).json({ error: 'Empresa não associada a este utilizador.' });
        }

        const [licRes, histRes, snapshot, officialPlans] = await Promise.all([
          fetch(
            `${config.supabaseUrl}/rest/v1/licencas_empresas?empresa_id=eq.${targetId}&select=*&order=created_at.desc&limit=1`,
            { headers: { 'apikey': config.serviceRoleKey, 'Authorization': srvAuth } }
          ),
          fetch(
            `${config.supabaseUrl}/rest/v1/historico_licencas?empresa_id=eq.${targetId}&select=*&order=created_at.desc&limit=30`,
            { headers: { 'apikey': config.serviceRoleKey, 'Authorization': srvAuth } }
          ),
          getCompanyBillingSnapshot(targetId, config, srvAuth),
          fetchOfficialPlansCatalog(config, srvAuth)
        ]);

        const licList = await licRes.json();
        const minhaLicenca = Array.isArray(licList) && licList.length > 0 ? licList[0] : null;
        const historico = await histRes.json();

        if (snapshot && snapshot.alerta_limiar !== 'NORMAL') {
          ensureBillingThresholdAlerts(targetId, snapshot, config, srvAuth, user?.email || 'Sistema IMATEC').catch(() => {});
        }

        return res.status(200).json({
          isSuperAdmin: Boolean(isSuperAdmin),
          licenca: minhaLicenca,
          billing_metrics: snapshot,
          official_plans: officialPlans,
          historico: Array.isArray(historico) ? historico : []
        });
      }
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // --- POST /api/licencas/solicitar -------------------------------------------
  if (pathname.includes('solicitar') && req.method === 'POST') {
    try {
      if (!empresa_id) {
        return res.status(400).json({ error: 'Empresa não identificada.' });
      }

      const { plano = 'basico', tipo_licenca, valor = 0, valor_licenca, observacao = '', observacoes = '', periodo = 'Mensal', periodo_meses = 1 } = req.body || {};
      const catalog = await fetchOfficialPlansCatalog(config, srvAuth);
      const planSpec = resolvePlanSpec(tipo_licenca || plano || 'Básico', '', catalog);
      const targetPlano = planSpec.nome;
      const targetValor = Number(valor_licenca || valor || resolvePlanPrice(planSpec, periodo) || 0);
      const targetObs = observacao || observacoes || '';
      const nowIso = new Date().toISOString();

      const curLicRes = await fetch(
        `${config.supabaseUrl}/rest/v1/licencas_empresas?empresa_id=eq.${empresa_id}&select=*&limit=1`,
        { headers: { 'apikey': config.serviceRoleKey, 'Authorization': srvAuth } }
      );
      const curLicRows = await curLicRes.json().catch(() => []);
      const curLic = Array.isArray(curLicRows) && curLicRows[0] ? curLicRows[0] : null;
      const curStatus = String(curLic?.status_licenca || curLic?.estado || '').toLowerCase();
      const currentlyActive = curLic?.licenca_ativa === true || ['ativa', 'active', 'trial', 'em_teste'].includes(curStatus);

      if (!currentlyActive) {
        await fetch(
          `${config.supabaseUrl}/rest/v1/licencas_empresas?empresa_id=eq.${empresa_id}`,
          {
            method: 'PATCH',
            headers: {
              'apikey': config.serviceRoleKey,
              'Authorization': srvAuth,
              'Content-Type': 'application/json',
              'Prefer': 'return=representation'
            },
            body: JSON.stringify({
              plano: targetPlano,
              tipo_plano: targetPlano,
              tipo_licenca: targetPlano,
              valor_licenca: targetValor,
              estado: 'pendente_ativacao',
              status_licenca: 'pendente_ativacao',
              solicitante_id: user.id,
              solicitante_email: user.email,
              data_solicitacao: nowIso,
              observacoes_admin: targetObs,
              updated_at: nowIso
            })
          }
        );
      }

      const acaoNome = currentlyActive ? 'SOLICITACAO_UPGRADE' : 'solicitacao';
      await fetch(`${config.supabaseUrl}/rest/v1/historico_licencas`, {
        method: 'POST',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': srvAuth,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([{
          empresa_id,
          plano: targetPlano,
          acao: acaoNome,
          status: 'PENDENTE',
          descricao: `${currentlyActive ? 'Solicitação de Upgrade' : 'Solicitação de ativação'} (${targetPlano}, ${periodo}). Valor: ${Number(targetValor).toLocaleString('pt-AO')} AOA. ${targetObs}`.trim(),
          motivo: targetObs || (currentlyActive ? `Pedido de Upgrade para ${targetPlano}` : 'Ativação inicial'),
          usuario: user.email,
          alterado_por: user.email,
          metadata: {
            status: 'PENDENTE',
            requested_plan: targetPlano,
            periodo,
            periodo_meses,
            valor: targetValor,
            limite_faturacao: planSpec.limite_faturacao,
            observacoes: targetObs,
            solicitante: user.email
          },
          created_at: nowIso
        }])
      });

      return res.status(200).json({
        success: true,
        message: currentlyActive
          ? `Pedido de upgrade para o plano ${targetPlano} registado com sucesso e em aguardo de aprovação.`
          : 'Solicitação de ativação enviada com sucesso.',
        estado: currentlyActive ? 'upgrade_pendente' : 'pendente_ativacao',
        plano_solicitado: targetPlano,
        valor: targetValor
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // --- POST /api/licencas/comprovativo -----------------------------------------
  if (pathname.includes('comprovativo') && req.method === 'POST') {
    try {
      if (!empresa_id) {
        return res.status(400).json({ error: 'Empresa não identificada.' });
      }

      const { comprovativo_url, comprovativo_nome, valor = 0, montante, banco, numero_transacao } = req.body || {};
      const targetValor = montante || valor || 0;
      const nowIso = new Date().toISOString();

      await fetch(
        `${config.supabaseUrl}/rest/v1/licencas_empresas?empresa_id=eq.${empresa_id}`,
        {
          method: 'PATCH',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': srvAuth,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            comprovativo_url: comprovativo_url || null,
            comprovativo_nome: comprovativo_nome || `${banco || 'Banco'}_${numero_transacao || 'comp'}`,
            comprovativo_data: nowIso,
            estado: 'comprovativo_enviado',
            status_licenca: 'comprovativo_enviado',
            solicitante_id: user.id,
            solicitante_email: user.email,
            updated_at: nowIso
          })
        }
      );

      await fetch(`${config.supabaseUrl}/rest/v1/historico_licencas`, {
        method: 'POST',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': srvAuth,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([{
          empresa_id,
          acao: 'comprovativo_enviado',
          descricao: `Comprovativo de pagamento enviado. Banco: ${banco || 'N/D'}, Transação: ${numero_transacao || 'N/D'}, Montante: ${targetValor} AOA.`,
          usuario: user.email,
          metadata: { comprovativo_url, comprovativo_nome, banco, numero_transacao, valor: targetValor }
        }])
      });

      return res.status(200).json({
        success: true,
        message: 'Comprovativo enviado com sucesso. Aguardando aprovação do Administrador Global.',
        estado: 'comprovativo_enviado'
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // --- POST /api/licencas/aprovar OU /api/licencas/acao (ADMIN GLOBAL ONLY) -----
  if ((pathname.includes('aprovar') || pathname.includes('acao')) && req.method === 'POST') {
    try {
      if (!isSuperAdmin) {
        return res.status(403).json({
          error: 'Acesso negado: Apenas o Administrador Global do Sistema pode aprovar ou gerir licenças.',
          code: 'APENAS_ADMIN_GLOBAL'
        });
      }

      const {
        empresa_id: targetEmpresaIdBody,
        id: licenseId,
        acao = 'activar',
        plano = 'Profissional',
        periodo_meses = 1,
        valor = 0,
        motivo = '',
        referencia_pagamento = '',
        observacao = '',
        observacoes = ''
      } = req.body || {};

      let targetEmpresaId = targetEmpresaIdBody;

      if (!targetEmpresaId && licenseId) {
        const checkLic = await fetch(
          `${config.supabaseUrl}/rest/v1/licencas_empresas?id=eq.${licenseId}&select=empresa_id&limit=1`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': srvAuth } }
        );
        const licData = await checkLic.json();
        if (Array.isArray(licData) && licData.length > 0) {
          targetEmpresaId = licData[0].empresa_id;
        }
      }

      if (!targetEmpresaId) {
        return res.status(400).json({ error: 'empresa_id ou licença válida é obrigatória.' });
      }

      const now = new Date();
      const nowIso = now.toISOString();

      if (acao === 'activar' || acao === 'aprovar' || acao === 'aprovar_upgrade') {
        const catalog = await fetchOfficialPlansCatalog(config, srvAuth);
        const planSpec = resolvePlanSpec(plano, '', catalog);
        const resolvedPlano = planSpec.nome;
        const resolvedValor = Number(valor || resolvePlanPrice(planSpec, Number(periodo_meses) >= 12 ? 'Anual' : Number(periodo_meses) >= 3 ? 'Trimestral' : 'Mensal'));
        const dataInicio = now.toISOString().split('T')[0];
        const dataFimDate = new Date(now.getTime() + (Number(periodo_meses) || 1) * 30 * 24 * 60 * 60 * 1000);
        const dataFim = dataFimDate.toISOString().split('T')[0];

        await fetch(
          `${config.supabaseUrl}/rest/v1/licencas_empresas?empresa_id=eq.${targetEmpresaId}`,
          {
            method: 'PATCH',
            headers: {
              'apikey': config.serviceRoleKey,
              'Authorization': srvAuth,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              plano: resolvedPlano,
              tipo_plano: resolvedPlano,
              tipo_licenca: resolvedPlano,
              estado: 'ativa',
              status_licenca: 'ativa',
              ativo: true,
              licenca_ativa: true,
              producao_elegivel: true,
              valor_licenca: resolvedValor,
              data_inicio: dataInicio,
              data_fim: dataFim,
              data_validade: dataFim,
              data_expiracao: dataFimDate.toISOString(),
              data_pagamento: nowIso,
              aprovado_por: user.email,
              data_aprovacao: nowIso,
              observacoes_admin: observacao || observacoes || motivo || 'Aprovado pelo Administrador Global',
              updated_at: nowIso
            })
          }
        );

        await fetch(
          `${config.supabaseUrl}/rest/v1/empresas?id=eq.${targetEmpresaId}`,
          {
            method: 'PATCH',
            headers: {
              'apikey': config.serviceRoleKey,
              'Authorization': srvAuth,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              plano: resolvedPlano,
              status_licenca: 'ATIVA',
              licenca_ativa: true,
              ativo: true,
              producao_elegivel: true,
              data_expiracao_licenca: dataFimDate.toISOString(),
              updated_at: nowIso
            })
          }
        );

        await fetch(`${config.supabaseUrl}/rest/v1/historico_licencas`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': srvAuth,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            plano: resolvedPlano,
            data_inicio: dataInicio,
            data_fim: dataFim,
            acao: acao === 'aprovar_upgrade' ? 'UPGRADE_APROVADO' : 'aprovacao',
            status: 'RESOLVIDO',
            descricao: `Licença APROVADA pelo Administrador Global (${user.email}). Plano: ${resolvedPlano}, Período: ${periodo_meses} meses.`,
            usuario: user.email,
            alterado_por: user.email,
            metadata: {
              aprovado_por: user.email,
              referencia_pagamento,
              valor: resolvedValor,
              periodo_meses,
              producao_elegivel: true
            },
            created_at: nowIso
          }])
        });

        return res.status(200).json({
          success: true,
          message: 'Licença aprovada e sincronizada com sucesso!',
          licenca: {
            estado: 'ativa',
            plano: resolvedPlano,
            valor_licenca: resolvedValor,
            data_inicio: dataInicio,
            data_fim: dataFim,
            producao_elegivel: true
          }
        });
      } else if (acao === 'bloquear' || acao === 'suspender') {
        await fetch(
          `${config.supabaseUrl}/rest/v1/licencas_empresas?empresa_id=eq.${targetEmpresaId}`,
          {
            method: 'PATCH',
            headers: {
              'apikey': config.serviceRoleKey,
              'Authorization': srvAuth,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              estado: 'suspensa',
              status_licenca: 'suspensa',
              ativo: false,
              licenca_ativa: false,
              motivo_rejeicao: motivo || 'Suspensão pelo Administrador Global',
              updated_at: nowIso
            })
          }
        );

        await fetch(`${config.supabaseUrl}/rest/v1/historico_licencas`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': srvAuth,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            acao: 'suspensao',
            descricao: `Licença BLOQUEADA/SUSPENSA por ${user.email}. Motivo: ${motivo || 'N/D'}`,
            usuario: user.email,
            motivo
          }])
        });

        return res.status(200).json({ success: true, message: 'Licença suspensa com sucesso.', estado: 'suspensa' });
      } else if (acao === 'rejeitar' || acao === 'rejeitar_upgrade') {
        if (acao !== 'rejeitar_upgrade') {
          await fetch(
            `${config.supabaseUrl}/rest/v1/licencas_empresas?empresa_id=eq.${targetEmpresaId}`,
            {
              method: 'PATCH',
              headers: {
                'apikey': config.serviceRoleKey,
                'Authorization': srvAuth,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                estado: 'rejeitada',
                status_licenca: 'rejeitada',
                motivo_rejeicao: motivo || 'Comprovativo rejeitado',
                updated_at: nowIso
              })
            }
          );
        }

        await fetch(`${config.supabaseUrl}/rest/v1/historico_licencas`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': srvAuth,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            acao: acao === 'rejeitar_upgrade' ? 'REJEICAO_UPGRADE' : 'rejeicao',
            status: 'REJEITADO',
            descricao: `${acao === 'rejeitar_upgrade' ? 'Pedido de Upgrade' : 'Solicitação'} REJEITADA por ${user.email}. Motivo: ${motivo || 'N/D'}`,
            usuario: user.email,
            alterado_por: user.email,
            motivo,
            created_at: nowIso
          }])
        });

        return res.status(200).json({ success: true, message: 'Solicitação rejeitada.', estado: 'rejeitada' });
      }

      return res.status(400).json({ error: 'Ação não reconhecida.' });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  return res.status(404).json({ error: 'Rota não encontrada.' });
}
