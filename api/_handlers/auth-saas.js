/**
 * api/auth-saas.js
 * Handler Serverless de Autenticacao e Onboarding SaaS.
 * Cria empresa, utilizador administrador, licenca inicial e acesso ao Staging.
 */

import { getEnvConfig, setCORS } from '../_env.js';
import { authenticateRequest, checkLicenseAccess } from '../_auth.js';
import {
  sendRegistrationConfirmationEmail,
  sendPasswordRecoveryEmail,
  isSmtpConfigured,
  resolveAppUrl
} from '../_emailService.js';

const resendConfirmationRateLimit = new Map();
const forgotPasswordRateLimit = new Map();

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

  // ─── 1. /api/auth/register-saas ──────────────────────────────────────────────
  if (pathname.includes('register-saas') || (req.method === 'POST' && req.body?.formData)) {
    try {
      const { email, password, formData = {} } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ error: 'Email e palavra-passe sao obrigatorios.' });
      }

      const cleanEmail = email.trim().toLowerCase();
      const requestedUsername = (formData.username || cleanEmail.split('@')[0] || '').trim();
      const companyName = (formData.nome_empresa || formData.nome || `Empresa de ${cleanEmail.split('@')[0]}`).trim();
      const adminName = (formData.nome_administrador || formData.nome || companyName).trim();

      // Validacao de NIF (se fornecido)
      const nif = (formData.nif || '').trim();
      if (nif) {
        const nifCheckRes = await fetch(
          `${config.supabaseUrl}/rest/v1/empresas?nif=eq.${nif}&select=id&limit=1`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': `Bearer ${config.serviceRoleKey}` } }
        );
        const nifList = await nifCheckRes.json();
        if (Array.isArray(nifList) && nifList.length > 0) {
          return res.status(400).json({ error: 'Ja existe uma empresa registada com este NIF. Faca login ou contacte o suporte.' });
        }
      }

      // Verificar email duplicado em perfis
      const checkRes = await fetch(
        `${config.supabaseUrl}/rest/v1/perfis?email=eq.${cleanEmail}&select=email&limit=1`,
        { headers: { 'apikey': config.serviceRoleKey, 'Authorization': `Bearer ${config.serviceRoleKey}` } }
      );
      const existingList = await checkRes.json();
      if (Array.isArray(existingList) && existingList.length > 0) {
        return res.status(400).json({ error: 'Este email ja esta registado no sistema. Faca login.' });
      }

      // Criar utilizador em Supabase Auth
      const smtpConfigured = isSmtpConfigured();
      let userId = null;
      const authCreateRes = await fetch(`${config.supabaseUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': `Bearer ${config.serviceRoleKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email: cleanEmail,
          password: password,
          email_confirm: !smtpConfigured,
          user_metadata: { full_name: adminName, role: 'admin' }
        })
      });

      const authData = await authCreateRes.json();

      if (!authCreateRes.ok) {
        const errMsg = (authData.msg || authData.message || authData.error_description || '').toLowerCase();
        if (errMsg.includes('already') || errMsg.includes('exists')) {
          // Recuperar utilizador existente
          const listRes = await fetch(`${config.supabaseUrl}/auth/v1/admin/users?page=1&per_page=1000`, {
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': `Bearer ${config.serviceRoleKey}` }
          });
          const listData = await listRes.json();
          const found = listData?.users?.find(u => u.email?.toLowerCase() === cleanEmail);
          if (found) userId = found.id;
          else return res.status(400).json({ error: authData.msg || authData.message || 'Utilizador ja registado.' });
        } else {
          return res.status(400).json({ error: authData.msg || authData.message || 'Erro ao criar utilizador.' });
        }
      } else {
        userId = authData.id || authData.user?.id;
      }

      // Criar ou recuperar empresa (idempotente por auth_user_id)
      let targetCompanyId = null;
      const compCheckRes = await fetch(
        `${config.supabaseUrl}/rest/v1/empresas?auth_user_id=eq.${userId}&select=id&limit=1`,
        { headers: { 'apikey': config.serviceRoleKey, 'Authorization': `Bearer ${config.serviceRoleKey}` } }
      );
      const existingComp = await compCheckRes.json();

      if (Array.isArray(existingComp) && existingComp.length > 0) {
        // Empresa ja existe — nao duplicar
        targetCompanyId = existingComp[0].id;
      } else {
        const newCompanyId = crypto.randomUUID();
        const trialInicio = new Date().toISOString();
        const trialFim = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(); // Exatamente 14 dias trial

        // Normalização oficial dos 4 planos únicos
        const normalizeOfficialPlan = (raw) => {
          if (!raw) return 'Básico';
          const s = String(raw).trim().toLowerCase();
          if (s.includes('basic') || s.includes('básic') || s.includes('light') || s.includes('start')) return 'Básico';
          if (s.includes('stand') || s.includes('soft') || s.includes('med')) return 'Standard';
          if (s.includes('enter') || s.includes('plat') || s.includes('corp')) return 'Enterprise';
          if (s.includes('prof') || s.includes('silv') || s.includes('gold') || s.includes('pro') || s.includes('avanc')) return 'Profissional';
          return 'Básico';
        };

        const planNameFormatted = normalizeOfficialPlan(formData.plano || formData.pacote_licenca || 'basico');
        const planKeyNorm = planNameFormatted.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

        const PLAN_PRICES = {
          'basico': { mensal: 25000, trimestral: 75000, anual: 270000 },
          'standard': { mensal: 55000, trimestral: 165000, anual: 594000 },
          'profissional': { mensal: 65000, trimestral: 195000, anual: 702000 },
          'enterprise': { mensal: 150000, trimestral: 450000, anual: 1620000 },
        };
        const planPriceConfig = PLAN_PRICES[planKeyNorm] || PLAN_PRICES['basico'];

        const periodicidadeRaw = String(formData.periodicidade_pagamento || 'mensal').toLowerCase();
        let periodicidadeModalidade = 'Mensal';
        let valorTotalContratado = planPriceConfig.mensal;
        if (periodicidadeRaw.includes('trimestral') || periodicidadeRaw.includes('4 vezes') || periodicidadeRaw.includes('2 vezes')) {
          periodicidadeModalidade = 'Trimestral';
          valorTotalContratado = planPriceConfig.trimestral;
        } else if (periodicidadeRaw.includes('anual') || periodicidadeRaw.includes('12 vezes')) {
          periodicidadeModalidade = 'Anual';
          valorTotalContratado = planPriceConfig.anual;
        }

        const companyPayload = {
          id: newCompanyId,
          auth_user_id: userId,
          nome: companyName,
          nome_empresa: companyName,
          nif: nif || null,
          email: cleanEmail,
          telefone: formData.telefone || null,
          endereco: formData.endereco || null,
          provincia: formData.provincia || null,
          municipio: formData.municipio || null,
          pais: formData.pais || 'Angola',
          tipo_empresa: formData.tipo_empresa || null,
          nome_administrador: adminName,
          plano: planNameFormatted,
          ambiente: 'staging',
          ativo: true,
          licenca_ativa: true,
          status_licenca: 'ATIVA',
          trial_inicio: trialInicio,
          trial_fim: trialFim,
          data_expiracao_licenca: trialFim
        };

        const compCreateRes = await fetch(`${config.supabaseUrl}/rest/v1/empresas`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': `Bearer ${config.serviceRoleKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify([companyPayload])
        });

        const createdComp = await compCreateRes.json();
        if (!compCreateRes.ok) {
          return res.status(400).json({ error: createdComp.message || 'Erro ao registar empresa.' });
        }
        targetCompanyId = Array.isArray(createdComp) ? createdComp[0]?.id : newCompanyId;

        // Criar registo oficial de licenca TRIAL 14 Dias na tabela licencas_empresas com status ATIVA
        const trialFimDate = trialFim.split('T')[0];
        const requestedModules = Array.isArray(formData.modulos_especiais) ? formData.modulos_especiais : ['clientes', 'produtos', 'fornecedores', 'colaboradores', 'vendas', 'compras', 'caixa'];
        const licencaPayload = {
          empresa_id: targetCompanyId,
          plano: planNameFormatted,
          tipo_licenca: planNameFormatted,
          tipo_plano: planNameFormatted,
          valor_licenca: valorTotalContratado,
          modalidade: periodicidadeModalidade,
          ambiente: 'staging',
          estado: 'Ativa',
          status_licenca: 'ATIVA',
          ativo: true,
          licenca_ativa: true,
          homologacao_agt: false,
          trial_inicio: trialInicio,
          trial_fim: trialFim,
          dias_trial: 14,
          data_validade: trialFimDate,
          data_inicio: trialInicio.split('T')[0],
          data_fim: trialFimDate,
          modulos: requestedModules
        };

        await fetch(`${config.supabaseUrl}/rest/v1/licencas_empresas`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': `Bearer ${config.serviceRoleKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=ignore-duplicates'
          },
          body: JSON.stringify([licencaPayload])
        });

        // Registar no historico
        await fetch(`${config.supabaseUrl}/rest/v1/historico_licencas`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': `Bearer ${config.serviceRoleKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify([{
            empresa_id: targetCompanyId,
            plano: planNameFormatted,
            acao: 'criacao',
            descricao: 'Empresa registada com 14 dias de Teste Gratuito e Licença Ativa.',
            usuario: cleanEmail
          }])
        });
      }

      // Criar ou upsert perfil do administrador
      const perfilPayload = {
        id: userId,
        user_id: userId,
        empresa_id: targetCompanyId,
        email: cleanEmail,
        nome: adminName,
        role: 'admin',
        is_admin: true,
        is_active: true,
        ativo: true,
        level: 10,
        username: requestedUsername
      };

      await fetch(`${config.supabaseUrl}/rest/v1/perfis`, {
        method: 'POST',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': `Bearer ${config.serviceRoleKey}`,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify([perfilPayload])
      });

      // Sincronizar empresa_id no JWT (user_metadata)
      await fetch(`${config.supabaseUrl}/auth/v1/admin/users/${userId}`, {
        method: 'PUT',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': `Bearer ${config.serviceRoleKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          user_metadata: {
            full_name: adminName,
            empresa_id: targetCompanyId,
            role: 'admin'
          }
        })
      });

      const appUrl = resolveAppUrl(req, config.isStaging);
      let emailSent = false;
      const requiresEmailConfirmation = smtpConfigured;
      if (smtpConfigured) {
        try {
          const linkRes = await fetch(`${config.supabaseUrl}/auth/v1/admin/generate_link`, {
            method: 'POST',
            headers: {
              'apikey': config.serviceRoleKey,
              'Authorization': `Bearer ${config.serviceRoleKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              type: 'signup',
              email: cleanEmail,
              redirect_to: `${appUrl}/confirmar-conta`
            })
          });
          const linkData = await linkRes.json().catch(() => ({}));
          const actionLink = linkData?.action_link || linkData?.properties?.action_link;
          if (linkRes.ok && actionLink) {
            const emailRes = await sendRegistrationConfirmationEmail({
              to: cleanEmail,
              companyName,
              userName: adminName,
              confirmationUrl: actionLink
            });
            emailSent = Boolean(emailRes?.sent);
          } else {
            console.warn('[auth-saas] Aviso ao gerar link de confirmação:', linkData?.msg || linkData?.message);
          }
        } catch (emailErr) {
          console.warn('[auth-saas] Erro ao enviar email de confirmação:', emailErr?.message || emailErr);
        }
      }

      return res.status(200).json({
        success: true,
        userId,
        empresaId: targetCompanyId,
        ambiente: config.environment,
        emailSent,
        requiresEmailConfirmation,
        licenca: { estado: 'Ativa', staging: 'ativo', producao: 'ativo', status_licenca: 'ATIVA' },
        message: requiresEmailConfirmation
          ? 'Empresa registada! Por favor, confirme o seu email para ativar a conta.'
          : 'Empresa registada com sucesso com 14 dias de Teste Gratuito e Licença Ativa.'
      });

    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // ─── 1b. /api/auth/resend-confirmation ───────────────────────────────────────
  if (pathname.includes('resend-confirmation') && req.method === 'POST') {
    try {
      const rawEmail = req.body?.email;
      const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
      if (!email) {
        return res.status(400).json({ error: 'Email é obrigatório.' });
      }

      const now = Date.now();
      const lastSent = resendConfirmationRateLimit.get(email);
      if (lastSent && now - lastSent < 60_000) {
        const remainingSeconds = Math.ceil((60_000 - (now - lastSent)) / 1000);
        return res.status(429).json({
          error: `Aguarde ${remainingSeconds} segundos antes de reenviar o email de confirmação.`,
          retryAfter: remainingSeconds
        });
      }

      const appUrl = resolveAppUrl(req, config.isStaging);
      const linkRes = await fetch(`${config.supabaseUrl}/auth/v1/admin/generate_link`, {
        method: 'POST',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': `Bearer ${config.serviceRoleKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: 'signup',
          email,
          redirect_to: `${appUrl}/confirmar-conta`
        })
      });
      const linkData = await linkRes.json().catch(() => ({}));
      const actionLink = linkData?.action_link || linkData?.properties?.action_link;
      if (!linkRes.ok || !actionLink) {
        return res.status(400).json({ error: linkData?.msg || linkData?.message || 'Não foi possível gerar o link de confirmação.' });
      }

      let userName = email.split('@')[0];
      let companyName = 'IMATEC ERP';
      try {
        const pRes = await fetch(
          `${config.supabaseUrl}/rest/v1/perfis?email=eq.${encodeURIComponent(email)}&select=nome,empresa_id&limit=1`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': `Bearer ${config.serviceRoleKey}` } }
        );
        const pRows = await pRes.json().catch(() => []);
        const perfil = Array.isArray(pRows) ? pRows[0] : null;
        if (perfil?.nome) userName = perfil.nome;
        if (perfil?.empresa_id) {
          const eRes = await fetch(
            `${config.supabaseUrl}/rest/v1/empresas?id=eq.${encodeURIComponent(perfil.empresa_id)}&select=nome_empresa,nome&limit=1`,
            { headers: { 'apikey': config.serviceRoleKey, 'Authorization': `Bearer ${config.serviceRoleKey}` } }
          );
          const eRows = await eRes.json().catch(() => []);
          const empresa = Array.isArray(eRows) ? eRows[0] : null;
          companyName = empresa?.nome_empresa || empresa?.nome || companyName;
        }
      } catch {}

      resendConfirmationRateLimit.set(email, now);

      const emailRes = await sendRegistrationConfirmationEmail({
        to: email,
        companyName,
        userName,
        confirmationUrl: actionLink
      });

      if (!emailRes?.sent) {
        if (emailRes?.reason === 'SMTP_NOT_CONFIGURED') {
          return res.status(200).json({ success: true, emailSent: false, requiresEmailConfirmation: true });
        }
        return res.status(502).json({ error: 'Não foi possível enviar o email de confirmação. Tente novamente mais tarde.' });
      }

      return res.status(200).json({ success: true, emailSent: true });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Erro ao reenviar confirmação.' });
    }
  }

  // ─── 1c. /api/auth/forgot-password ───────────────────────────────────────────
  if (pathname.includes('forgot-password') && req.method === 'POST') {
    try {
      const rawEmail = req.body?.email;
      const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
      if (!email) {
        return res.status(400).json({ error: 'Email é obrigatório.' });
      }

      const now = Date.now();
      const lastSent = forgotPasswordRateLimit.get(email);
      if (lastSent && now - lastSent < 60_000) {
        const remainingSeconds = Math.ceil((60_000 - (now - lastSent)) / 1000);
        return res.status(429).json({
          error: `Aguarde ${remainingSeconds} segundos antes de solicitar novamente.`,
          retryAfter: remainingSeconds
        });
      }

      const appUrl = resolveAppUrl(req, config.isStaging);
      const linkRes = await fetch(`${config.supabaseUrl}/auth/v1/admin/generate_link`, {
        method: 'POST',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': `Bearer ${config.serviceRoleKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: 'recovery',
          email,
          redirect_to: `${appUrl}/redefinir-senha`
        })
      });
      const linkData = await linkRes.json().catch(() => ({}));
      const actionLink = linkData?.action_link || linkData?.properties?.action_link;
      if (!linkRes.ok || !actionLink) {
        return res.status(200).json({ success: true, emailSent: false });
      }

      let userName = email.split('@')[0];
      try {
        const pRes = await fetch(
          `${config.supabaseUrl}/rest/v1/perfis?email=eq.${encodeURIComponent(email)}&select=nome&limit=1`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': `Bearer ${config.serviceRoleKey}` } }
        );
        const pRows = await pRes.json().catch(() => []);
        if (Array.isArray(pRows) && pRows[0]?.nome) userName = pRows[0].nome;
      } catch {}

      forgotPasswordRateLimit.set(email, now);

      const emailRes = await sendPasswordRecoveryEmail({
        to: email,
        userName,
        recoveryUrl: actionLink
      });

      return res.status(200).json({ success: true, emailSent: Boolean(emailRes?.sent) });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Erro ao enviar email de recuperação.' });
    }
  }

  // ─── 2. /api/auth/check-license ──────────────────────────────────────────────
  // Endpoint para verificar acesso ao ambiente (staging ou producao)
  if (pathname.includes('check-license')) {
    try {
      const auth = await authenticateRequest(req);
      if (!auth.authenticated) {
        return res.status(401).json({ error: 'Nao autenticado.', allowed: false });
      }

      const ambiente = searchParams.get('ambiente') || req.query?.ambiente || 'staging';
      const result = await checkLicenseAccess(auth.empresa_id, ambiente, config);

      return res.status(result.allowed ? 200 : 403).json({
        allowed: result.allowed,
        reason: result.reason,
        message: result.message || null,
        ambiente,
        empresa_id: auth.empresa_id
      });
    } catch (err) {
      return res.status(500).json({ error: err.message, allowed: false });
    }
  }

  // ─── 3. /api/auth/repair-onboarding ──────────────────────────────────────────
  if (pathname.includes('repair-onboarding')) {
    try {
      const auth = await authenticateRequest(req);
      if (!auth.authenticated) {
        return res.status(401).json({ error: 'Sessao expirada ou token invalido.' });
      }

      const user = auth.user;
      const email = (user.email || '').trim().toLowerCase();
      const defaultName = user.user_metadata?.full_name || email.split('@')[0] || 'Administrador';

      let empresa = null;

      // Tentar encontrar empresa existente por auth_user_id
      const empRes = await fetch(
        `${config.supabaseUrl}/rest/v1/empresas?auth_user_id=eq.${user.id}&select=*&limit=1`,
        { headers: { 'apikey': config.serviceRoleKey, 'Authorization': `Bearer ${config.serviceRoleKey}` } }
      );
      const empList = await empRes.json();
      empresa = Array.isArray(empList) && empList.length > 0 ? empList[0] : null;

      if (!empresa) {
        const newComId = crypto.randomUUID();
        const compName = `Empresa de ${email.split('@')[0]}`;
        const trialFim = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

        const newEmpRes = await fetch(`${config.supabaseUrl}/rest/v1/empresas`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': `Bearer ${config.serviceRoleKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify([{
            id: newComId,
            auth_user_id: user.id,
            nome: compName,
            nome_empresa: compName,
            email: email,
            plano: 'trial',
            ambiente: 'staging',
            ativo: false,              // BLOQUEADO até ativação pelo SuperAdmin
            licenca_ativa: false,
            status_licenca: 'SUSPENSA', // Estado oficial: aguarda ativação
            trial_inicio: new Date().toISOString(),
            trial_fim: trialFim
          }])
        });
        const createdEmps = await newEmpRes.json();
        empresa = Array.isArray(createdEmps) ? createdEmps[0] : { id: newComId };

        // Criar licenca — Producao BLOQUEADA, Staging ACESSÍVEL
        await fetch(`${config.supabaseUrl}/rest/v1/licencas_empresas`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': `Bearer ${config.serviceRoleKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=ignore-duplicates'
          },
          body: JSON.stringify([{
            empresa_id: empresa.id,
            plano: 'trial',
            ambiente: 'staging',
            estado: 'suspensa',  // Aguarda ativação
            ativo: false,
            licenca_ativa: false
          }])
        });
      }

      // Upsert perfil
      await fetch(`${config.supabaseUrl}/rest/v1/perfis`, {
        method: 'POST',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': `Bearer ${config.serviceRoleKey}`,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify([{
          id: user.id,
          user_id: user.id,
          empresa_id: empresa.id,
          email: email,
          nome: defaultName,
          role: 'admin',
          is_admin: true,
          is_active: true,
          ativo: true,
          level: 10,
          username: email.split('@')[0]
        }])
      });

      return res.status(200).json({
        success: true,
        message: 'Onboarding reparado com sucesso.',
        companyId: empresa.id
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // ─── 4. /api/auth/login (Username Login ou Email) ─────────────────────────────
  if (pathname.includes('/login') || pathname.endsWith('login')) {
    try {
      let body = req.body;
      if (typeof body === 'string') {
        try { body = JSON.parse(body); } catch { body = {}; }
      }
      const { username, password } = body || {};
      const cleanUsername = String(username || '').trim();
      const cleanPassword = String(password || '');

      if (!cleanUsername || !cleanPassword) {
        return res.status(400).json({ error: 'Username Login e Palavra-passe são obrigatórios.' });
      }

      const PROD_URL = 'https://nawqfidnawokqaheqvar.supabase.co';
      const PROD_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5hd3FmaWRuYXdva3FhaGVxdmFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgyMTgxNDYsImV4cCI6MjA5Mzc5NDE0Nn0.qFkIexxKcQDWax3pfhcgPMR3ZFIsE-gYWTS62i5Edgs';
      const PROD_SRK = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5hd3FmaWRuYXdva3FhaGVxdmFyIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3ODIxODE0NiwiZXhwIjoyMDkzNzk0MTQ2fQ.ToB7OlAF5FDHEKZMAZLmbvLtHb250qiVFmOUQm1VaOo';
      const STAGING_URL = 'https://sfnibpxfevhelaikqbiq.supabase.co';
      const STAGING_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNmbmlicHhmZXZoZWxhaWtxYmlxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcwNTAyODgsImV4cCI6MjEwMjYyNjI4OH0.AnxqAF-TBY556gp2oPV0I5hfTjozaCMIHaeH7OhifiM';
      const STAGING_SRK = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNmbmlicHhmZXZoZWxhaWtxYmlxIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4NzA1MDI4OCwiZXhwIjoyMTAyNjI2Mjg4fQ.4wVvNNMK8dUTUXsQ8LklD4OBHa-s02VPlY7H0gC0cbw';

      const fallbackUrl = config.isStaging ? PROD_URL : STAGING_URL;
      const fallbackAnonKey = config.isStaging ? PROD_ANON : STAGING_ANON;
      const fallbackServiceKey = config.isStaging ? PROD_SRK : STAGING_SRK;

      let targetEmail = cleanUsername.includes('@') ? cleanUsername.toLowerCase() : null;
      let resolvedUrl = config.supabaseUrl;
      let resolvedAnonKey = config.anonKey;

      const findPerfil = async (url, serviceKey, uname) => {
        const hdrs = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
        // Priorizar correspondência exata ou case-insensitive em username antes de qualquer fallback
        const queries = [
          `${url}/rest/v1/perfis?username=eq.${encodeURIComponent(uname)}&select=email,username,ativo,is_active&limit=1`,
          `${url}/rest/v1/perfis?username=ilike.${encodeURIComponent(uname)}&select=email,username,ativo,is_active&limit=1`,
          `${url}/rest/v1/system_users?username=eq.${encodeURIComponent(uname)}&select=email,username,ativo&limit=1`,
          `${url}/rest/v1/system_users?username=ilike.${encodeURIComponent(uname)}&select=email,username,ativo&limit=1`,
        ];
        for (const queryUrl of queries) {
          const r = await fetch(queryUrl, { headers: hdrs }).catch(() => null);
          if (!r || !r.ok) continue;
          const rows = await r.json().catch(() => []);
          if (Array.isArray(rows) && rows.length > 0 && rows[0]?.email) {
            return rows[0];
          }
        }
        return null;
      };

      if (!targetEmail) {
        const perfilPrimary = await findPerfil(config.supabaseUrl, config.serviceRoleKey, cleanUsername);
        if (perfilPrimary?.email) {
          if (perfilPrimary.ativo === false || perfilPrimary.is_active === false) {
            return res.status(403).json({ error: 'O seu acesso foi bloqueado. Contacte o administrador da sua empresa.' });
          }
          targetEmail = String(perfilPrimary.email).trim().toLowerCase();
        } else {
          const perfilFb = await findPerfil(fallbackUrl, fallbackServiceKey, cleanUsername);
          if (perfilFb?.email) {
            if (perfilFb.ativo === false || perfilFb.is_active === false) {
              return res.status(403).json({ error: 'O seu acesso foi bloqueado. Contacte o administrador da sua empresa.' });
            }
            targetEmail = String(perfilFb.email).trim().toLowerCase();
            resolvedUrl = fallbackUrl;
            resolvedAnonKey = fallbackAnonKey;
          }
        }
      }

      if (!targetEmail) {
        return res.status(401).json({ error: 'Username Login ou Palavra-passe incorretos.' });
      }

      const tryPasswordToken = async (url, anon) => {
        const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { apikey: anon, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: targetEmail, password: cleanPassword }),
        }).catch(() => null);
        const d = r ? await r.json().catch(() => ({})) : {};
        return { ok: Boolean(r?.ok && d?.access_token), data: d };
      };

      let tokenAttempt = await tryPasswordToken(resolvedUrl, resolvedAnonKey);
      if (!tokenAttempt.ok) {
        const oppUrl = resolvedUrl === config.supabaseUrl ? fallbackUrl : config.supabaseUrl;
        const oppAnon = resolvedUrl === config.supabaseUrl ? fallbackAnonKey : config.anonKey;
        const fbAttempt = await tryPasswordToken(oppUrl, oppAnon);
        if (fbAttempt.ok) {
          tokenAttempt = fbAttempt;
        }
      }

      if (!tokenAttempt.ok) {
        return res.status(401).json({ error: 'Username Login ou Palavra-passe incorretos.' });
      }

      return res.status(200).json({
        success: true,
        session: tokenAttempt.data,
        user: tokenAttempt.data.user
      });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Erro interno ao autenticar.' });
    }
  }

  // ─── 5. /api/auth/me ─────────────────────────────────────────────────────────
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated) {
      return res.status(401).json({ success: false, error: auth.message || 'Nao autenticado' });
    }

    const perfilBloqueado = auth.perfil &&
      (auth.perfil.ativo === false || auth.perfil.is_active === false);
    if (perfilBloqueado) {
      return res.status(403).json({
        success: false,
        error: 'CONTA_BLOQUEADA',
        message: 'O seu acesso foi bloqueado. Contacte o administrador da sua empresa para obter mais informações.'
      });
    }

    const activeCfg = auth.resolvedConfig || getEnvConfig(req);
    let empresa = null;
    if (auth.empresa_id) {
      try {
        const empRes = await fetch(
          `${activeCfg.supabaseUrl}/rest/v1/empresas?id=eq.${auth.empresa_id}&select=*&limit=1`,
          { headers: { 'apikey': activeCfg.serviceRoleKey, 'Authorization': `Bearer ${activeCfg.serviceRoleKey}` } }
        );
        const empList = await empRes.json();
        empresa = Array.isArray(empList) && empList.length > 0 ? empList[0] : null;
      } catch (empErr) {
        console.error('[api/auth/me] Erro ao buscar empresa:', empErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      user: { id: auth.user.id, email: auth.user.email, created_at: auth.user.created_at },
      perfil: auth.perfil,
      empresa: empresa,
      empresa_id: auth.empresa_id,
      principal_empresa_id: auth.principal_empresa_id || auth.empresa_id,
      is_switched_context: Boolean(auth.is_switched_context),
      active_access_id: auth.switched_access_id || null,
      isSuperAdmin: auth.isSuperAdmin
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}
