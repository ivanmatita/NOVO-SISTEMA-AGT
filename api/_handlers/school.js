/**
 * api/_handlers/school.js
 * Handler Serverless Unificado de Gestão Escolar (Multi-tenant + Supabase Service Role).
 * Garante conexão 100% persistente de todas as áreas escolares com o Supabase.
 */

import crypto from 'node:crypto';
import { getEnvConfig, setCORS } from '../_env.js';
import { authenticateRequest } from '../_auth.js';

const TABLE_MAP = {
  students: 'escola_alunos',
  teachers: 'escola_professores',
  classes: 'escola_turmas',
  tuitions: 'escola_propinas',
  grades: 'escola_notas',
  secretaria: 'escola_documentos_secretaria',
  discipline: 'escola_disciplina',
  library: 'escola_biblioteca',
  transport: 'escola_transporte',
  ext: 'documentos_empresa',
};

const ALLOWED_COLUMNS = {
  escola_alunos: new Set([
    'id', 'empresa_id', 'matricula', 'nome', 'nif', 'bi_numero', 'data_nascimento',
    'classe', 'turma', 'turno', 'curso', 'valor_propina', 'encarregado',
    'encarregado_tel', 'encarregado_email', 'morada', 'status', 'data_matricula',
    'observacoes', 'created_at', 'updated_at', 'estado', 'genero', 'numero', 'telefone', 'turma_id'
  ]),
  escola_professores: new Set([
    'id', 'empresa_id', 'nome', 'nif', 'bi_numero', 'disciplina', 'grau_academico',
    'contrato', 'salario', 'telefone', 'email', 'status', 'created_at', 'updated_at', 'bi', 'disciplinas'
  ]),
  escola_turmas: new Set([
    'id', 'empresa_id', 'nome', 'classe', 'sala', 'turno', 'diretor_nome',
    'diretor_id', 'vagas', 'inscritos', 'ano_lectivo', 'created_at', 'updated_at', 'nivel'
  ]),
  escola_propinas: new Set([
    'id', 'empresa_id', 'aluno_id', 'aluno_nome', 'mes', 'ano_lectivo', 'valor_base',
    'multa', 'desconto', 'valor_final', 'status', 'data_pagamento', 'metodo',
    'recibo_n', 'observacoes', 'created_at', 'updated_at', 'pago', 'valor'
  ]),
  escola_notas: new Set([
    'id', 'empresa_id', 'aluno_id', 'aluno_nome', 'disciplina', 'trimestre',
    'mac', 'npp', 'npt', 'mt', 'status', 'created_at', 'updated_at', 'ano_lectivo', 'nota'
  ]),
  escola_documentos_secretaria: new Set([
    'id', 'empresa_id', 'aluno_id', 'aluno_nome', 'tipo_documento', 'numero_documento',
    'data_emissao', 'finalidade', 'observacoes', 'created_at', 'updated_at', 'tipo', 'url'
  ]),
  escola_disciplina: new Set([
    'id', 'empresa_id', 'aluno_id', 'aluno_nome', 'turma', 'tipo_registo',
    'data_ocorrencia', 'justificada', 'descricao', 'medidas_tomadas', 'created_at',
    'updated_at', 'codigo', 'nome', 'professor_id'
  ]),
  escola_biblioteca: new Set([
    'id', 'empresa_id', 'titulo', 'autor', 'isbn', 'categoria',
    'quantidade', 'emprestados', 'status', 'created_at', 'updated_at'
  ]),
  escola_transporte: new Set([
    'id', 'empresa_id', 'nome', 'motorista', 'telefone', 'viatura',
    'capacidade', 'alunos_inscritos', 'valor_mensal', 'status', 'created_at',
    'updated_at', 'aluno_id', 'rota', 'veiculo'
  ]),
  documentos_empresa: new Set([
    'id', 'empresa_id', 'titulo_documento', 'descricao', 'data_emissao', 'prioridade',
    'observacoes', 'arquivo_id', 'arquivo_url', 'nome_arquivo', 'tipo_arquivo',
    'tamanho_arquivo', 'criado_por', 'updated_by', 'ativo', 'created_at', 'updated_at',
    'ano_exercicio', 'exercicio_fiscal_id', 'nome', 'tipo', 'url', 'validade'
  ]),
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidUuid(val) {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

function sanitizeRow(tableName, payload, empresaId, isUpdate = false, authUserId = null) {
  const allowed = ALLOWED_COLUMNS[tableName];
  const src = { ...(payload || {}) };

  // Compatibilidade: caso algum cliente antigo envie 'conteudo', mapear para 'descricao' em documentos_empresa
  if (tableName === 'documentos_empresa' && src.conteudo !== undefined && src.descricao === undefined) {
    src.descricao = typeof src.conteudo === 'string' ? src.conteudo : JSON.stringify(src.conteudo);
  }

  const clean = {};
  for (const [k, v] of Object.entries(src)) {
    if ((!allowed || allowed.has(k)) && v !== undefined) {
      clean[k] = v;
    }
  }

  if (tableName === 'documentos_empresa') {
    delete clean.id; // Em Produção documentos_empresa.id é bigint identity; em Staging é uuid default gen_random_uuid()
    for (const uuidCol of ['criado_por', 'updated_by', 'exercicio_fiscal_id']) {
      if (clean[uuidCol] !== undefined && !isValidUuid(String(clean[uuidCol]))) {
        if ((uuidCol === 'criado_por' || uuidCol === 'updated_by') && isValidUuid(String(authUserId || ''))) {
          clean[uuidCol] = authUserId;
        } else {
          delete clean[uuidCol];
        }
      }
    }
    for (const dateCol of ['data_emissao', 'validade']) {
      if (clean[dateCol] !== undefined) {
        const s = String(clean[dateCol] || '').trim().slice(0, 10);
        if (DATE_REGEX.test(s)) clean[dateCol] = s;
        else delete clean[dateCol];
      }
    }
    for (const intCol of ['arquivo_id', 'tamanho_arquivo']) {
      if (clean[intCol] !== undefined && clean[intCol] !== null) {
        const n = Number(clean[intCol]);
        if (Number.isFinite(n)) clean[intCol] = Math.trunc(n);
        else delete clean[intCol];
      }
    }
  }

  clean.empresa_id = empresaId;
  if (!isUpdate && tableName !== 'documentos_empresa' && (!clean.id || !isValidUuid(String(clean.id)))) clean.id = crypto.randomUUID();
  if (!isUpdate && !clean.created_at) clean.created_at = new Date().toISOString();
  if (isUpdate) {
    delete clean.id;
    clean.updated_at = new Date().toISOString();
  }
  return clean;
}

export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const config = getEnvConfig(req);
    const auth = await authenticateRequest(req);
    if (!auth.authenticated) {
      return res.status(401).json({ error: auth.message || 'Não autenticado' });
    }

    const activeCfg = auth.resolvedConfig || config;
    let bodyObj = req.body;
    if (typeof bodyObj === 'string') {
      try { bodyObj = JSON.parse(bodyObj); } catch { bodyObj = {}; }
    }

    const parsedUrl = new URL(req.url || '', `http://${req.headers?.host || 'localhost'}`);
    const pathname = parsedUrl.pathname.replace(/^\/api\/school\/?/, '');
    const parts = pathname.split('/').filter(Boolean);
    const resource = parts[0] || '';
    const recordId = parts[1] || '';

    const explicitEid = parsedUrl.searchParams.get('empresa_id') || req.headers?.['x-target-empresa-id'] || bodyObj?.empresa_id;
    let empresaId = auth.isSuperAdmin && explicitEid ? String(explicitEid) : (auth.empresa_id ? String(auth.empresa_id) : '');

    if (!empresaId && auth.user?.id) {
      const empLookup = await fetch(
        `${activeCfg.supabaseUrl}/rest/v1/empresas?auth_user_id=eq.${auth.user.id}&select=id&limit=1`,
        { headers: { apikey: activeCfg.serviceRoleKey, Authorization: `Bearer ${activeCfg.serviceRoleKey}` } }
      );
      const emps = await empLookup.json().catch(() => []);
      if (Array.isArray(emps) && emps[0]?.id) empresaId = String(emps[0].id);
    }

    if (!auth.isSuperAdmin && explicitEid && empresaId && String(explicitEid) !== String(empresaId)) {
      return res.status(403).json({ error: 'Acesso negado: violação de isolamento multi-empresa.' });
    }

    if (!empresaId) {
      return res.status(400).json({ error: 'empresa_id não identificado para Gestão Escolar.' });
    }

    const headers = {
      apikey: activeCfg.serviceRoleKey,
      Authorization: `Bearer ${activeCfg.serviceRoleKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    };

    const sbFetch = async (url, init = {}) => {
      const r = await fetch(url, { ...init, headers: { ...headers, ...(init.headers || {}) } });
      const data = await r.json().catch(() => null);
      if (!r.ok) {
        const err = new Error(data?.message || data?.error || `Erro Supabase HTTP ${r.status}`);
        err.statusCode = r.status >= 400 && r.status < 500 ? 400 : 500;
        throw err;
      }
      return data;
    };

    // 1. Batch loader: GET /api/school/all
    if (resource === 'all' && req.method === 'GET') {
      const [
        alunos, professores, turmas, propinas, notas,
        secretaria, disciplina, biblioteca, transporte,
        extDocs, produtos, empresaArr, gfxArr
      ] = await Promise.all([
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/escola_alunos?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/escola_professores?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/escola_turmas?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/escola_propinas?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/escola_notas?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/escola_documentos_secretaria?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/escola_disciplina?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/escola_biblioteca?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/escola_transporte?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${empresaId}&tipo=like.escola_*&order=created_at.desc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/produtos?empresa_id=eq.${empresaId}&order=nome.asc`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/empresas?id=eq.${empresaId}&select=id,nome_empresa,nome,nif,email,telefone,endereco,morada,municipio,provincia,pais,logo_url,header_image_url,footer_image_url,cor_primaria,cor_secundaria,texto_rodape&limit=1`).catch(() => []),
        sbFetch(`${activeCfg.supabaseUrl}/rest/v1/configuracoes_graficas?empresa_id=eq.${empresaId}&ativo=eq.true&order=created_at.desc&limit=5`).catch(() => []),
      ]);

      const rawInst = Array.isArray(empresaArr) && empresaArr[0] ? empresaArr[0] : null;
      const gfx = Array.isArray(gfxArr) && gfxArr[0] ? gfxArr[0] : null;
      const mergedInst = rawInst ? {
        ...rawInst,
        logo_url: rawInst.logo_url || gfx?.logo_url || gfx?.logotipo || '',
        cor_primaria: gfx?.cor_primaria || rawInst.cor_primaria || '#003366',
        cor_secundaria: gfx?.cor_secundaria || rawInst.cor_secundaria || '#0ea5e9',
        cabecalho: gfx?.cabecalho || '',
        rodape: gfx?.rodape || rawInst.texto_rodape || '',
      } : null;

      return res.status(200).json({
        alunos: Array.isArray(alunos) ? alunos : [],
        professores: Array.isArray(professores) ? professores : [],
        turmas: Array.isArray(turmas) ? turmas : [],
        propinas: Array.isArray(propinas) ? propinas : [],
        notas: Array.isArray(notas) ? notas : [],
        secretaria: Array.isArray(secretaria) ? secretaria : [],
        disciplina: Array.isArray(disciplina) ? disciplina : [],
        biblioteca: Array.isArray(biblioteca) ? biblioteca : [],
        transporte: Array.isArray(transporte) ? transporte : [],
        extDocs: Array.isArray(extDocs) ? extDocs : [],
        produtos: Array.isArray(produtos) ? produtos : [],
        institution: mergedInst,
        graphicConfigs: Array.isArray(gfxArr) ? gfxArr : [],
      });
    }

    // 2. Identidade Institucional & Logotipo da Escola: /api/school/institution
    if (resource === 'institution') {
      if (req.method === 'GET') {
        const [rows, gfxArr] = await Promise.all([
          sbFetch(`${activeCfg.supabaseUrl}/rest/v1/empresas?id=eq.${empresaId}&select=id,nome_empresa,nome,nif,email,telefone,endereco,morada,municipio,provincia,pais,logo_url,header_image_url,footer_image_url,cor_primaria,cor_secundaria,texto_rodape&limit=1`),
          sbFetch(`${activeCfg.supabaseUrl}/rest/v1/configuracoes_graficas?empresa_id=eq.${empresaId}&ativo=eq.true&order=created_at.desc&limit=1`).catch(() => [])
        ]);
        const base = Array.isArray(rows) && rows[0] ? rows[0] : {};
        const gfx = Array.isArray(gfxArr) && gfxArr[0] ? gfxArr[0] : null;
        return res.status(200).json({
          ...base,
          logo_url: base.logo_url || gfx?.logo_url || gfx?.logotipo || '',
          cor_primaria: gfx?.cor_primaria || base.cor_primaria || '#003366',
          cor_secundaria: gfx?.cor_secundaria || base.cor_secundaria || '#0ea5e9',
          cabecalho: gfx?.cabecalho || '',
          rodape: gfx?.rodape || base.texto_rodape || '',
        });
      }

      if (req.method === 'POST' || req.method === 'PUT') {
        const b = bodyObj || {};
        const now = new Date().toISOString();
        const empPatch = { updated_at: now };
        const cfgPatch = { updated_at: now };

        const fields = [
          'nome_empresa', 'nif', 'email', 'telefone', 'endereco', 'morada',
          'municipio', 'provincia', 'pais', 'logo_url', 'header_image_url',
          'footer_image_url', 'cor_primaria', 'cor_secundaria', 'texto_rodape'
        ];
        for (const f of fields) {
          if (b[f] !== undefined) {
            empPatch[f] = b[f];
            if (f !== 'cor_secundaria') cfgPatch[f] = b[f];
          }
        }
        if (b.nome_empresa !== undefined) empPatch.nome = b.nome_empresa;

        const updatedEmp = await sbFetch(
          `${activeCfg.supabaseUrl}/rest/v1/empresas?id=eq.${empresaId}`,
          { method: 'PATCH', body: JSON.stringify(empPatch) }
        );
        await fetch(
          `${activeCfg.supabaseUrl}/rest/v1/config_empresa?empresa_id=eq.${empresaId}`,
          { method: 'PATCH', headers, body: JSON.stringify(cfgPatch) }
        ).catch(() => null);

        return res.status(200).json(Array.isArray(updatedEmp) && updatedEmp[0] ? updatedEmp[0] : empPatch);
      }
    }

    // 3. CRUD padrão das tabelas escola_* e documentos_empresa (ext)
    const tableName = TABLE_MAP[resource];
    if (!tableName) {
      return res.status(404).json({ error: `Recurso escolar desconhecido: ${resource}` });
    }

    if (req.method === 'GET') {
      const extraFilter = resource === 'ext'
        ? `&tipo=${encodeURIComponent(parsedUrl.searchParams.get('tipo') ? `eq.${parsedUrl.searchParams.get('tipo')}` : 'like.escola_*')}`
        : '';
      const rows = await sbFetch(
        `${activeCfg.supabaseUrl}/rest/v1/${tableName}?empresa_id=eq.${empresaId}${extraFilter}&order=created_at.desc`
      );
      return res.status(200).json(Array.isArray(rows) ? rows : []);
    }

    if (req.method === 'POST') {
      const body = { ...(bodyObj || {}) };
      if (resource === 'ext' && (!body.tipo || !String(body.tipo).startsWith('escola_'))) {
        body.tipo = 'escola_geral';
      }
      const clean = sanitizeRow(tableName, body, empresaId, false, auth.user?.id || null);
      const inserted = await sbFetch(
        `${activeCfg.supabaseUrl}/rest/v1/${tableName}`,
        { method: 'POST', body: JSON.stringify(clean) }
      );
      return res.status(200).json(Array.isArray(inserted) ? inserted[0] : inserted);
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      if (!recordId) return res.status(400).json({ error: 'ID obrigatório para atualização.' });
      const clean = sanitizeRow(tableName, bodyObj || {}, empresaId, true, auth.user?.id || null);
      delete clean.id;
      const updated = await sbFetch(
        `${activeCfg.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`,
        { method: 'PATCH', body: JSON.stringify(clean) }
      );
      return res.status(200).json(Array.isArray(updated) && updated[0] ? updated[0] : { id: recordId, ...clean });
    }

    if (req.method === 'DELETE') {
      if (!recordId) return res.status(400).json({ error: 'ID obrigatório para eliminação.' });
      await sbFetch(
        `${activeCfg.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`,
        { method: 'DELETE' }
      );
      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: 'Método não suportado' });
  } catch (err) {
    console.error('[api/school] Erro:', err);
    return res.status(err?.statusCode || 500).json({ error: err?.message || 'Erro interno no serviço escolar' });
  }
}
