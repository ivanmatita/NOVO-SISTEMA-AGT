/**
 * api/_handlers/acessos.js
 * Gestão Segura de Acessos a Múltiplas Empresas (IMATEC SOFTWARE)
 * - Associa contas empresariais mediante validação server-side de credenciais + autorização explícita.
 * - Nunca armazena senhas em texto simples nem substitui a sessão JWT principal do utilizador.
 * - Persiste troca de contexto em `empresa_sessoes_contexto` validada no servidor e nas políticas RLS.
 */

import { getEnvConfig, setCORS } from '../_env.js';
import { authenticateRequest } from '../_auth.js';

function parseBody(req) {
  if (!req?.body) return {};
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return req.body;
}

function normalizePermissionAreas(raw, isAdminProfile) {
  if (Array.isArray(raw)) {
    const mapped = raw.map((p) => String(p).trim().toLowerCase()).filter(Boolean);
    if (mapped.length === 0 && isAdminProfile) return null;
    return mapped;
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((p) => String(p).trim().toLowerCase()).filter(Boolean);
    } catch {
      if (raw.startsWith('{') && raw.endsWith('}')) {
        return raw.slice(1, -1).split(',').map((s) => s.trim().replace(/^"|"$/g, '').toLowerCase()).filter(Boolean);
      }
      return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    }
  }
  return isAdminProfile ? null : [];
}

async function resolvePrincipalCompanyId(user, resolvedUrl, serviceRoleKey) {
  const hdrs = { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` };
  const pRes = await fetch(
    `${resolvedUrl}/rest/v1/perfis?or=(id.eq.${user.id},user_id.eq.${user.id})&select=id,empresa_id,company_id,role,is_admin,level,permission_areas,permissions,permissoes,nome,username,email&limit=1`,
    { headers: hdrs }
  ).then((r) => (r.ok ? r.json() : [])).catch(() => []);

  let p = Array.isArray(pRes) && pRes[0] ? pRes[0] : null;
  if (!p && user.email) {
    const pEmail = await fetch(
      `${resolvedUrl}/rest/v1/perfis?email=eq.${encodeURIComponent(user.email)}&select=id,empresa_id,company_id,role,is_admin,level,permission_areas,permissions,permissoes,nome,username,email&limit=1`,
      { headers: hdrs }
    ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    p = Array.isArray(pEmail) && pEmail[0] ? pEmail[0] : null;
  }

  let empresaId = p?.empresa_id || p?.company_id || user?.app_metadata?.empresa_id || user?.user_metadata?.empresa_id || null;
  if (!empresaId) {
    const empRes = await fetch(
      `${resolvedUrl}/rest/v1/empresas?auth_user_id=eq.${user.id}&select=id&limit=1`,
      { headers: hdrs }
    ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    if (Array.isArray(empRes) && empRes[0]?.id) empresaId = empRes[0].id;
  }
  return { principalEmpresaId: empresaId ? String(empresaId) : null, principalPerfil: p };
}

async function writeAudit(url, srk, payload) {
  try {
    await fetch(`${url}/rest/v1/empresa_acessos_auditoria`, {
      method: 'POST',
      headers: { apikey: srk, Authorization: `Bearer ${srk}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([payload])
    });
  } catch {}
}

export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const auth = await authenticateRequest(req, { skipContextSwitch: true });
    if (!auth.authenticated || !auth.user?.id) {
      return res.status(401).json({ success: false, error: 'Sessão não autenticada ou expirada.' });
    }

    const cfg = auth.resolvedConfig || getEnvConfig(req);
    const url = cfg.supabaseUrl;
    const anonKey = cfg.anonKey;
    const srk = cfg.serviceRoleKey;
    const hdrs = { apikey: srk, Authorization: `Bearer ${srk}`, 'Content-Type': 'application/json' };

    const reqUrl = new URL(req.url || '/api/acessos', `http://${req.headers?.host || 'localhost'}`);
    const subpath = reqUrl.pathname.replace(/^\/api\/acessos\/?/i, '').replace(/\/+$/, '');
    const body = parseBody(req);

    const { principalEmpresaId, principalPerfil } = await resolvePrincipalCompanyId(auth.user, url, srk);
    const principalUserId = String(auth.user.id);

    // ─── GET /api/acessos ─────────────────────────────────────────────────────
    if (req.method === 'GET' && !subpath) {
      const [acessosRes, ctxRes, principalEmpRes] = await Promise.all([
        fetch(
          `${url}/rest/v1/empresa_acessos?principal_user_id=eq.${principalUserId}&estado=neq.revogado&order=criado_em.desc`,
          { headers: hdrs }
        ).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch(
          `${url}/rest/v1/empresa_sessoes_contexto?user_id=eq.${principalUserId}&limit=1`,
          { headers: hdrs }
        ).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        principalEmpresaId
          ? fetch(`${url}/rest/v1/empresas?id=eq.${principalEmpresaId}&select=id,nome_empresa,nome,nif,logo_url,plano,status_licenca,ativo,permite_acesso_multiempresa&limit=1`, { headers: hdrs })
              .then((r) => (r.ok ? r.json() : [])).catch(() => [])
          : Promise.resolve([])
      ]);

      const rawAcessos = (Array.isArray(acessosRes) ? acessosRes : []).filter((a) => {
        if (String(a.principal_user_id || '') !== principalUserId) return false;
        if (a.principal_empresa_id && principalEmpresaId && String(a.principal_empresa_id) !== String(principalEmpresaId)) {
          return false;
        }
        return true;
      });
      const ctx = Array.isArray(ctxRes) && ctxRes[0] ? ctxRes[0] : null;
      const principalEmpresa = Array.isArray(principalEmpRes) && principalEmpRes[0] ? principalEmpRes[0] : null;

      // Buscar dados públicos seguros das empresas associadas (nunca senhas ou tokens)
      const empresaIds = Array.from(new Set(rawAcessos.map((a) => String(a.empresa_id)).filter(Boolean)));
      const companyMap = new Map();
      if (empresaIds.length > 0) {
        const inList = empresaIds.map((id) => `"${id}"`).join(',');
        const empList = await fetch(
          `${url}/rest/v1/empresas?id=in.(${inList})&select=id,nome_empresa,nome,nif,logo_url,plano,status_licenca,ativo,permite_acesso_multiempresa`,
          { headers: hdrs }
        ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
        if (Array.isArray(empList)) {
          empList.forEach((e) => companyMap.set(String(e.id), e));
        }
      }

      // Buscar estado atual dos perfis destino para refletir bloqueios/permissões em tempo real
      const targetPerfilIds = Array.from(new Set(rawAcessos.map((a) => String(a.target_perfil_id || '')).filter(Boolean)));
      const targetPerfilMap = new Map();
      if (targetPerfilIds.length > 0) {
        const inList = targetPerfilIds.map((id) => `"${id}"`).join(',');
        const pList = await fetch(
          `${url}/rest/v1/perfis?id=in.(${inList})&select=id,ativo,is_active,role,is_admin,level,permission_areas,permissions,permissoes,autorizar_acesso_multiempresa`,
          { headers: hdrs }
        ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
        if (Array.isArray(pList)) {
          pList.forEach((p) => targetPerfilMap.set(String(p.id), p));
        }
      }

      let activeEmpresaId = principalEmpresaId;
      let isPrincipal = true;
      let activeAccessId = null;

      if (ctx && ctx.is_principal === false && ctx.active_empresa_id) {
        const matchedAccess = rawAcessos.find(
          (a) =>
            String(a.id) === String(ctx.source_access_id) &&
            String(a.empresa_id) === String(ctx.active_empresa_id) &&
            a.is_active === true &&
            a.estado === 'ativo'
        );
        const comp = matchedAccess ? companyMap.get(String(matchedAccess.empresa_id)) : null;
        const tp = matchedAccess?.target_perfil_id ? targetPerfilMap.get(String(matchedAccess.target_perfil_id)) : null;
        const targetOk = (!tp || (tp.ativo !== false && tp.is_active !== false)) && comp && comp.ativo !== false && comp.permite_acesso_multiempresa !== false;
        if (matchedAccess && targetOk) {
          activeEmpresaId = String(ctx.active_empresa_id);
          isPrincipal = false;
          activeAccessId = matchedAccess.id;
        }
      }

      const acessos = rawAcessos.map((a) => {
        const emp = companyMap.get(String(a.empresa_id)) || null;
        const tp = a.target_perfil_id ? targetPerfilMap.get(String(a.target_perfil_id)) : null;
        const effectiveActive =
          a.is_active === true &&
          a.estado === 'ativo' &&
          emp?.ativo !== false &&
          emp?.permite_acesso_multiempresa !== false &&
          (!tp || (tp.ativo !== false && tp.is_active !== false));

        return {
          id: a.id,
          empresa_id: a.empresa_id,
          empresa_nome: emp?.nome_empresa || emp?.nome || 'Empresa Associada',
          empresa_nif: emp?.nif || null,
          logo_url: emp?.logo_url || null,
          plano: emp?.plano || null,
          status_licenca: emp?.status_licenca || null,
          target_username: a.target_username,
          role: tp?.role || a.role,
          is_admin: tp ? Boolean(tp.is_admin || ['admin', 'admin_empresa', 'proprietario'].includes(String(tp.role || '').toLowerCase())) : Boolean(a.is_admin),
          estado: effectiveActive ? 'ativo' : 'inativo',
          is_active: effectiveActive,
          autorizado_em: a.autorizado_em,
          autorizado_por_nome: a.autorizado_por_nome,
          criado_em: a.criado_em,
          ultimo_acesso_em: a.ultimo_acesso_em,
          is_current: String(a.empresa_id) === String(activeEmpresaId) && !isPrincipal
        };
      });

      return res.status(200).json({
        success: true,
        principal_empresa: principalEmpresa
          ? {
              id: principalEmpresa.id,
              nome_empresa: principalEmpresa.nome_empresa || principalEmpresa.nome,
              nif: principalEmpresa.nif || null,
              logo_url: principalEmpresa.logo_url || null,
              plano: principalEmpresa.plano || null
            }
          : null,
        active_empresa_id: activeEmpresaId,
        is_principal: isPrincipal,
        active_access_id: activeAccessId,
        acessos
      });
    }

    // ─── POST /api/acessos (Validar Credenciais + Autorização + Associar) ────
    if (req.method === 'POST' && !subpath) {
      const cleanUser = String(body.utilizador || body.username || '').trim();
      const rawPassword = String(body.senha || body.password || '');

      if (!cleanUser || !rawPassword) {
        return res.status(400).json({ success: false, error: 'Introduza o utilizador e a senha da conta empresarial.' });
      }

      // 1. Localizar perfil/utilizador destino por username ou email
      const findTargetProfile = async () => {
        const queries = [];
        if (cleanUser.includes('@')) {
          const em = encodeURIComponent(cleanUser.toLowerCase());
          queries.push(`${url}/rest/v1/perfis?email=eq.${em}&select=*&limit=1`);
          queries.push(`${url}/rest/v1/perfis?email=ilike.${em}&select=*&limit=1`);
        } else {
          const un = encodeURIComponent(cleanUser);
          queries.push(`${url}/rest/v1/perfis?username=eq.${un}&select=*&limit=1`);
          queries.push(`${url}/rest/v1/perfis?username=ilike.${un}&select=*&limit=1`);
          queries.push(`${url}/rest/v1/system_users?username=eq.${un}&select=*&limit=1`);
          queries.push(`${url}/rest/v1/system_users?username=ilike.${un}&select=*&limit=1`);
        }
        for (const qUrl of queries) {
          const rows = await fetch(qUrl, { headers: hdrs }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
          if (Array.isArray(rows) && rows[0]?.email) return rows[0];
        }
        return null;
      };

      const targetProfile = await findTargetProfile();
      if (!targetProfile?.email) {
        await writeAudit(url, srk, {
          principal_user_id: principalUserId,
          acao: 'CREDENCIAIS_INVALIDAS',
          detalhes: `Tentativa de associação para utilizador inexistente: ${cleanUser}`
        });
        return res.status(401).json({ success: false, error: 'Credenciais inválidas ou conta não encontrada.' });
      }

      const targetEmail = String(targetProfile.email).trim().toLowerCase();

      // 2. Validar senha exclusivamente no servidor via Supabase Auth (sem substituir sessão principal)
      const tokenRes = await fetch(`${url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, password: rawPassword })
      }).catch(() => null);

      const tokenJson = tokenRes ? await tokenRes.json().catch(() => ({})) : {};
      const verifiedTargetUser = tokenJson?.user;
      // Descartar imediatamente tokens de sessão temporários (nunca expor nem devolver ao cliente)
      if (!tokenRes?.ok || !tokenJson?.access_token || !verifiedTargetUser?.id) {
        await writeAudit(url, srk, {
          principal_user_id: principalUserId,
          target_user_id: targetProfile.user_id || targetProfile.id || null,
          empresa_id: targetProfile.empresa_id || null,
          acao: 'CREDENCIAIS_INVALIDAS',
          detalhes: `Senha incorreta para associação do utilizador ${cleanUser}`
        });
        return res.status(401).json({ success: false, error: 'Utilizador ou senha incorrectos.' });
      }

      // 3. Reconfirmar perfil oficial vinculado ao UID autenticado
      const verifiedUid = String(verifiedTargetUser.id);
      const perfisArr = await fetch(
        `${url}/rest/v1/perfis?or=(id.eq.${verifiedUid},user_id.eq.${verifiedUid})&select=*&limit=1`,
        { headers: hdrs }
      ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      const officialPerfil = (Array.isArray(perfisArr) && perfisArr[0]) || targetProfile;

      if (officialPerfil.ativo === false || officialPerfil.is_active === false) {
        await writeAudit(url, srk, {
          principal_user_id: principalUserId,
          target_user_id: verifiedUid,
          empresa_id: officialPerfil.empresa_id || null,
          acao: 'ASSOCIACAO_BLOQUEADA',
          detalhes: `Conta destino bloqueada/inactiva: ${cleanUser}`
        });
        return res.status(403).json({ success: false, error: 'Esta conta empresarial encontra-se inactiva ou bloqueada.' });
      }

      // 4. Obter e validar empresa destino
      let targetEmpresaId = officialPerfil.empresa_id || officialPerfil.company_id || null;
      if (!targetEmpresaId) {
        const ownEmp = await fetch(
          `${url}/rest/v1/empresas?auth_user_id=eq.${verifiedUid}&select=id&limit=1`,
          { headers: hdrs }
        ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
        if (Array.isArray(ownEmp) && ownEmp[0]?.id) targetEmpresaId = ownEmp[0].id;
      }

      if (!targetEmpresaId) {
        return res.status(400).json({ success: false, error: 'A conta informada não está associada a nenhuma empresa activa.' });
      }
      targetEmpresaId = String(targetEmpresaId);

      // Impedir associar a própria empresa principal
      if (principalEmpresaId && targetEmpresaId === principalEmpresaId) {
        return res.status(400).json({ success: false, error: 'Esta conta já pertence à sua empresa principal actual.' });
      }

      const targetEmpRes = await fetch(
        `${url}/rest/v1/empresas?id=eq.${targetEmpresaId}&select=*&limit=1`,
        { headers: hdrs }
      ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      const targetEmpresa = Array.isArray(targetEmpRes) && targetEmpRes[0] ? targetEmpRes[0] : null;

      if (!targetEmpresa || targetEmpresa.ativo === false) {
        await writeAudit(url, srk, {
          principal_user_id: principalUserId,
          target_user_id: verifiedUid,
          empresa_id: targetEmpresaId,
          acao: 'ASSOCIACAO_BLOQUEADA',
          detalhes: 'Empresa destino inexistente ou desactivada'
        });
        return res.status(403).json({ success: false, error: 'A empresa destino encontra-se inactiva ou suspensa.' });
      }

      if (targetEmpresa.permite_acesso_multiempresa === false) {
        await writeAudit(url, srk, {
          principal_user_id: principalUserId,
          target_user_id: verifiedUid,
          empresa_id: targetEmpresaId,
          acao: 'ASSOCIACAO_BLOQUEADA',
          detalhes: `Empresa ${targetEmpresa.nome_empresa || targetEmpresaId} bloqueou associações multiempresa`
        });
        return res.status(403).json({ success: false, error: 'A empresa destino não permite associação de acessos externos.' });
      }

      // 5. Verificar Autorização Expressa da Conta Destino (impede associar contas restritas sem autorização)
      const targetRole = String(officialPerfil.role || 'user').toLowerCase().trim();
      const isTargetOwnerOrAdmin =
        officialPerfil.is_admin === true ||
        ['admin', 'admin_empresa', 'proprietario'].includes(targetRole) ||
        String(targetEmpresa.auth_user_id || '') === verifiedUid;
      const isExplicitlyBlocked = officialPerfil.autorizar_acesso_multiempresa === false;
      const isExplicitlyAllowed = officialPerfil.autorizar_acesso_multiempresa === true;
      const isSameIdentity = verifiedUid === principalUserId || String(targetEmpresa.auth_user_id || '') === principalUserId;

      if (isExplicitlyBlocked || (!isSameIdentity && !isExplicitlyAllowed && !isTargetOwnerOrAdmin)) {
        await writeAudit(url, srk, {
          principal_user_id: principalUserId,
          target_user_id: verifiedUid,
          empresa_id: targetEmpresaId,
          acao: 'ASSOCIACAO_BLOQUEADA',
          detalhes: `Conta ${cleanUser} (${targetRole}) não possui autorização expressa para acesso multiempresa.`
        });
        return res.status(403).json({
          success: false,
          code: 'UNAUTHORIZED_ACCESS_LINK',
          error: 'Esta conta não possui autorização para associação multiempresa. O administrador da empresa destino deve autorizar o acesso.'
        });
      }

      // 6. Impedir duplicação de acessos
      const existingArr = await fetch(
        `${url}/rest/v1/empresa_acessos?principal_user_id=eq.${principalUserId}&empresa_id=eq.${targetEmpresaId}&select=id,estado&limit=1`,
        { headers: hdrs }
      ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      const existing = Array.isArray(existingArr) && existingArr[0] ? existingArr[0] : null;

      if (existing && existing.estado !== 'revogado') {
        return res.status(409).json({
          success: false,
          error: 'Esta empresa já se encontra associada aos seus acessos.'
        });
      }

      // 7. Preservar perfil e permissões reais da empresa destino (sem elevar privilégios)
      const safeIsAdmin = Boolean(officialPerfil.is_admin === true || ['admin', 'admin_empresa', 'proprietario'].includes(targetRole));
      const safeRole = targetRole === 'superadmin' || targetRole === 'super_admin' ? 'admin' : targetRole;
      const safePerms = normalizePermissionAreas(
        officialPerfil.permission_areas ?? officialPerfil.permissions ?? officialPerfil.permissoes,
        safeIsAdmin
      );
      const nowIso = new Date().toISOString();

      const accessPayload = {
        principal_user_id: principalUserId,
        principal_empresa_id: principalEmpresaId || null,
        principal_email: auth.user.email || null,
        target_user_id: verifiedUid,
        target_perfil_id: officialPerfil.id || null,
        target_username: officialPerfil.username || officialPerfil.nome || cleanUser,
        target_email: targetEmail,
        empresa_id: targetEmpresaId,
        role: safeRole,
        permission_areas: safePerms,
        is_admin: safeIsAdmin,
        level: Number(officialPerfil.level || (safeIsAdmin ? 10 : 1)),
        estado: 'ativo',
        is_active: true,
        autorizado_por_user_id: verifiedUid,
        autorizado_por_nome: officialPerfil.nome || officialPerfil.username || targetEmail,
        autorizado_em: nowIso,
        atualizado_em: nowIso
      };

      const saveRes = existing
        ? await fetch(`${url}/rest/v1/empresa_acessos?id=eq.${existing.id}`, {
            method: 'PATCH',
            headers: { ...hdrs, Prefer: 'return=representation' },
            body: JSON.stringify(accessPayload)
          })
        : await fetch(`${url}/rest/v1/empresa_acessos`, {
            method: 'POST',
            headers: { ...hdrs, Prefer: 'return=representation' },
            body: JSON.stringify([{ ...accessPayload, criado_em: nowIso }])
          });

      const savedData = await saveRes.json().catch(() => null);
      if (!saveRes.ok || !Array.isArray(savedData) || !savedData[0]) {
        return res.status(500).json({
          success: false,
          error: savedData?.message || 'Não foi possível guardar a associação de acesso.'
        });
      }

      const savedRow = savedData[0];

      await Promise.all([
        writeAudit(url, srk, {
          principal_user_id: principalUserId,
          target_user_id: verifiedUid,
          empresa_id: targetEmpresaId,
          acao: 'ASSOCIACAO_CRIADA',
          detalhes: `Acesso autorizado à empresa "${targetEmpresa.nome_empresa || targetEmpresa.nome}" (${accessPayload.target_username})`,
          autorizado_por: accessPayload.autorizado_por_nome
        }),
        fetch(`${url}/rest/v1/logs_auditoria`, {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            user_id: principalUserId,
            user_email: auth.user.email,
            action: 'ACESSO_MULTIEMPRESA_ASSOCIADO',
            acao: 'ACESSO_MULTIEMPRESA_ASSOCIADO',
            modulo: 'Acessos Multiempresa',
            detalhes: `Utilizador ${auth.user.email} associou acesso autorizado via ${accessPayload.target_username}`,
            created_at: nowIso
          }])
        }).catch(() => {})
      ]);

      return res.status(201).json({
        success: true,
        message: `Acesso à empresa "${targetEmpresa.nome_empresa || targetEmpresa.nome}" associado com sucesso!`,
        acesso: {
          id: savedRow.id,
          empresa_id: savedRow.empresa_id,
          empresa_nome: targetEmpresa.nome_empresa || targetEmpresa.nome,
          empresa_nif: targetEmpresa.nif || null,
          logo_url: targetEmpresa.logo_url || null,
          target_username: savedRow.target_username,
          role: savedRow.role,
          is_admin: savedRow.is_admin,
          estado: 'ativo',
          is_active: true,
          autorizado_em: savedRow.autorizado_em
        }
      });
    }

    // ─── POST /api/acessos/switch (Alternar Empresa ou Regressar à Principal) ──
    if (req.method === 'POST' && (subpath === 'switch' || subpath === 'reset')) {
      const nowIso = new Date().toISOString();
      const target = String(body.target || '').toLowerCase();
      const accessId = body.access_id || body.accessId || null;

      if (subpath === 'reset' || target === 'principal') {
        if (!principalEmpresaId) {
          return res.status(400).json({ success: false, error: 'Empresa principal não identificada para esta conta.' });
        }

        await fetch(`${url}/rest/v1/empresa_sessoes_contexto?on_conflict=user_id`, {
          method: 'POST',
          headers: { ...hdrs, Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify([{
            user_id: principalUserId,
            active_empresa_id: principalEmpresaId,
            source_access_id: null,
            is_principal: true,
            switched_at: nowIso,
            updated_at: nowIso
          }])
        });

        await writeAudit(url, srk, {
          principal_user_id: principalUserId,
          empresa_id: principalEmpresaId,
          acao: 'RETORNO_PRINCIPAL',
          detalhes: 'Utilizador regressou ao contexto da empresa principal.'
        });

        const empList = await fetch(`${url}/rest/v1/empresas?id=eq.${principalEmpresaId}&select=*&limit=1`, { headers: hdrs })
          .then((r) => (r.ok ? r.json() : [])).catch(() => []);
        const emp = Array.isArray(empList) && empList[0] ? empList[0] : null;

        return res.status(200).json({
          success: true,
          is_principal: true,
          active_empresa_id: principalEmpresaId,
          active_access_id: null,
          empresa: emp,
          message: `Regressou à empresa principal${emp?.nome_empresa ? `: ${emp.nome_empresa}` : ''}.`
        });
      }

      if (!accessId) {
        return res.status(400).json({ success: false, error: 'Identificador do acesso empresarial obrigatório.' });
      }

      // Validar associação pertence exclusivamente ao utilizador autenticado
      const accArr = await fetch(
        `${url}/rest/v1/empresa_acessos?id=eq.${encodeURIComponent(accessId)}&principal_user_id=eq.${principalUserId}&limit=1`,
        { headers: hdrs }
      ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      const acc = Array.isArray(accArr) && accArr[0] ? accArr[0] : null;

      if (!acc) {
        return res.status(403).json({ success: false, error: 'Associação de acesso não encontrada ou não autorizada para este utilizador.' });
      }
      if (!acc.is_active || acc.estado !== 'ativo') {
        return res.status(403).json({ success: false, error: 'Este acesso foi desactivado ou revogado.' });
      }

      const [empArr, targetPerfArr] = await Promise.all([
        fetch(`${url}/rest/v1/empresas?id=eq.${acc.empresa_id}&select=*&limit=1`, { headers: hdrs })
          .then((r) => (r.ok ? r.json() : [])).catch(() => []),
        acc.target_perfil_id
          ? fetch(`${url}/rest/v1/perfis?id=eq.${acc.target_perfil_id}&select=*&limit=1`, { headers: hdrs })
              .then((r) => (r.ok ? r.json() : [])).catch(() => [])
          : fetch(`${url}/rest/v1/perfis?user_id=eq.${acc.target_user_id}&empresa_id=eq.${acc.empresa_id}&select=*&limit=1`, { headers: hdrs })
              .then((r) => (r.ok ? r.json() : [])).catch(() => [])
      ]);

      const emp = Array.isArray(empArr) && empArr[0] ? empArr[0] : null;
      const targetPerfil = Array.isArray(targetPerfArr) && targetPerfArr[0] ? targetPerfArr[0] : null;

      if (!emp || emp.ativo === false || emp.permite_acesso_multiempresa === false) {
        return res.status(403).json({ success: false, error: 'A empresa seleccionada está inactiva ou suspendeu acessos externos.' });
      }
      if (targetPerfil && (targetPerfil.ativo === false || targetPerfil.is_active === false || targetPerfil.autorizar_acesso_multiempresa === false)) {
        return res.status(403).json({ success: false, error: 'O acesso desta conta foi suspenso pela empresa destino.' });
      }

      const ctxRes = await fetch(`${url}/rest/v1/empresa_sessoes_contexto?on_conflict=user_id`, {
        method: 'POST',
        headers: { ...hdrs, Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify([{
          user_id: principalUserId,
          active_empresa_id: acc.empresa_id,
          source_access_id: acc.id,
          is_principal: false,
          switched_at: nowIso,
          updated_at: nowIso
        }])
      });

      if (!ctxRes.ok) {
        return res.status(500).json({ success: false, error: 'Erro ao activar contexto empresarial no servidor.' });
      }

      await Promise.all([
        fetch(`${url}/rest/v1/empresa_acessos?id=eq.${acc.id}`, {
          method: 'PATCH',
          headers: hdrs,
          body: JSON.stringify({ ultimo_acesso_em: nowIso, atualizado_em: nowIso })
        }).catch(() => {}),
        writeAudit(url, srk, {
          principal_user_id: principalUserId,
          target_user_id: acc.target_user_id,
          empresa_id: acc.empresa_id,
          acao: 'ACESSO_ALTERNADO',
          detalhes: `Contexto alternado para empresa ${emp.nome_empresa || emp.nome} via ${acc.target_username}`
        })
      ]);

      const effectiveRole = String(targetPerfil?.role || acc.role || 'user').toLowerCase();
      const effectiveIsAdmin = Boolean(targetPerfil ? (targetPerfil.is_admin || ['admin', 'admin_empresa', 'proprietario'].includes(effectiveRole)) : acc.is_admin);
      const effectivePerms = normalizePermissionAreas(
        targetPerfil ? (targetPerfil.permission_areas ?? targetPerfil.permissions ?? targetPerfil.permissoes) : acc.permission_areas,
        effectiveIsAdmin
      );

      return res.status(200).json({
        success: true,
        is_principal: false,
        active_empresa_id: acc.empresa_id,
        active_access_id: acc.id,
        empresa: emp,
        role: effectiveRole === 'superadmin' || effectiveRole === 'super_admin' ? 'admin' : effectiveRole,
        is_admin: effectiveIsAdmin,
        level: Number(targetPerfil?.level || acc.level || 1),
        permission_areas: effectivePerms,
        message: `Contexto alterado para "${emp.nome_empresa || emp.nome}".`
      });
    }

    // ─── PATCH / DELETE /api/acessos/:id (Desactivar / Activar / Revogar) ───
    if ((req.method === 'PATCH' || req.method === 'DELETE') && subpath) {
      const accessId = subpath.split('/')[0];
      const accArr = await fetch(
        `${url}/rest/v1/empresa_acessos?id=eq.${encodeURIComponent(accessId)}&limit=1`,
        { headers: hdrs }
      ).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      const acc = Array.isArray(accArr) && accArr[0] ? accArr[0] : null;

      if (!acc) {
        return res.status(404).json({ success: false, error: 'Associação não encontrada.' });
      }

      const isPrincipalOwner = String(acc.principal_user_id) === principalUserId;
      const isTargetCompanyAdmin =
        String(acc.empresa_id) === String(principalEmpresaId || auth.empresa_id) &&
        (auth.isCompanyAdmin || auth.isSuperAdmin || String(acc.target_user_id) === principalUserId);

      if (!isPrincipalOwner && !isTargetCompanyAdmin) {
        return res.status(403).json({ success: false, error: 'Sem permissão para gerir esta associação.' });
      }

      const nowIso = new Date().toISOString();
      const shouldRevoke = req.method === 'DELETE' || body.estado === 'revogado';
      const nextActive = shouldRevoke ? false : (body.is_active !== undefined ? Boolean(body.is_active) : !acc.is_active);
      const nextEstado = shouldRevoke ? 'revogado' : (nextActive ? 'ativo' : 'inativo');

      await fetch(`${url}/rest/v1/empresa_acessos?id=eq.${acc.id}`, {
        method: 'PATCH',
        headers: hdrs,
        body: JSON.stringify({ is_active: nextActive, estado: nextEstado, atualizado_em: nowIso })
      });

      // Se acesso desactivado/revogado estiver ativo em empresa_sessoes_contexto, reverter de imediato!
      if (!nextActive && principalEmpresaId) {
        await fetch(
          `${url}/rest/v1/empresa_sessoes_contexto?source_access_id=eq.${acc.id}`,
          {
            method: 'PATCH',
            headers: hdrs,
            body: JSON.stringify({
              is_principal: true,
              source_access_id: null,
              updated_at: nowIso
            })
          }
        ).catch(() => {});
      }

      await writeAudit(url, srk, {
        principal_user_id: acc.principal_user_id,
        target_user_id: acc.target_user_id,
        empresa_id: acc.empresa_id,
        acao: shouldRevoke ? 'ACESSO_REVOGADO' : 'ESTADO_ALTERADO',
        detalhes: `Associação alterada para estado="${nextEstado}" por ${auth.user.email}`
      });

      return res.status(200).json({
        success: true,
        id: acc.id,
        estado: nextEstado,
        is_active: nextActive,
        message: shouldRevoke ? 'Acesso removido com sucesso.' : `Acesso marcado como ${nextEstado}.`
      });
    }

    return res.status(405).json({ success: false, error: 'Método não suportado.' });
  } catch (err) {
    console.error('[API Acessos Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Erro interno na gestão de acessos.' });
  }
}
