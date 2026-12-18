/**
 * api/_handlers/secure-rh.js
 * Handler Serverless Seguro para Recursos Humanos (Colaboradores, Processamento Salarial e Assiduidade)
 * Garante isolamento estrito de tenant por empresa_id do JWT autenticado e persistência real.
 */

import crypto from 'crypto';
import { getEnvConfig, setCORS } from '../_env.js';
import { authenticateRequest, validateCompanyLicense } from '../_auth.js';

const RH_NAMESPACE_UUID = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function toRhUuidV5(name) {
  const nsBytes = Buffer.from(RH_NAMESPACE_UUID.replace(/-/g, ''), 'hex');
  const hash = crypto.createHash('sha1').update(Buffer.concat([nsBytes, Buffer.from(String(name), 'utf8')])).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const h = hash.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

function getRhColabMatchSet(id, rawId) {
  const out = new Set();
  for (const val of [id, rawId]) {
    const s = String(val ?? '').trim();
    if (!s) continue;
    out.add(s);
    if (!UUID_REGEX.test(s)) out.add(toRhUuidV5(s));
  }
  return out;
}

async function hasTransferOrderForEmployeeMonth(config, authHeader, empresaId, mesRef, matchSet) {
  const res = await fetch(
    `${config.supabaseUrl}/rest/v1/hr_ordens_transferencia?empresa_id=eq.${empresaId}&mes_referencia=eq.${encodeURIComponent(mesRef)}&select=id,ordem_ref,dados_ordem`,
    { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
  );
  if (!res.ok) return null;
  const orders = await res.json().catch(() => []);
  if (!Array.isArray(orders)) return null;
  for (const ord of orders) {
    const emps = ord?.dados_ordem?.employees || [];
    if (Array.isArray(emps) && emps.some(e => matchSet.has(String(e?.id ?? e?.employee_id ?? '')))) {
      return ord.ordem_ref || ord.id || true;
    }
  }
  return null;
}

async function getPayrollRowsForEmployeeMonth(config, authHeader, empresaId, mesRef, matchSet) {
  const res = await fetch(
    `${config.supabaseUrl}/rest/v1/hr_processamentos?empresa_id=eq.${empresaId}&mes_referencia=eq.${encodeURIComponent(mesRef)}&select=id,colaborador_id,dados_processamento`,
    { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
  );
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  return (Array.isArray(rows) ? rows : []).filter(r =>
    matchSet.has(String(r.colaborador_id ?? '')) ||
    matchSet.has(String(r.dados_processamento?.employee?.id ?? r.dados_processamento?.employee_id ?? ''))
  );
}

async function getAttendanceRowsForEmployeeMonth(config, authHeader, empresaId, mesRef, matchSet) {
  const res = await fetch(
    `${config.supabaseUrl}/rest/v1/hr_assiduidade?empresa_id=eq.${empresaId}&mes_referencia=eq.${encodeURIComponent(mesRef)}&select=id,colaborador_id,is_processed`,
    { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
  );
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  return (Array.isArray(rows) ? rows : []).filter(r => matchSet.has(String(r.colaborador_id ?? '')));
}

function normalizeRhText(val) {
  return String(val || '').trim().replace(/\s+/g, ' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function isEmployeeDismissedRecord(emp) {
  if (!emp) return false;
  const st = String(emp.status || emp.estado || '').trim().toLowerCase();
  return st === 'dismissed' || st === 'demitido' || st === 'inactive' || emp.is_blocked === true || Boolean(emp.dismissed_at);
}

async function assertEmployeeActiveForWrite(config, authHeader, empresaId, employeeId) {
  if (!employeeId) return { ok: true, emp: null };
  try {
    const res = await fetch(
      `${config.supabaseUrl}/rest/v1/colaboradores?empresa_id=eq.${empresaId}&id=eq.${encodeURIComponent(String(employeeId))}&limit=1`,
      { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
    );
    if (!res.ok) return { ok: true, emp: null };
    const rows = await res.json().catch(() => []);
    const emp = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    if (emp && isEmployeeDismissedRecord(emp)) {
      return {
        ok: false,
        emp,
        status: 403,
        error: 'Colaborador demitido/inactivo: apenas visualização de leitura é permitida. Não é possível processar salários ou registar alterações.'
      };
    }
    return { ok: true, emp };
  } catch {
    return { ok: true, emp: null };
  }
}

export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated) {
      return res.status(auth.blocked ? 403 : 401).json({ error: auth.message || 'Não autenticado' });
    }

    const config = getEnvConfig(req);
    const authHeader = `Bearer ${config.serviceRoleKey}`;

    const parsedUrl = new URL(req.url || '', `http://${req.headers?.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    
    // ISOLAMENTO TENANT ESTRITO: Utilizador comum usa exclusivamente o empresa_id da sessão JWT
    const requestedEmpresaId = parsedUrl.searchParams.get('empresa_id') || req.query?.empresa_id || req.body?.empresa_id || null;
    if (!auth.isSuperAdmin && requestedEmpresaId && auth.empresa_id && String(requestedEmpresaId) !== String(auth.empresa_id)) {
      return res.status(403).json({ error: 'Acesso negado: violação de isolamento multi-empresa.' });
    }
    const targetEmpresaId = auth.isSuperAdmin ? (requestedEmpresaId || auth.empresa_id) : auth.empresa_id;

    if (!targetEmpresaId) {
      return res.status(400).json({ error: 'Empresa não identificada na sessão' });
    }

    // VALIDAÇÃO DE LICENÇA ATIVA PARA OPERAÇÕES DE ESCRITA
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const licValidation = await validateCompanyLicense(targetEmpresaId, config);
      if (!licValidation.valid && !auth.isSuperAdmin) {
        return res.status(403).json({
          error: licValidation.message || 'Operação de escrita bloqueada: A licença da sua empresa não está ativa. O sistema está em Modo Somente Leitura.',
          code: 'LICENSE_READ_ONLY',
          status_licenca: licValidation.status,
          readOnly: true
        });
      }
    }

    // Identificar submódulo: colaboradores, penalties, workstationTransfers, qualificador, performance, payrollInputs, payroll, attendance, absences, labor-terminations, professions
    const isPenalties = pathname.includes('penalt') || pathname.includes('multa');
    const isWorkstationTransfers = pathname.includes('workstation-transfer');
    const isQualificador = pathname.includes('qualificador');
    const isPerformance = pathname.includes('performance') || pathname.includes('desempenho') || pathname.includes('kpi') || pathname.includes('avaliac');
    const isProfessions = pathname.includes('profession') || pathname.includes('profiss') || pathname.includes('cargo');
    const isPayrollInputs = pathname.includes('save-inputs') || pathname.includes('payroll-inputs');
    const isPayroll = !isPayrollInputs && (pathname.includes('payroll') || pathname.includes('processamento') || pathname.includes('salario'));
    const isAttendance = pathname.includes('attendance') || pathname.includes('assiduidade');
    const isAbsences = pathname.includes('absence') || pathname.includes('falta');
    const isLaborTerminations = pathname.includes('labor-termination') || pathname.includes('demitido') || pathname.includes('rescisao');
    const isColaboradores = !isPenalties && !isWorkstationTransfers && !isQualificador && !isPerformance && !isPayrollInputs && !isPayroll && !isAttendance && !isProfessions && !isAbsences && !isLaborTerminations;

    // ──────────────────────────────────────────────────────────────────────────
    // 0.0A SUBMÓDULO: ANÁLISE DE DESEMPENHO E KPI
    // ──────────────────────────────────────────────────────────────────────────
    if (isPerformance) {
      if (req.method === 'GET') {
        const resGet = await fetch(
          `${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&tipo=eq.rh_desempenho_avaliacao&ativo=eq.true&order=created_at.desc`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        if (!resGet.ok) return res.status(200).json([]);
        return res.status(200).json(await resGet.json());
      }

      if (req.method === 'POST') {
        const b = req.body || {};
        if (!b.employee_id) return res.status(400).json({ error: 'employee_id obrigatório.' });
        const empCheck = await assertEmployeeActiveForWrite(config, authHeader, targetEmpresaId, b.employee_id);
        if (!empCheck.ok) return res.status(empCheck.status).json({ error: empCheck.error, code: 'EMPLOYEE_DISMISSED_READONLY' });
        const docKey = `${b.employee_id}::${b.period || '2026'}`;
        if (b.id) {
          const patchRes = await fetch(
            `${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(b.id))}`,
            {
              method: 'PATCH',
              headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
              body: JSON.stringify({
                titulo_documento: docKey,
                nome: b.employee_name || 'Colaborador',
                descricao: JSON.stringify(b),
                data_emissao: b.eval_date || new Date().toISOString().split('T')[0],
                ativo: true
              })
            }
          );
          const patched = await patchRes.json().catch(() => ({}));
          if (!patchRes.ok) return res.status(400).json({ error: patched.message || 'Erro ao atualizar avaliação KPI.' });
          return res.status(200).json(Array.isArray(patched) ? patched[0] : patched);
        }

        const insRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            tipo: 'rh_desempenho_avaliacao',
            titulo_documento: docKey,
            nome: b.employee_name || 'Colaborador',
            descricao: JSON.stringify(b),
            data_emissao: b.eval_date || new Date().toISOString().split('T')[0],
            ativo: true
          }])
        });
        const inserted = await insRes.json().catch(() => ({}));
        if (!insRes.ok) return res.status(400).json({ error: inserted.message || 'Erro ao criar avaliação KPI.' });
        return res.status(201).json(Array.isArray(inserted) ? inserted[0] : inserted);
      }

      if (req.method === 'DELETE') {
        const evalId = parsedUrl.searchParams.get('id') || req.query?.id || req.body?.id;
        if (!evalId) return res.status(400).json({ error: 'id obrigatório.' });
        const delRes = await fetch(
          `${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(evalId))}`,
          { method: 'DELETE', headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        if (!delRes.ok) return res.status(400).json({ error: 'Erro ao eliminar avaliação KPI.' });
        return res.status(200).json({ success: true });
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 0.0B SUBMÓDULO: INPUTS SALARIAIS (SUB ALIM, SUB TRANS, OUTROS, ACERTOS)
    // ──────────────────────────────────────────────────────────────────────────
    if (isPayrollInputs) {
      if (req.method === 'GET') {
        const filterMonth = parsedUrl.searchParams.get('month') || req.query?.month;
        const docRes = await fetch(
          `${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&tipo=eq.rh_payroll_inputs&ativo=eq.true`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        if (!docRes.ok) return res.status(200).json({});
        const rows = await docRes.json();
        const resultMap = {};
        for (const row of (Array.isArray(rows) ? rows : [])) {
          const parts = String(row.titulo_documento || '').split('::');
          const empId = parts[0];
          const rowMonth = parts.slice(1).join('::');
          if (!empId || !rowMonth) continue;
          if (filterMonth && rowMonth !== filterMonth) continue;
          try {
            resultMap[`${empId}_${rowMonth}`] = JSON.parse(row.descricao || '{}');
          } catch {}
        }
        return res.status(200).json(resultMap);
      }

      if (req.method === 'POST') {
        const body = req.body || {};
        const employeeId = body.employee_id || body.colaborador_id;
        const month = body.month || body.mes_referencia;
        const inputs = body.inputs || {};
        if (!employeeId || !month) {
          return res.status(400).json({ error: 'employee_id e month são obrigatórios.' });
        }
        const empCheck = await assertEmployeeActiveForWrite(config, authHeader, targetEmpresaId, employeeId);
        if (!empCheck.ok) return res.status(empCheck.status).json({ error: empCheck.error, code: 'EMPLOYEE_DISMISSED_READONLY' });
        const docKey = `${employeeId}::${month}`;
        const existingRes = await fetch(
          `${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&tipo=eq.rh_payroll_inputs&titulo_documento=eq.${encodeURIComponent(docKey)}`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        const existingRows = existingRes.ok ? await existingRes.json() : [];
        const existingId = Array.isArray(existingRows) && existingRows[0]?.id;

        if (existingId) {
          const patchRes = await fetch(
            `${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(existingId))}`,
            {
              method: 'PATCH',
              headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
              body: JSON.stringify({
                descricao: JSON.stringify(inputs),
                data_emissao: new Date().toISOString().split('T')[0],
                ativo: true
              })
            }
          );
          const patched = await patchRes.json().catch(() => ({}));
          if (!patchRes.ok) return res.status(400).json({ error: patched.message || 'Erro ao atualizar valores salariais.' });
          return res.status(200).json(Array.isArray(patched) ? patched[0] : patched);
        }

        const insertRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            tipo: 'rh_payroll_inputs',
            titulo_documento: docKey,
            nome: `Inputs Salariais (${month})`,
            descricao: JSON.stringify(inputs),
            data_emissao: new Date().toISOString().split('T')[0],
            ativo: true
          }])
        });
        const inserted = await insertRes.json().catch(() => ({}));
        if (!insertRes.ok) return res.status(400).json({ error: inserted.message || 'Erro ao guardar valores salariais.' });
        return res.status(201).json(Array.isArray(inserted) ? inserted[0] : inserted);
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 0.0 SUBMÓDULO: MULTAS E PENALIZAÇÕES (EMPLOYEE PENALTIES + documentos_empresa fallback)
    // ──────────────────────────────────────────────────────────────────────────
    if (isPenalties) {
      const pathParts = pathname.split('/').filter(Boolean);
      const lastSeg = pathParts[pathParts.length - 1];
      const penaltyId = (lastSeg && !['penalties', 'penaltis', 'multas'].includes(lastSeg)) ? lastSeg : null;

      if (req.method === 'GET') {
        const empFilter = parsedUrl.searchParams.get('employee_id') || req.query?.employee_id;
        let url = `${config.supabaseUrl}/rest/v1/employee_penalties?empresa_id=eq.${targetEmpresaId}&order=created_at.desc`;
        if (empFilter) url += `&employee_id=eq.${encodeURIComponent(String(empFilter))}`;
        const fetchRes = await fetch(url, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });
        if (fetchRes.ok) {
          const data = await fetchRes.json();
          return res.status(200).json(Array.isArray(data) ? data : []);
        }
        const docRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&tipo=eq.employee_penalty&order=created_at.desc`, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });
        if (!docRes.ok) return res.status(200).json([]);
        const docRows = await docRes.json();
        const parsed = (Array.isArray(docRows) ? docRows : []).map(r => {
          try { return { ...JSON.parse(r.descricao || '{}'), id: r.id, empresa_id: r.empresa_id, created_at: r.created_at }; }
          catch { return { id: r.id, empresa_id: r.empresa_id, employee_id: r.titulo_documento, reason: r.nome, created_at: r.created_at }; }
        }).filter(p => !empFilter || String(p.employee_id) === String(empFilter));
        return res.status(200).json(parsed);
      }

      if (req.method === 'POST') {
        const payload = { ...(req.body || {}), empresa_id: targetEmpresaId };
        delete payload.id;
        const empCheck = await assertEmployeeActiveForWrite(config, authHeader, targetEmpresaId, payload.employee_id);
        if (!empCheck.ok) return res.status(empCheck.status).json({ error: empCheck.error, code: 'EMPLOYEE_DISMISSED_READONLY' });
        const insertRes = await fetch(`${config.supabaseUrl}/rest/v1/employee_penalties`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([payload])
        });
        if (insertRes.ok) {
          const created = await insertRes.json();
          return res.status(201).json(Array.isArray(created) ? created[0] : created);
        }
        const docRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            tipo: 'employee_penalty',
            titulo_documento: String(payload.employee_id || ''),
            nome: String(payload.reason || 'Penalização'),
            descricao: JSON.stringify(payload),
            data_emissao: payload.date || new Date().toISOString().split('T')[0],
            ativo: true
          }])
        });
        const savedDoc = await docRes.json().catch(() => ({}));
        if (!docRes.ok) return res.status(400).json({ error: savedDoc.message || 'Erro ao registar penalização' });
        const row = Array.isArray(savedDoc) ? savedDoc[0] : savedDoc;
        return res.status(201).json({ ...payload, id: row?.id, created_at: row?.created_at });
      }

      if (req.method === 'PUT' || req.method === 'PATCH') {
        const targetId = penaltyId || req.body?.id;
        if (!targetId) return res.status(400).json({ error: 'ID da penalização obrigatório.' });
        const patchBody = { ...(req.body || {}) };
        delete patchBody.id;
        delete patchBody.empresa_id;
        const updateRes = await fetch(`${config.supabaseUrl}/rest/v1/employee_penalties?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(targetId))}`, {
          method: 'PATCH',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify(patchBody)
        });
        if (updateRes.ok) {
          const updated = await updateRes.json();
          return res.status(200).json(Array.isArray(updated) ? updated[0] : updated);
        }
        const docUpd = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(targetId))}`, {
          method: 'PATCH',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify({ nome: String(patchBody.reason || 'Penalização'), descricao: JSON.stringify(patchBody), data_emissao: patchBody.date })
        });
        if (!docUpd.ok) return res.status(400).json({ error: 'Erro ao atualizar penalização' });
        return res.status(200).json({ ...patchBody, id: targetId });
      }

      if (req.method === 'DELETE') {
        const targetId = penaltyId || req.query?.id || parsedUrl.searchParams.get('id');
        if (!targetId) return res.status(400).json({ error: 'ID da penalização obrigatório.' });
        const deleteRes = await fetch(`${config.supabaseUrl}/rest/v1/employee_penalties?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(targetId))}`, {
          method: 'DELETE',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });
        if (!deleteRes.ok) {
          await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(targetId))}&tipo=eq.employee_penalty`, {
            method: 'DELETE',
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          });
        }
        return res.status(200).json({ success: true });
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 0.0B SUBMÓDULO: TRANSFERÊNCIAS DE POSTO DE TRABALHO
    // ──────────────────────────────────────────────────────────────────────────
    if (isWorkstationTransfers) {
      if (req.method === 'GET') {
        const wtRes = await fetch(`${config.supabaseUrl}/rest/v1/workstation_transfers?empresa_id=eq.${targetEmpresaId}&order=created_at.desc`, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });
        if (wtRes.ok) {
          const data = await wtRes.json();
          return res.status(200).json(Array.isArray(data) ? data : []);
        }
        const docRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&tipo=eq.workstation_transfer&order=created_at.desc`, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });
        if (!docRes.ok) return res.status(200).json([]);
        const docRows = await docRes.json();
        return res.status(200).json((Array.isArray(docRows) ? docRows : []).map(r => {
          try { return { ...JSON.parse(r.descricao || '{}'), id: r.id, created_at: r.created_at }; }
          catch { return { id: r.id, employee_name: r.nome, to_worksite_name: r.titulo_documento, created_at: r.created_at }; }
        }));
      }

      if (req.method === 'POST') {
        const b = req.body || {};
        if (!b.employee_id || !b.to_worksite_id) {
          return res.status(400).json({ error: 'Colaborador e posto de destino são obrigatórios.' });
        }
        const empCheck = await assertEmployeeActiveForWrite(config, authHeader, targetEmpresaId, b.employee_id);
        if (!empCheck.ok) return res.status(empCheck.status).json({ error: empCheck.error, code: 'EMPLOYEE_DISMISSED_READONLY' });
        const updEmp = await fetch(`${config.supabaseUrl}/rest/v1/colaboradores?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(b.employee_id))}`, {
          method: 'PATCH',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify({ local_trabalho_id: String(b.to_worksite_id), updated_at: new Date().toISOString() })
        });
        if (!updEmp.ok) {
          const err = await updEmp.json().catch(() => ({}));
          return res.status(400).json({ error: err.message || 'Erro ao atualizar posto do colaborador no banco.' });
        }
        const transferPayload = {
          empresa_id: targetEmpresaId,
          employee_id: String(b.employee_id),
          employee_name: b.employee_name || 'Colaborador',
          employee_role: b.employee_role || '---',
          from_worksite_id: String(b.from_worksite_id || ''),
          from_worksite_name: b.from_worksite_name || 'Não atribuído',
          to_worksite_id: String(b.to_worksite_id),
          to_worksite_name: b.to_worksite_name || 'Destino',
          reason: b.reason || 'Transferência de serviço',
          transfer_date: b.transfer_date || new Date().toISOString().split('T')[0],
          transferred_by: b.transferred_by || auth.email || 'RH'
        };
        const wtIns = await fetch(`${config.supabaseUrl}/rest/v1/workstation_transfers`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([transferPayload])
        });
        if (wtIns.ok) {
          const saved = await wtIns.json();
          return res.status(201).json(Array.isArray(saved) ? saved[0] : saved);
        }
        const docIns = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            tipo: 'workstation_transfer',
            titulo_documento: transferPayload.to_worksite_name,
            nome: transferPayload.employee_name,
            descricao: JSON.stringify(transferPayload),
            data_emissao: transferPayload.transfer_date,
            ativo: true
          }])
        });
        const savedDoc = await docIns.json().catch(() => ({}));
        const row = Array.isArray(savedDoc) ? savedDoc[0] : savedDoc;
        return res.status(201).json({ ...transferPayload, id: row?.id || Date.now(), created_at: row?.created_at || new Date().toISOString() });
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 0.0C SUBMÓDULO: QUALIFICADOR OCUPACIONAL
    // ──────────────────────────────────────────────────────────────────────────
    if (isQualificador) {
      const pathParts = pathname.split('/').filter(Boolean);
      const lastSeg = pathParts[pathParts.length - 1];
      const qualId = (lastSeg && !lastSeg.includes('qualificador')) ? lastSeg : null;

      if (req.method === 'GET') {
        const qRes = await fetch(`${config.supabaseUrl}/rest/v1/qualificador_ocupacional?empresa_id=eq.${targetEmpresaId}&order=created_at.desc`, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });
        if (qRes.ok) {
          const data = await qRes.json();
          return res.status(200).json(Array.isArray(data) ? data : []);
        }
        const docRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&tipo=eq.qualificador_ocupacional&order=created_at.desc`, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });
        if (!docRes.ok) return res.status(200).json([]);
        const docRows = await docRes.json();
        return res.status(200).json((Array.isArray(docRows) ? docRows : []).map(r => {
          try { return { ...JSON.parse(r.descricao || '{}'), id: r.id, empresa_id: r.empresa_id, created_at: r.created_at }; }
          catch { return { id: r.id, categoria_funcional: r.nome || '', area_funcional: r.titulo_documento || '', created_at: r.created_at }; }
        }));
      }

      if (req.method === 'POST') {
        const b = req.body || {};
        const payload = {
          empresa_id: targetEmpresaId,
          categoria_funcional: b.categoria_funcional || '',
          area_funcional: b.area_funcional || '',
          grupo_salarial: b.grupo_salarial || '',
          salario_minimo: Number(b.salario_minimo || 0),
          salario_maximo: Number(b.salario_maximo || 0),
          principais_funcoes: b.principais_funcoes || '',
          requisitos_exigidos: b.requisitos_exigidos || '',
          profissoes_indexadas: b.profissoes_indexadas || '',
          salario_base: Number(b.salario_base || 0)
        };
        const qIns = await fetch(`${config.supabaseUrl}/rest/v1/qualificador_ocupacional`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([payload])
        });
        if (qIns.ok) {
          const saved = await qIns.json();
          return res.status(201).json(Array.isArray(saved) ? saved[0] : saved);
        }
        const docIns = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            tipo: 'qualificador_ocupacional',
            titulo_documento: payload.area_funcional || payload.categoria_funcional,
            nome: payload.categoria_funcional,
            descricao: JSON.stringify(payload),
            ativo: true
          }])
        });
        const savedDoc = await docIns.json().catch(() => ({}));
        const row = Array.isArray(savedDoc) ? savedDoc[0] : savedDoc;
        return res.status(201).json({ ...payload, id: row?.id, created_at: row?.created_at });
      }

      if (req.method === 'PUT' || req.method === 'PATCH') {
        const targetId = qualId || req.body?.id;
        if (!targetId) return res.status(400).json({ error: 'ID obrigatório.' });
        const b = req.body || {};
        const payload = {
          categoria_funcional: b.categoria_funcional || '',
          area_funcional: b.area_funcional || '',
          grupo_salarial: b.grupo_salarial || '',
          salario_minimo: Number(b.salario_minimo || 0),
          salario_maximo: Number(b.salario_maximo || 0),
          principais_funcoes: b.principais_funcoes || '',
          requisitos_exigidos: b.requisitos_exigidos || '',
          profissoes_indexadas: b.profissoes_indexadas || '',
          salario_base: Number(b.salario_base || 0)
        };
        const qUpd = await fetch(`${config.supabaseUrl}/rest/v1/qualificador_ocupacional?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(targetId))}`, {
          method: 'PATCH',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify({ ...payload, updated_at: new Date().toISOString() })
        });
        if (qUpd.ok) {
          const upd = await qUpd.json();
          return res.status(200).json(Array.isArray(upd) ? upd[0] : upd);
        }
        await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(targetId))}`, {
          method: 'PATCH',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json' },
          body: JSON.stringify({ titulo_documento: payload.area_funcional || payload.categoria_funcional, nome: payload.categoria_funcional, descricao: JSON.stringify(payload) })
        });
        return res.status(200).json({ ...payload, id: targetId });
      }

      if (req.method === 'DELETE') {
        const targetId = qualId || req.query?.id || parsedUrl.searchParams.get('id');
        if (!targetId) return res.status(400).json({ error: 'ID obrigatório.' });
        const qDel = await fetch(`${config.supabaseUrl}/rest/v1/qualificador_ocupacional?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(targetId))}`, {
          method: 'DELETE',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });
        if (!qDel.ok) {
          await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(targetId))}&tipo=eq.qualificador_ocupacional`, {
            method: 'DELETE',
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          });
        }
        return res.status(200).json({ success: true });
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 0. SUBMÓDULO: AUSÊNCIAS / FALTAS (ABSENCES)
    // ──────────────────────────────────────────────────────────────────────────
    if (isAbsences) {
      if (req.method === 'GET') {
        try {
          const fetchRes = await fetch(`${config.supabaseUrl}/rest/v1/employee_absences?empresa_id=eq.${targetEmpresaId}&order=created_at.desc`, {
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          });
          if (fetchRes.ok) {
            const absData = await fetchRes.json();
            return res.status(200).json(Array.isArray(absData) ? absData : []);
          }
        } catch (e) {
          console.warn('[SecureRH] employee_absences table fallback to []');
        }
        return res.status(200).json([]);
      }

      if (req.method === 'POST') {
        const body = req.body || {};
        const targetAbsEmpId = body.employee_id || body.colaborador_id;
        const empCheck = await assertEmployeeActiveForWrite(config, authHeader, targetEmpresaId, targetAbsEmpId);
        if (!empCheck.ok) return res.status(empCheck.status).json({ error: empCheck.error, code: 'EMPLOYEE_DISMISSED_READONLY' });
        try {
          const insertRes = await fetch(`${config.supabaseUrl}/rest/v1/employee_absences`, {
            method: 'POST',
            headers: {
              'apikey': config.serviceRoleKey,
              'Authorization': authHeader,
              'Content-Type': 'application/json',
              'Prefer': 'return=representation'
            },
            body: JSON.stringify([{ ...body, empresa_id: targetEmpresaId, created_at: new Date().toISOString() }])
          });
          if (insertRes.ok) {
            const created = await insertRes.json();
            return res.status(201).json(Array.isArray(created) ? created[0] : created);
          }
        } catch (e) {
          console.warn('[SecureRH] employee_absences insert fallback');
        }
        return res.status(200).json({ success: true, ...body });
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 0.1 SUBMÓDULO: RESCISÕES / EXTINÇÃO LABORAL (LABOR TERMINATIONS)
    // ──────────────────────────────────────────────────────────────────────────
    if (isLaborTerminations) {
      if (req.method === 'GET') {
        const results = [];
        const seenEmp = new Set();
        try {
          const fetchRes = await fetch(`${config.supabaseUrl}/rest/v1/labor_terminations?empresa_id=eq.${targetEmpresaId}&order=created_at.desc`, {
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          });
          if (fetchRes.ok) {
            const ltData = await fetchRes.json();
            if (Array.isArray(ltData)) {
              for (const row of ltData) {
                if (row?.employee_id) seenEmp.add(String(row.employee_id));
                results.push(row);
              }
            }
          }
        } catch (e) {}
        try {
          const docRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${targetEmpresaId}&tipo=eq.labor_termination&order=created_at.desc`, {
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          });
          if (docRes.ok) {
            const docRows = await docRes.json();
            for (const r of (Array.isArray(docRows) ? docRows : [])) {
              try {
                const parsed = JSON.parse(r.descricao || '{}');
                const eid = String(parsed.employee_id || r.titulo_documento || '');
                if (!eid || !seenEmp.has(eid)) {
                  if (eid) seenEmp.add(eid);
                  results.push({ ...parsed, id: parsed.id || r.id, empresa_id: targetEmpresaId, created_at: r.created_at });
                }
              } catch {}
            }
          }
        } catch (e) {}
        try {
          const disRes = await fetch(`${config.supabaseUrl}/rest/v1/colaboradores?empresa_id=eq.${targetEmpresaId}&status=eq.dismissed&select=id,name,nome,role,cargo,salary,salario,dismissed_at,dismissal_reason,dismissal_ordered_by,dismissal_observations`, {
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          });
          if (disRes.ok) {
            const disRows = await disRes.json();
            for (const d of (Array.isArray(disRows) ? disRows : [])) {
              if (!seenEmp.has(String(d.id))) {
                seenEmp.add(String(d.id));
                results.push({
                  id: `LT-${d.id}`,
                  empresa_id: targetEmpresaId,
                  employee_id: d.id,
                  employee_name: d.name || d.nome || 'Colaborador',
                  employee_role: d.role || d.cargo || '---',
                  salary: Number(d.salary ?? d.salario ?? 0),
                  dismissal_date: d.dismissed_at || '',
                  last_work_date: d.dismissed_at || '',
                  reason: d.dismissal_reason || 'Extinção Laboral',
                  ordered_by: d.dismissal_ordered_by || 'Direcção de RH',
                  observations: d.dismissal_observations || '',
                  indemnity_total: 0,
                  created_at: d.dismissed_at || new Date().toISOString()
                });
              }
            }
          }
        } catch (e) {}
        return res.status(200).json(results);
      }

      if (req.method === 'POST') {
        const body = req.body || {};
        const empId = body.employee_id;
        if (!empId) {
          return res.status(400).json({ error: 'Colaborador obrigatório para extinção laboral.' });
        }
        const empCheck = await assertEmployeeActiveForWrite(config, authHeader, targetEmpresaId, empId);
        if (!empCheck.ok) {
          return res.status(409).json({ error: 'Este colaborador já se encontra demitido com processo de extinção registado.' });
        }
        const dismissalDate = body.dismissal_date || body.last_work_date || new Date().toISOString().split('T')[0];
        const reasonVal = body.reason || 'Mútuo Acordo';
        const orderedByVal = body.ordered_by || auth.email || 'Direcção de RH';
        const obsVal = body.observations || '';

        const patchEmpRes = await fetch(
          `${config.supabaseUrl}/rest/v1/colaboradores?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(empId))}`,
          {
            method: 'PATCH',
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
            body: JSON.stringify({
              status: 'dismissed',
              estado: 'dismissed',
              dismissed_at: dismissalDate,
              data_saida: dismissalDate,
              dismissal_reason: reasonVal,
              motivo_saida: reasonVal,
              dismissal_ordered_by: orderedByVal,
              dismissal_observations: obsVal,
              updated_at: new Date().toISOString()
            })
          }
        );
        if (!patchEmpRes.ok) {
          const errJson = await patchEmpRes.json().catch(() => ({}));
          return res.status(400).json({ error: errJson.message || 'Erro ao actualizar estado do colaborador para demitido.' });
        }

        const terminationPayload = {
          empresa_id: targetEmpresaId,
          employee_id: String(empId),
          employee_name: body.employee_name || empCheck.emp?.name || empCheck.emp?.nome || 'Colaborador',
          employee_role: body.employee_role || empCheck.emp?.role || empCheck.emp?.cargo || '---',
          salary: Number(body.salary ?? empCheck.emp?.salary ?? 0),
          reason: reasonVal,
          dismissal_date: dismissalDate,
          last_work_date: body.last_work_date || dismissalDate,
          checklist: Array.isArray(body.checklist) ? body.checklist : [],
          proportional_salary: Number(body.proportional_salary || 0),
          unused_vacation: Number(body.unused_vacation || 0),
          holiday_bonus: Number(body.holiday_bonus || 0),
          indemnity_total: Number(body.indemnity_total || 0),
          ordered_by: orderedByVal,
          observations: obsVal,
          document_html: body.document_html || '',
          created_at: new Date().toISOString()
        };

        const insLt = await fetch(`${config.supabaseUrl}/rest/v1/labor_terminations`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([terminationPayload])
        });
        if (insLt.ok) {
          const saved = await insLt.json().catch(() => []);
          return res.status(201).json(Array.isArray(saved) ? saved[0] : saved);
        }

        const docIns = await fetch(`${config.supabaseUrl}/rest/v1/documentos_empresa`, {
          method: 'POST',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
          body: JSON.stringify([{
            empresa_id: targetEmpresaId,
            tipo: 'labor_termination',
            titulo_documento: String(empId),
            nome: `${terminationPayload.employee_name} - ${reasonVal}`,
            descricao: JSON.stringify(terminationPayload),
            data_emissao: dismissalDate,
            ativo: true
          }])
        });
        if (docIns.ok) {
          const savedDoc = await docIns.json().catch(() => []);
          const row = Array.isArray(savedDoc) ? savedDoc[0] : savedDoc;
          return res.status(201).json({ ...terminationPayload, id: row?.id || `LT-${empId}` });
        }

        return res.status(201).json({ ...terminationPayload, id: `LT-${empId}` });
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 1. SUBMÓDULO: COLABORADORES
    // ──────────────────────────────────────────────────────────────────────────
    if (isColaboradores) {
      const pathParts = pathname.split('/').filter(Boolean);
      let employeeId = null;
      const lastSeg = pathParts[pathParts.length - 1];
      if (pathParts.length >= 3 && !['colaboradores', 'employees', 'rh'].includes(lastSeg)) {
        if (!isNaN(Number(lastSeg)) || lastSeg.includes('-')) {
          employeeId = lastSeg;
        }
      }

      // GET /api/secure-rh/colaboradores ou /api/employees
      if (req.method === 'GET') {
        let url = `${config.supabaseUrl}/rest/v1/colaboradores?empresa_id=eq.${targetEmpresaId}&order=id.asc`;
        if (employeeId) {
          url = `${config.supabaseUrl}/rest/v1/colaboradores?empresa_id=eq.${targetEmpresaId}&id=eq.${employeeId}&limit=1`;
        }

        const fetchRes = await fetch(url, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });

        const data = await fetchRes.json();
        if (!fetchRes.ok) {
          return res.status(fetchRes.status).json({ error: data.message || 'Erro ao consultar colaboradores' });
        }

        if (employeeId) {
          return res.status(200).json(Array.isArray(data) && data.length > 0 ? data[0] : null);
        }

        // Normalizar dados para garantir compatibilidade com o frontend
        const normalized = (Array.isArray(data) ? data : []).map(emp => ({
          ...emp,
          name: emp.name || emp.nome || 'Colaborador',
          nome: emp.nome || emp.name || 'Colaborador',
          salary: Number(emp.salary || emp.salario || 0),
          salario: Number(emp.salario || emp.salary || 0),
          role: emp.role || emp.cargo || 'Funcionário',
          cargo: emp.cargo || emp.role || 'Funcionário',
          department: emp.department || emp.departamento || '',
          departamento: emp.departamento || emp.department || ''
        }));

        return res.status(200).json(normalized);
      }

      // POST /api/secure-rh/colaboradores (Criar colaborador)
      if (req.method === 'POST') {
        const body = req.body || {};
        const empName = (body.name || body.nome || '').trim();
        if (!empName) {
          return res.status(400).json({ error: 'O nome do colaborador é obrigatório.' });
        }

        // Anti-duplicação rigorosa dentro da empresa
        const existingEmpsRes = await fetch(
          `${config.supabaseUrl}/rest/v1/colaboradores?empresa_id=eq.${targetEmpresaId}&select=id,name,nome,bi,nif,inss_number,birth_date,data_nascimento`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        if (existingEmpsRes.ok) {
          const existingEmps = await existingEmpsRes.json().catch(() => []);
          const normBi = normalizeRhText(body.bi);
          const normNif = normalizeRhText(body.nif);
          const normInss = normalizeRhText(body.inss_number);
          const normName = normalizeRhText(empName);
          const normDob = normalizeRhText(body.birth_date || body.data_nascimento);
          const dup = (Array.isArray(existingEmps) ? existingEmps : []).find(ex => {
            if (normBi && normBi !== '0000' && normalizeRhText(ex.bi) === normBi) return true;
            if (normNif && normNif !== '0000' && normalizeRhText(ex.nif) === normNif) return true;
            if (normInss && normInss !== '0000' && normalizeRhText(ex.inss_number) === normInss) return true;
            const exName = normalizeRhText(ex.name || ex.nome);
            const exDob = normalizeRhText(ex.birth_date || ex.data_nascimento);
            if (normName && exName === normName && (!normDob || !exDob || normDob === exDob)) return true;
            return false;
          });
          if (dup) {
            return res.status(409).json({
              error: `Registo duplicado bloqueado: já existe o colaborador "${dup.name || dup.nome}" com os mesmos dados (Nome/BI/NIF/INSS).`,
              code: 'DUPLICATE_EMPLOYEE'
            });
          }
        }

        const salaryVal = Number(body.salary || body.salario || 0);

        const payload = {
          ...body,
          empresa_id: targetEmpresaId,
          company_id: Number(body.company_id || 0),
          security_level: Number(body.security_level || 1),
          name: empName,
          nome: empName,
          salary: salaryVal,
          salario: salaryVal,
          role: body.role || body.cargo || 'Funcionário',
          cargo: body.cargo || body.role || 'Funcionário',
          department: body.department || body.departamento || null,
          departamento: body.departamento || body.department || null,
          status: body.status || 'active',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };

        if (!payload.id || (typeof payload.id === 'string' && payload.id.trim() === '')) {
          delete payload.id;
        }

        const insertRes = await fetch(`${config.supabaseUrl}/rest/v1/colaboradores`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify([payload])
        });

        const created = await insertRes.json();
        if (!insertRes.ok) {
          return res.status(400).json({ error: created.message || 'Erro ao criar colaborador' });
        }

        return res.status(201).json(Array.isArray(created) ? created[0] : created);
      }

      // PUT /api/secure-rh/colaboradores/:id (Atualizar colaborador)
      if (req.method === 'PUT' || req.method === 'PATCH') {
        const targetId = employeeId || req.body?.id;
        if (!targetId) {
          return res.status(400).json({ error: 'ID do colaborador é obrigatório para atualização.' });
        }

        const body = req.body || {};
        const isReadmitting = String(body.status || body.estado || '').toLowerCase() === 'active';
        if (!isReadmitting) {
          const empCheck = await assertEmployeeActiveForWrite(config, authHeader, targetEmpresaId, targetId);
          if (!empCheck.ok) return res.status(empCheck.status).json({ error: empCheck.error, code: 'EMPLOYEE_DISMISSED_READONLY' });
        }
        const empName = (body.name || body.nome || '').trim();
        const salaryVal = body.salary !== undefined || body.salario !== undefined ? Number(body.salary ?? body.salario) : undefined;

        const updatePayload = { ...body, updated_at: new Date().toISOString() };
        delete updatePayload.id;
        delete updatePayload.empresa_id;

        if (empName) {
          updatePayload.name = empName;
          updatePayload.nome = empName;
        }
        if (salaryVal !== undefined) {
          updatePayload.salary = salaryVal;
          updatePayload.salario = salaryVal;
        }
        if (body.role || body.cargo) {
          updatePayload.role = body.role || body.cargo;
          updatePayload.cargo = body.cargo || body.role;
        }

        const updateRes = await fetch(`${config.supabaseUrl}/rest/v1/colaboradores?empresa_id=eq.${targetEmpresaId}&id=eq.${targetId}`, {
          method: 'PATCH',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify(updatePayload)
        });

        const updated = await updateRes.json();
        if (!updateRes.ok) {
          return res.status(400).json({ error: updated.message || 'Erro ao atualizar colaborador' });
        }

        return res.status(200).json(Array.isArray(updated) && updated.length > 0 ? updated[0] : updated);
      }

      // DELETE /api/secure-rh/colaboradores/:id — BLOQUEADO POR SEGURANÇA
      if (req.method === 'DELETE') {
        return res.status(403).json({
          error: 'Eliminação permanente de colaboradores desativada. Utilize o processo de Demissão / Extinção de Vínculo Laboral.'
        });
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 2. SUBMÓDULO: PROCESSAMENTO SALARIAL (PAYROLL)
    // ──────────────────────────────────────────────────────────────────────────
    if (isPayroll) {
      if (req.method === 'GET') {
        const mesRef = parsedUrl.searchParams.get('mes_referencia') || req.query?.mes_referencia;
        let url = `${config.supabaseUrl}/rest/v1/hr_processamentos?empresa_id=eq.${targetEmpresaId}&order=created_at.desc`;
        if (mesRef) {
          url += `&mes_referencia=eq.${encodeURIComponent(mesRef)}`;
        }

        const fetchRes = await fetch(url, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });

        const data = await fetchRes.json();
        if (!fetchRes.ok) {
          return res.status(fetchRes.status).json({ error: data.message || 'Erro ao consultar folha de pagamento' });
        }

        return res.status(200).json(data);
      }

      if (req.method === 'POST') {
        const { colaborador_id, raw_colaborador_id, mes_referencia, dados_processamento, is_processed = true } = req.body || {};
        const empIdToCheck = colaborador_id || req.body?.employee_id;
        if (empIdToCheck) {
          const empCheck = await assertEmployeeActiveForWrite(config, authHeader, targetEmpresaId, empIdToCheck);
          if (!empCheck.ok) return res.status(empCheck.status).json({ error: empCheck.error, code: 'EMPLOYEE_DISMISSED_READONLY' });
        }
        if (!colaborador_id || !mes_referencia) {
          return res.status(400).json({ error: 'colaborador_id e mes_referencia são obrigatórios.' });
        }

        const rawColabId = colaborador_id;
        const matchSet = getRhColabMatchSet(colaborador_id, raw_colaborador_id || dados_processamento?.employee?.id);

        // Regra: Para processar novo salário, primeiro deve processar assiduidade
        const existingPayrollRows = await getPayrollRowsForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
        if (existingPayrollRows.length === 0) {
          const attRows = await getAttendanceRowsForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
          if (!attRows.some(a => a.is_processed === true)) {
            return res.status(409).json({
              error: 'Para processar o salário, primeiro deve processar a Assiduidade deste colaborador no mês selecionado.'
            });
          }
        }

        const isNumeric = !isNaN(Number(rawColabId)) && !String(rawColabId).includes('-');
        const safeColabId = isNumeric ? parseInt(String(rawColabId), 10) : String(rawColabId);

        const payload = {
          empresa_id: targetEmpresaId,
          colaborador_id: safeColabId,
          mes_referencia: mes_referencia,
          dados_processamento: dados_processamento || {},
          is_processed: Boolean(is_processed),
          updated_at: new Date().toISOString()
        };

        const upsertRes = await fetch(`${config.supabaseUrl}/rest/v1/hr_processamentos?on_conflict=empresa_id,colaborador_id,mes_referencia`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates,return=representation'
          },
          body: JSON.stringify([payload])
        });

        const saved = await upsertRes.json();
        if (!upsertRes.ok) {
          return res.status(400).json({ error: saved.message || 'Erro ao guardar processamento salarial' });
        }

        return res.status(200).json(Array.isArray(saved) ? saved[0] : saved);
      }

      if (req.method === 'DELETE') {
        const colaborador_id = parsedUrl.searchParams.get('colaborador_id') || req.query?.colaborador_id || req.body?.colaborador_id;
        const raw_colaborador_id = parsedUrl.searchParams.get('raw_colaborador_id') || req.query?.raw_colaborador_id || req.body?.raw_colaborador_id || colaborador_id;
        const mes_referencia = parsedUrl.searchParams.get('mes_referencia') || req.query?.mes_referencia || req.body?.mes_referencia;

        if (!colaborador_id || !mes_referencia) {
          return res.status(400).json({ error: 'colaborador_id e mes_referencia são obrigatórios para desprocessar.' });
        }

        const matchSet = getRhColabMatchSet(colaborador_id, raw_colaborador_id);

        // Regra 1: Bloquear desprocessamento se já existir Ordem de Transferência ou pagamento realizado
        const linkedOrder = await hasTransferOrderForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
        if (linkedOrder) {
          return res.status(409).json({
            error: `Salário já associado à Ordem de Transferência (${linkedOrder}). Apague primeiro a transferência de salário para depois desprocessar o salário.`
          });
        }

        // Fetch existing rows for this company + period to match by raw ID, numeric ID, or embedded employee.id cleanly across text/int32/UUID schemas
        const matchedRows = await getPayrollRowsForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
        if (matchedRows.some(r => String(r.dados_processamento?.status || '').toLowerCase() === 'paid' || String(r.dados_processamento?.status || '').toLowerCase() === 'transferido')) {
          return res.status(409).json({
            error: 'Não é possível desprocessar/apagar este salário porque já foi pago/transferido. Apague primeiro a transferência de salário.'
          });
        }

        const matchedIds = matchedRows.map(r => r.id).filter(Boolean);

        if (matchedIds.length > 0) {
          const inFilter = matchedIds.map(id => `"${id}"`).join(',');
          const deleteByIdRes = await fetch(
            `${config.supabaseUrl}/rest/v1/hr_processamentos?empresa_id=eq.${targetEmpresaId}&id=in.(${encodeURIComponent(inFilter)})`,
            {
              method: 'DELETE',
              headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
            }
          );
          if (!deleteByIdRes.ok) {
            const errData = await deleteByIdRes.json().catch(() => ({}));
            return res.status(400).json({ error: errData.message || 'Erro ao desprocessar folha salarial' });
          }
          return res.status(200).json({ success: true, deleted: matchedIds.length, message: 'Folha desprocessada com sucesso' });
        }

        const isNum = /^\d+$/.test(String(colaborador_id));
        const safeColab = isNum ? parseInt(String(colaborador_id), 10) : String(colaborador_id);
        const deleteRes = await fetch(
          `${config.supabaseUrl}/rest/v1/hr_processamentos?empresa_id=eq.${targetEmpresaId}&colaborador_id=eq.${encodeURIComponent(String(safeColab))}&mes_referencia=eq.${encodeURIComponent(mes_referencia)}`,
          {
            method: 'DELETE',
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          }
        );

        if (!deleteRes.ok) {
          const errData = await deleteRes.json().catch(() => ({}));
          return res.status(400).json({ error: errData.message || 'Erro ao desprocessar folha salarial' });
        }

        return res.status(200).json({ success: true, message: 'Folha desprocessada com sucesso' });
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 3. SUBMÓDULO: ASSIDUIDADE (ATTENDANCE)
    // ──────────────────────────────────────────────────────────────────────────
    if (isAttendance) {
      if (req.method === 'GET') {
        const mesRef = parsedUrl.searchParams.get('mes_referencia') || req.query?.mes_referencia;
        const processedOnly = (parsedUrl.searchParams.get('processed_only') || req.query?.processed_only) === '1';
        let url = `${config.supabaseUrl}/rest/v1/hr_assiduidade?empresa_id=eq.${targetEmpresaId}&order=updated_at.desc`;
        if (mesRef) {
          url += `&mes_referencia=eq.${encodeURIComponent(mesRef)}`;
        }
        if (processedOnly) {
          url += `&is_processed=eq.true`;
        }

        const fetchRes = await fetch(url, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });

        const data = await fetchRes.json();
        if (!fetchRes.ok) {
          return res.status(fetchRes.status).json({ error: data.message || 'Erro ao consultar assiduidade' });
        }

        return res.status(200).json(data);
      }

      if (req.method === 'POST') {
        const { colaborador_id, raw_colaborador_id, mes_referencia, mapa, is_processed } = req.body || {};
        const attEmpIdToCheck = colaborador_id || req.body?.employee_id;
        if (attEmpIdToCheck) {
          const empCheck = await assertEmployeeActiveForWrite(config, authHeader, targetEmpresaId, attEmpIdToCheck);
          if (!empCheck.ok) return res.status(empCheck.status).json({ error: empCheck.error, code: 'EMPLOYEE_DISMISSED_READONLY' });
        }
        if (!colaborador_id || !mes_referencia) {
          return res.status(400).json({ error: 'colaborador_id e mes_referencia são obrigatórios.' });
        }

        const matchSet = getRhColabMatchSet(colaborador_id, raw_colaborador_id);
        const existingAttRows = await getAttendanceRowsForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
        const alreadyProcessed = existingAttRows.some(r => r.is_processed === true);

        // Regra: Quando assiduidade já está processada, não pode processar novamente no mesmo mês
        if (alreadyProcessed && is_processed === true) {
          return res.status(409).json({
            error: `A assiduidade deste colaborador para ${mes_referencia} já foi processada e não pode ser processada novamente.`
          });
        }

        // Regra: Não desprocessar assiduidade sem desprocessar salário (e transferência) primeiro
        if (alreadyProcessed && is_processed === false) {
          const linkedOrder = await hasTransferOrderForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
          if (linkedOrder) {
            return res.status(409).json({
              error: `Salário já transferido (${linkedOrder}). Apague primeiro a transferência de salário e depois desprocesse o salário antes de desprocessar a assiduidade.`
            });
          }
          const linkedPayroll = await getPayrollRowsForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
          if (linkedPayroll.length > 0) {
            return res.status(409).json({
              error: 'Não é possível desprocessar a assiduidade sem desprocessar primeiro o salário deste colaborador neste mês.'
            });
          }
        }

        const rawColabId = colaborador_id;
        const isNumeric = !isNaN(Number(rawColabId)) && !String(rawColabId).includes('-');
        const safeColabId = isNumeric ? parseInt(String(rawColabId), 10) : String(rawColabId);

        const payload = {
          empresa_id: targetEmpresaId,
          colaborador_id: safeColabId,
          mes_referencia: mes_referencia,
          ...(mapa !== undefined ? { mapa } : {}),
          ...(is_processed !== undefined ? { is_processed: Boolean(is_processed) } : {}),
          updated_at: new Date().toISOString()
        };

        const upsertRes = await fetch(`${config.supabaseUrl}/rest/v1/hr_assiduidade?on_conflict=colaborador_id,mes_referencia`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates,return=representation'
          },
          body: JSON.stringify([payload])
        });

        const saved = await upsertRes.json();
        if (!upsertRes.ok) {
          return res.status(400).json({ error: saved.message || 'Erro ao guardar mapa de assiduidade' });
        }

        return res.status(200).json(Array.isArray(saved) ? saved[0] : saved);
      }

      if (req.method === 'DELETE') {
        const colaborador_id = parsedUrl.searchParams.get('colaborador_id') || req.query?.colaborador_id || req.body?.colaborador_id;
        const raw_colaborador_id = parsedUrl.searchParams.get('raw_colaborador_id') || req.query?.raw_colaborador_id || req.body?.raw_colaborador_id || colaborador_id;
        const mes_referencia = parsedUrl.searchParams.get('mes_referencia') || req.query?.mes_referencia || req.body?.mes_referencia;

        if (!colaborador_id || !mes_referencia) {
          return res.status(400).json({ error: 'colaborador_id e mes_referencia são obrigatórios para apagar assiduidade.' });
        }

        const matchSet = getRhColabMatchSet(colaborador_id, raw_colaborador_id);

        const linkedOrder = await hasTransferOrderForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
        if (linkedOrder) {
          return res.status(409).json({
            error: `Salário já transferido (${linkedOrder}). Apague primeiro a transferência de salário e desprocesse o salário antes de apagar a assiduidade.`
          });
        }
        const linkedPayroll = await getPayrollRowsForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
        if (linkedPayroll.length > 0) {
          return res.status(409).json({
            error: 'Não é possível apagar/desprocessar a assiduidade sem desprocessar primeiro o salário deste colaborador neste mês.'
          });
        }

        const existingAttRows = await getAttendanceRowsForEmployeeMonth(config, authHeader, targetEmpresaId, mes_referencia, matchSet);
        const idsToDelete = existingAttRows.map(r => r.id).filter(Boolean);
        if (idsToDelete.length > 0) {
          const inFilter = idsToDelete.map(id => `"${id}"`).join(',');
          const deleteRes = await fetch(
            `${config.supabaseUrl}/rest/v1/hr_assiduidade?empresa_id=eq.${targetEmpresaId}&id=in.(${encodeURIComponent(inFilter)})`,
            {
              method: 'DELETE',
              headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
            }
          );
          if (!deleteRes.ok) {
            const errData = await deleteRes.json().catch(() => ({}));
            return res.status(400).json({ error: errData.message || 'Erro ao apagar assiduidade' });
          }
          return res.status(200).json({ success: true, deleted: idsToDelete.length, message: 'Assiduidade removida com sucesso' });
        }

        return res.status(200).json({ success: true, deleted: 0, message: 'Assiduidade removida com sucesso' });
      }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 4. SUBMÓDULO: PROFISSÕES (PROFESSIONS)
    // ──────────────────────────────────────────────────────────────────────────
    if (isProfessions) {
      const pathParts = pathname.split('/').filter(Boolean);
      let professionId = null;
      if (pathParts.length >= 3 && !['professions', 'profissoes', 'profissao'].includes(pathParts[pathParts.length - 1])) {
        professionId = pathParts[pathParts.length - 1];
      }
      if (!professionId) {
        professionId = parsedUrl.searchParams.get('id') || req.query?.id;
      }

      // GET /api/secure-rh/professions ou /api/professions
      if (req.method === 'GET') {
        let url = `${config.supabaseUrl}/rest/v1/professions?empresa_id=eq.${targetEmpresaId}&order=name.asc`;
        if (professionId) {
          url = `${config.supabaseUrl}/rest/v1/professions?empresa_id=eq.${targetEmpresaId}&id=eq.${professionId}&limit=1`;
        }

        const fetchRes = await fetch(url, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });

        const data = await fetchRes.json();
        if (!fetchRes.ok) {
          return res.status(fetchRes.status).json({ error: data.message || 'Erro ao consultar profissões' });
        }

        if (professionId) {
          const item = Array.isArray(data) && data.length > 0 ? data[0] : null;
          if (!item) return res.status(404).json({ error: 'Profissão não encontrada' });
          return res.status(200).json({
            ...item,
            name: item.name || item.nome || 'Profissão',
            nome: item.nome || item.name || 'Profissão',
            inss_profession: item.inss_profession || '',
            base_salary: Number(item.base_salary || item.salario_base || 0),
            salario_base: Number(item.salario_base || item.base_salary || 0),
            acerto_salarial: Number(item.acerto_salarial || 0),
            descricao: item.descricao || ''
          });
        }

        const normalized = (Array.isArray(data) ? data : []).map(p => ({
          ...p,
          name: p.name || p.nome || 'Profissão',
          nome: p.nome || p.name || 'Profissão',
          inss_profession: p.inss_profession || '',
          base_salary: Number(p.base_salary || p.salario_base || 0),
          salario_base: Number(p.salario_base || p.base_salary || 0),
          acerto_salarial: Number(p.acerto_salarial || 0),
          descricao: p.descricao || ''
        }));

        return res.status(200).json(normalized);
      }

      // POST /api/secure-rh/professions ou /api/professions
      if (req.method === 'POST') {
        const body = req.body || {};
        const pName = (body.name || body.nome || '').trim();
        if (!pName) {
          return res.status(400).json({ error: 'O nome da profissão é obrigatório.' });
        }

        const existingProfRes = await fetch(
          `${config.supabaseUrl}/rest/v1/professions?empresa_id=eq.${targetEmpresaId}&select=id,name,nome`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        if (existingProfRes.ok) {
          const existingProfs = await existingProfRes.json().catch(() => []);
          const dupProf = (Array.isArray(existingProfs) ? existingProfs : []).find(
            p => normalizeRhText(p.name || p.nome) === normalizeRhText(pName)
          );
          if (dupProf) {
            return res.status(409).json({
              error: `Não é possível duplicar: já existe uma profissão registada com o nome "${dupProf.name || dupProf.nome}".`,
              code: 'DUPLICATE_PROFESSION'
            });
          }
        }

        const baseSalary = Number(body.base_salary || body.salario_base || 0);
        const acertoSalarial = Number(body.acerto_salarial || 0);

        const payload = {
          empresa_id: targetEmpresaId,
          name: pName,
          nome: pName,
          inss_profession: body.inss_profession || null,
          base_salary: baseSalary,
          salario_base: baseSalary,
          acerto_salarial: acertoSalarial,
          descricao: body.descricao || null,
          created_at: new Date().toISOString()
        };

        if (body.id && typeof body.id === 'string' && body.id.length > 10) {
          payload.id = body.id;
        }

        const insertRes = await fetch(`${config.supabaseUrl}/rest/v1/professions`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify([payload])
        });

        const created = await insertRes.json();
        if (!insertRes.ok) {
          return res.status(400).json({ error: created.message || 'Erro ao criar profissão' });
        }

        const saved = (Array.isArray(created) ? created[0] : created) || {};
        return res.status(201).json({
          ...saved,
          name: saved?.name || saved?.nome || pName,
          nome: saved?.nome || saved?.name || pName,
          base_salary: Number(saved?.base_salary ?? saved?.salario_base ?? baseSalary),
          salario_base: Number(saved?.salario_base ?? saved?.base_salary ?? baseSalary)
        });
      }

      // PUT /api/secure-rh/professions/:id ou /api/professions/:id
      if (req.method === 'PUT' || req.method === 'PATCH') {
        const targetId = professionId || req.body?.id;
        if (!targetId) {
          return res.status(400).json({ error: 'ID da profissão é obrigatório para atualização.' });
        }

        const body = req.body || {};
        const pName = (body.name || body.nome || '').trim();
        if (pName) {
          const existingProfRes = await fetch(
            `${config.supabaseUrl}/rest/v1/professions?empresa_id=eq.${targetEmpresaId}&select=id,name,nome`,
            { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
          );
          if (existingProfRes.ok) {
            const existingProfs = await existingProfRes.json().catch(() => []);
            const dupProf = (Array.isArray(existingProfs) ? existingProfs : []).find(
              p => String(p.id) !== String(targetId) && normalizeRhText(p.name || p.nome) === normalizeRhText(pName)
            );
            if (dupProf) {
              return res.status(409).json({
                error: `Não é possível duplicar: já existe outra profissão registada com o nome "${dupProf.name || dupProf.nome}".`,
                code: 'DUPLICATE_PROFESSION'
              });
            }
          }
        }
        const baseSalary = body.base_salary !== undefined || body.salario_base !== undefined 
          ? Number(body.base_salary || body.salario_base || 0) 
          : undefined;

        const updatePayload = {};
        if (pName) {
          updatePayload.name = pName;
          updatePayload.nome = pName;
        }
        if (body.inss_profession !== undefined) updatePayload.inss_profession = body.inss_profession;
        if (baseSalary !== undefined) {
          updatePayload.base_salary = baseSalary;
          updatePayload.salario_base = baseSalary;
        }
        if (body.acerto_salarial !== undefined) updatePayload.acerto_salarial = Number(body.acerto_salarial);
        if (body.descricao !== undefined) updatePayload.descricao = body.descricao;

        const updateRes = await fetch(`${config.supabaseUrl}/rest/v1/professions?empresa_id=eq.${targetEmpresaId}&id=eq.${targetId}`, {
          method: 'PATCH',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify(updatePayload)
        });

        const updated = await updateRes.json();
        if (!updateRes.ok) {
          return res.status(400).json({ error: updated.message || 'Erro ao atualizar profissão' });
        }

        const saved = Array.isArray(updated) && updated.length > 0 ? updated[0] : updated;
        return res.status(200).json(saved);
      }

      // DELETE /api/secure-rh/professions/:id ou /api/professions/:id
      if (req.method === 'DELETE') {
        const targetId = professionId || req.body?.id;
        if (!targetId) {
          return res.status(400).json({ error: 'ID da profissão é obrigatório para exclusão.' });
        }

        // Bloquear eliminação de profissão vinculada a funcionários com salários processados ou histórico
        const profFetch = await fetch(
          `${config.supabaseUrl}/rest/v1/professions?empresa_id=eq.${targetEmpresaId}&id=eq.${encodeURIComponent(String(targetId))}&limit=1`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        const profRows = profFetch.ok ? await profFetch.json().catch(() => []) : [];
        const targetProf = Array.isArray(profRows) && profRows[0] ? profRows[0] : null;
        const targetProfNorm = normalizeRhText(targetProf?.name || targetProf?.nome || '');

        const empFetch = await fetch(
          `${config.supabaseUrl}/rest/v1/colaboradores?empresa_id=eq.${targetEmpresaId}&select=id,profession_id,role,cargo,profession_name`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        const empRows = empFetch.ok ? await empFetch.json().catch(() => []) : [];
        const linkedEmpIds = new Set(
          (Array.isArray(empRows) ? empRows : [])
            .filter(e =>
              String(e.profession_id || '') === String(targetId) ||
              (targetProfNorm && (
                normalizeRhText(e.profession_name) === targetProfNorm ||
                normalizeRhText(e.role) === targetProfNorm ||
                normalizeRhText(e.cargo) === targetProfNorm
              ))
            )
            .map(e => String(e.id))
        );

        const procFetch = await fetch(
          `${config.supabaseUrl}/rest/v1/hr_processamentos?empresa_id=eq.${targetEmpresaId}&select=id,colaborador_id,is_processed,dados_processamento`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        const procRows = procFetch.ok ? await procFetch.json().catch(() => []) : [];
        const hasProcessedHistory = (Array.isArray(procRows) ? procRows : []).some(pr => {
          const cid = String(pr.colaborador_id ?? pr.dados_processamento?.employee?.id ?? '');
          const procProfId = String(pr.dados_processamento?.employee?.profession_id ?? '');
          const procProfNorm = normalizeRhText(
            pr.dados_processamento?.employee?.profession_name ||
            pr.dados_processamento?.employee?.role ||
            ''
          );
          return linkedEmpIds.has(cid) || procProfId === String(targetId) || (targetProfNorm && procProfNorm === targetProfNorm);
        });

        if (hasProcessedHistory) {
          return res.status(409).json({
            error: 'Não é possível apagar esta profissão porque existem funcionários com salários já processados ou histórico salarial associado.',
            code: 'PROFESSION_HAS_PAYROLL_HISTORY'
          });
        }

        if (linkedEmpIds.size > 0) {
          return res.status(409).json({
            error: 'Não é possível apagar esta profissão porque existem colaboradores vinculados à mesma.',
            code: 'PROFESSION_HAS_EMPLOYEES'
          });
        }

        const deleteRes = await fetch(`${config.supabaseUrl}/rest/v1/professions?empresa_id=eq.${targetEmpresaId}&id=eq.${targetId}`, {
          method: 'DELETE',
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });

        if (!deleteRes.ok) {
          const errData = await deleteRes.json().catch(() => ({}));
          return res.status(400).json({ error: errData.message || 'Erro ao excluir profissão' });
        }

        return res.status(200).json({ success: true, message: 'Profissão removida com sucesso' });
      }
    }

    return res.status(404).json({ error: 'Sub-rota de RH não encontrada' });
  } catch (err) {
    console.error('[SecureRHHandler] Erro não tratado:', err);
    return res.status(500).json({ error: err.message || 'Erro interno no módulo de RH' });
  }
}
