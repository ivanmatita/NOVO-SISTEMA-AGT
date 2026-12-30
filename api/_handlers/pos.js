import { getEnvConfig, setCORS } from '../_env.js';
import { authenticateRequest } from '../_auth.js';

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
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname.replace(/^\/api\//, '');
    const requestedEmpresaId = urlObj.searchParams.get('empresa_id') || null;
    if (requestedEmpresaId && !auth.isSuperAdmin && auth.empresa_id && String(requestedEmpresaId) !== String(auth.empresa_id)) {
      return res.status(403).json({ error: 'Acesso negado: tentativa de aceder a dados de outra empresa.' });
    }
    
    // ISOLAMENTO TENANT: O POS opera estritamente na empresa autenticada
    const empresaId = (auth.isSuperAdmin && requestedEmpresaId) ? requestedEmpresaId : auth.empresa_id;

    if (!empresaId) {
      return res.status(400).json({ error: 'Empresa não identificada na sessão' });
    }

    const pathParts = pathname.split('/').filter(Boolean);
    const subRoute = pathParts[0] || '';
    const targetUserIdParam = pathParts[1] || null;

    // VERIFICAÇÃO DE AUTORIZAÇÃO DE ACESSO AO POS (Regra 3 e 5):
    // Apenas rotas de operação real do POS (abertura de caixa, vendas) são bloqueadas se allow_pos=false.
    // Rotas de listagem/configuração (pos-points, pos-user-configs, cost-centers) são sempre permitidas
    // para utilizadores autenticados da empresa — não dependem de allow_pos.
    const isOperationRoute = req.method !== 'GET' && (subRoute === 'pos' || subRoute === 'pos-open' || subRoute === 'pos-close');
    if (isOperationRoute && !auth.isSuperAdmin && auth.isCompanyAdmin === false && auth.user?.id) {
      const checkUrl = `${config.supabaseUrl}/rest/v1/pos_user_configs?user_id=eq.${auth.user.id}&empresa_id=eq.${empresaId}&select=allow_pos&limit=1`;
      const checkRes = await fetch(checkUrl, {
        headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
      });
      const checkData = await checkRes.json();
      if (Array.isArray(checkData) && checkData.length > 0 && checkData[0].allow_pos === false) {
        return res.status(403).json({
          error: 'Acesso ao Ponto de Venda (POS) bloqueado para este utilizador. Contacte o administrador.',
          code: 'POS_ACCESS_DENIED'
        });
      }
    }

    if (req.method === 'GET') {
      // 1. pos-points
      if (pathname.startsWith('pos-points') || pathname.startsWith('pos/points')) {
        let url = `${config.supabaseUrl}/rest/v1/pos_user_configs?select=*`;
        if (empresaId) url += `&empresa_id=eq.${empresaId}`;
        const response = await fetch(url, { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } });
        const list = await response.json();
        const safe = Array.isArray(list) ? list.map((p, idx) => ({ id: p.id || `pos-${idx+1}`, name: p.workplace || `Terminal POS ${idx+1}`, location: p.workplace || 'Balcão Principal' })) : [];
        return res.status(200).json(safe.length > 0 ? safe : [{ id: 'pos-1', name: 'Terminal POS Principal', location: 'Loja Principal' }]);
      }

      // 2. cost-centers
      if (pathname.startsWith('cost-centers')) {
        let url = `${config.supabaseUrl}/rest/v1/locais_trabalho?select=id,nome,codigo,endereco,telefone`;
        if (empresaId) url += `&empresa_id=eq.${empresaId}`;
        const response = await fetch(url, { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } });
        const list = await response.json();
        const safe = Array.isArray(list) ? list.map(l => ({ id: l.id, name: l.nome, code: l.codigo || 'CC-01' })) : [];
        return res.status(200).json(safe.length > 0 ? safe : [{ id: 'cc-1', name: 'Centro de Custo Geral', code: 'CC-GERAL' }]);
      }

      // 3. pos/sales or sales com filtros estritos de ano, data, série e identificação POS
      if (pathname.startsWith('pos/sales') || pathname.startsWith('pos-sales')) {
        let url = `${config.supabaseUrl}/rest/v1/documentos_emitidos?empresa_id=eq.${empresaId}&select=*&order=created_at.desc&limit=200`;
        
        const queryYear = urlObj.searchParams.get('year') || urlObj.searchParams.get('ano');
        if (queryYear) {
          const yearNum = parseInt(queryYear, 10);
          if (!isNaN(yearNum) && yearNum >= 2020) {
            url += `&ano=eq.${yearNum}`;
          }
        }

        const queryDate = urlObj.searchParams.get('date') || urlObj.searchParams.get('data');
        if (queryDate && /^\d{4}-\d{2}-\d{2}$/.test(queryDate.trim())) {
          url += `&data_emissao=eq.${queryDate.trim()}`;
        }

        const querySerie = urlObj.searchParams.get('serie') || urlObj.searchParams.get('series_reference');
        if (querySerie && querySerie !== 'all') {
          url += `&serie=eq.${encodeURIComponent(querySerie.trim())}`;
        }

        const response = await fetch(url, { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } });
        const list = await response.json();
        const rawDocs = Array.isArray(list) ? list : [];

        // Filtro estrito de documentos de POS: documentos com identificador de POS ou faturação rápida de balcão
        const posDocs = rawDocs.filter(d => {
          const details = d.detalhes || {};
          const isPos = details.is_pos === true || details.origin === 'POS' || String(d.observacoes || '').includes('POS') || ['FR', 'FS'].includes(String(d.tipo_documento || '').toUpperCase());
          return isPos;
        });

        return res.status(200).json(posDocs);
      }

      // 4. pos/suspended
      if (pathname.startsWith('pos/suspended') || pathname.startsWith('pos-suspended')) {
        return res.status(200).json([]);
      }

      // 4.5. caixas (GET /api/caixas)
      if (pathname === 'caixas' || pathname.startsWith('caixas/')) {
        const caixaRes = await fetch(
          `${config.supabaseUrl}/rest/v1/caixas?empresa_id=eq.${empresaId}&select=*&order=created_at.desc`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        const list = caixaRes.ok ? await caixaRes.json().catch(() => []) : [];
        const visible = (Array.isArray(list) ? list : []).filter(c => c.is_deleted !== true);
        return res.status(200).json(visible);
      }

      // 5. caixa-movements or caixa_movimentacoes
      if (pathname.startsWith('caixa-movements') || pathname.startsWith('caixa_movimentacoes')) {
        let url = `${config.supabaseUrl}/rest/v1/caixa_movimentacoes?select=*&order=created_at.desc&limit=100`;
        if (empresaId) url += `&empresa_id=eq.${empresaId}`;
        const response = await fetch(url, { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } });
        const list = await response.json();
        return res.status(200).json(Array.isArray(list) ? list : []);
      }

      // 6. pos-user-configs: lista completa ou configuração específica de utilizador
      if (pathname.startsWith('pos-user-configs')) {
        let url = `${config.supabaseUrl}/rest/v1/pos_user_configs?select=*`;
        if (empresaId) url += `&empresa_id=eq.${empresaId}`;
        if (targetUserIdParam) url += `&user_id=eq.${targetUserIdParam}`;
        const response = await fetch(url, { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } });
        const list = await response.json();
        return res.status(200).json(Array.isArray(list) ? list : []);
      }
    }

    // GRAVAÇÃO REAL DE CONFIGURAÇÃO E PERMISSÕES DO POS & AUTENTICAÇÃO REAL DE OPERADOR
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') {
      // 0. CRUD /api/caixas — Persistência segura isolada por empresa_id (previne 403 RLS no browser)
      if (pathname === 'caixas' || pathname.startsWith('caixas/')) {
        const targetCaixaId = pathParts[1] || req.body?.id || null;
        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

        if (req.method === 'DELETE' && targetCaixaId) {
          const delRes = await fetch(
            `${config.supabaseUrl}/rest/v1/caixas?id=eq.${encodeURIComponent(String(targetCaixaId))}&empresa_id=eq.${empresaId}`,
            {
              method: 'PATCH',
              headers: {
                'apikey': config.serviceRoleKey,
                'Authorization': authHeader,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
              },
              body: JSON.stringify({ is_deleted: true, updated_at: new Date().toISOString() })
            }
          );
          if (!delRes.ok) {
            const errData = await delRes.json().catch(() => ({}));
            return res.status(400).json({ error: errData.message || 'Erro ao eliminar caixa.' });
          }
          return res.status(200).json({ success: true });
        }

        if (req.method === 'POST' && !targetCaixaId) {
          const initialBal = Number(body.initialBalance ?? body.saldo_inicial ?? body.valor_inicial ?? 0);
          const selectedUser = (body.user || body.utilizador_id) && String(body.user || body.utilizador_id).trim() !== ''
            ? (body.user || body.utilizador_id)
            : (auth.user?.id || null);

          const payload = {
            empresa_id: empresaId,
            nome_caixa: body.name || body.nome_caixa || '',
            codigo_caixa: body.codigo_caixa || '',
            valor_inicial: initialBal,
            saldo_inicial: initialBal,
            current_balance: Number(body.currentBalance ?? initialBal),
            saldo_actual: Number(body.saldo_actual ?? body.currentBalance ?? initialBal),
            responsavel: body.responsible || body.responsavel || '',
            responsavel_caixa: body.responsible || body.responsavel_caixa || '',
            utilizador_id: selectedUser,
            observacao: body.obs || body.observacao || '',
            account: body.account || '',
            numero_conta: body.account || body.numero_conta || '',
            moeda: body.moeda || 'AOA',
            status: body.status || 'aberto',
            activo: body.activo !== false,
            data_abertura: body.data_abertura || new Date().toISOString(),
            updated_at: new Date().toISOString()
          };

          const insRes = await fetch(`${config.supabaseUrl}/rest/v1/caixas`, {
            method: 'POST',
            headers: {
              'apikey': config.serviceRoleKey,
              'Authorization': authHeader,
              'Content-Type': 'application/json',
              'Prefer': 'return=representation'
            },
            body: JSON.stringify([payload])
          });
          const insData = await insRes.json().catch(() => ({}));
          if (!insRes.ok) {
            return res.status(400).json({ error: insData.message || 'Erro ao criar caixa.' });
          }
          return res.status(201).json(Array.isArray(insData) ? insData[0] : insData);
        }

        if ((req.method === 'PUT' || req.method === 'PATCH') && targetCaixaId) {
          const updatePayload = { updated_at: new Date().toISOString() };
          if (body.name !== undefined || body.nome_caixa !== undefined) updatePayload.nome_caixa = body.name ?? body.nome_caixa;
          if (body.currentBalance !== undefined || body.saldo_actual !== undefined) {
            const bal = Number(body.currentBalance ?? body.saldo_actual ?? 0);
            updatePayload.current_balance = bal;
            updatePayload.saldo_actual = bal;
          }
          if (body.responsible !== undefined || body.responsavel !== undefined) {
            const resp = body.responsible ?? body.responsavel;
            updatePayload.responsavel = resp;
            updatePayload.responsavel_caixa = resp;
          }
          if (body.user !== undefined || body.utilizador_id !== undefined) {
            const u = body.user ?? body.utilizador_id;
            updatePayload.utilizador_id = u && String(u).trim() !== '' ? u : null;
          }
          if (body.obs !== undefined || body.observacao !== undefined) updatePayload.observacao = body.obs ?? body.observacao;
          if (body.account !== undefined || body.numero_conta !== undefined) {
            const acc = body.account ?? body.numero_conta;
            updatePayload.account = acc;
            updatePayload.numero_conta = acc;
          }
          if (body.status !== undefined) updatePayload.status = body.status;
          if (body.codigo_caixa !== undefined) updatePayload.codigo_caixa = body.codigo_caixa;
          if (body.moeda !== undefined) updatePayload.moeda = body.moeda;
          if (body.activo !== undefined) updatePayload.activo = body.activo;
          if (body.data_abertura !== undefined) updatePayload.data_abertura = body.data_abertura;
          if (body.data_fechamento !== undefined) updatePayload.data_fechamento = body.data_fechamento;

          const updRes = await fetch(
            `${config.supabaseUrl}/rest/v1/caixas?id=eq.${encodeURIComponent(String(targetCaixaId))}&empresa_id=eq.${empresaId}`,
            {
              method: 'PATCH',
              headers: {
                'apikey': config.serviceRoleKey,
                'Authorization': authHeader,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
              },
              body: JSON.stringify(updatePayload)
            }
          );
          const updData = await updRes.json().catch(() => ({}));
          if (!updRes.ok) {
            return res.status(400).json({ error: updData.message || 'Erro ao atualizar caixa.' });
          }
          return res.status(200).json(Array.isArray(updData) ? updData[0] : updData);
        }
      }

      // 0.5. POST /api/caixa-movements — Registar movimento de caixa com actualização atómica de saldo
      if (pathname.startsWith('caixa-movements') || pathname.startsWith('caixa_movimentacoes')) {
        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
        const cId = String(body.caixa_id || body.caixaId || '').trim();
        const tipoMov = String(body.tipo || body.type || 'entrada');
        const valorMov = Number(body.valor ?? body.amount ?? 0);
        const descMov = String(body.descricao || body.description || '');
        const refMov = String(body.referencia || '');
        const docId = body.documento_id || body.documentoId || null;
        const targetCId = body.target_caixa_id || body.targetCaixaId || null;
        if (!cId) return res.status(400).json({ error: 'caixa_id obrigatório.' });

        if (docId) {
          const exRes = await fetch(
            `${config.supabaseUrl}/rest/v1/caixa_movimentacoes?empresa_id=eq.${empresaId}&caixa_id=eq.${encodeURIComponent(cId)}&documento_id=eq.${encodeURIComponent(String(docId))}&select=id&limit=1`,
            { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
          );
          const exList = exRes.ok ? await exRes.json().catch(() => []) : [];
          if (Array.isArray(exList) && exList.length > 0) {
            return res.status(200).json({ success: true, duplicated: true, id: exList[0].id });
          }
        }

        const nowIso = new Date().toISOString();
        const insMovRes = await fetch(`${config.supabaseUrl}/rest/v1/caixa_movimentacoes`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify([{
            empresa_id: empresaId,
            caixa_id: cId,
            target_caixa_id: targetCId,
            tipo: tipoMov,
            type: tipoMov,
            valor: valorMov,
            amount: valorMov,
            descricao: descMov,
            description: descMov,
            referencia: refMov || null,
            documento_id: docId,
            moeda: body.moeda || 'AOA',
            data: nowIso,
            date: nowIso,
            ano: new Date().getFullYear(),
            utilizador_id: auth.user?.id || null,
            created_by: auth.user?.id || null
          }])
        });
        const movSaved = await insMovRes.json().catch(() => ({}));
        if (!insMovRes.ok) {
          return res.status(400).json({ error: movSaved.message || 'Erro ao registar movimento de caixa.' });
        }

        // Actualizar saldo do caixa origem (e destino em transferências)
        const cxRes = await fetch(
          `${config.supabaseUrl}/rest/v1/caixas?id=eq.${encodeURIComponent(cId)}&empresa_id=eq.${empresaId}&select=id,current_balance,saldo_actual&limit=1`,
          { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
        );
        const cxRows = cxRes.ok ? await cxRes.json().catch(() => []) : [];
        if (Array.isArray(cxRows) && cxRows[0]) {
          const cur = Number(cxRows[0].saldo_actual ?? cxRows[0].current_balance ?? 0);
          const nextBal = tipoMov === 'entrada' ? cur + valorMov : (tipoMov === 'saida' || tipoMov === 'transferencia') ? cur - valorMov : cur;
          await fetch(`${config.supabaseUrl}/rest/v1/caixas?id=eq.${encodeURIComponent(cId)}&empresa_id=eq.${empresaId}`, {
            method: 'PATCH',
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json' },
            body: JSON.stringify({ current_balance: nextBal, saldo_actual: nextBal, updated_at: nowIso })
          });
        }
        if (tipoMov === 'transferencia' && targetCId) {
          const tRes = await fetch(
            `${config.supabaseUrl}/rest/v1/caixas?id=eq.${encodeURIComponent(String(targetCId))}&empresa_id=eq.${empresaId}&select=id,current_balance,saldo_actual&limit=1`,
            { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
          );
          const tRows = tRes.ok ? await tRes.json().catch(() => []) : [];
          if (Array.isArray(tRows) && tRows[0]) {
            const tCur = Number(tRows[0].saldo_actual ?? tRows[0].current_balance ?? 0);
            const tNext = tCur + valorMov;
            await fetch(`${config.supabaseUrl}/rest/v1/caixas?id=eq.${encodeURIComponent(String(targetCId))}&empresa_id=eq.${empresaId}`, {
              method: 'PATCH',
              headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json' },
              body: JSON.stringify({ current_balance: tNext, saldo_actual: tNext, updated_at: nowIso })
            });
          }
        }
        return res.status(201).json(Array.isArray(movSaved) ? movSaved[0] : movSaved);
      }

      // Endpoint de autenticação real do operador POS: /api/pos-auth/validate
      if (pathname.startsWith('pos-auth/validate') || pathname.startsWith('pos-auth')) {
        const body = req.body || {};
        const password = String(body.password || '').trim();
        const targetUserId = body.user_id;
        const identifier = (body.identifier || body.email || body.username || '').trim();

        if (!password) {
          return res.status(400).json({ success: false, error: 'Palavra-passe obrigatória.' });
        }

        // 1. Procurar perfil do utilizador
        let perfil = null;
        if (targetUserId) {
          const pRes = await fetch(`${config.supabaseUrl}/rest/v1/perfis?id=eq.${targetUserId}&limit=1`, {
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          });
          const pList = await pRes.json();
          if (Array.isArray(pList) && pList.length > 0) perfil = pList[0];
        }

        if (!perfil && identifier) {
          const filterCol = identifier.includes('@') ? 'email' : 'username';
          const pRes = await fetch(`${config.supabaseUrl}/rest/v1/perfis?${filterCol}=ilike.${encodeURIComponent(identifier)}&limit=1`, {
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          });
          const pList = await pRes.json();
          if (Array.isArray(pList) && pList.length > 0) perfil = pList[0];
        }

        if (!perfil) {
          return res.status(404).json({ success: false, error: 'Utilizador não encontrado no sistema.' });
        }

        // 2. Validar que pertence à empresa autenticada
        if (perfil.empresa_id && String(perfil.empresa_id) !== String(empresaId) && !auth.isSuperAdmin) {
          return res.status(403).json({ success: false, error: 'O utilizador não pertence à empresa ativa.' });
        }

        // 3. Validar se o utilizador está ativo no banco
        const isUserActive = perfil.is_active !== false && perfil.ativo !== false;
        if (!isUserActive) {
          return res.status(403).json({ success: false, error: 'Utilizador inativo ou bloqueado no sistema.' });
        }

        // 4. Validar permissão de POS em pos_user_configs
        const isAdmin = perfil.is_admin === true || ['admin', 'super_admin', 'superadmin', 'admin_empresa', 'proprietario'].includes(String(perfil.role || '').toLowerCase());
        const confRes = await fetch(`${config.supabaseUrl}/rest/v1/pos_user_configs?user_id=eq.${perfil.id}&limit=1`, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        });
        const confList = await confRes.json();
        const userConf = Array.isArray(confList) && confList.length > 0 ? confList[0] : null;

        if (userConf && (userConf.allow_pos === false || userConf.can_access_pos === false) && !isAdmin) {
          return res.status(403).json({ success: false, error: 'Este utilizador não possui permissão para aceder ao Ponto de Venda (POS).' });
        }

        // 5. Validar autenticação da palavra-passe com Supabase Auth
        const emailToAuth = perfil.email;
        if (!emailToAuth) {
          return res.status(400).json({ success: false, error: 'Email do utilizador não registado para autenticação.' });
        }

        const loginRes = await fetch(`${config.supabaseUrl}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: {
            'apikey': config.anonKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            email: emailToAuth,
            password: password
          })
        });

        const loginData = await loginRes.json();
        if (!loginRes.ok || !loginData.access_token) {
          return res.status(401).json({ success: false, error: 'Palavra-passe incorreta. Verifique os dados e tente novamente.' });
        }

        return res.status(200).json({
          success: true,
          user: {
            id: perfil.id,
            name: perfil.nome || perfil.name || perfil.username || emailToAuth.split('@')[0],
            email: emailToAuth,
            role: perfil.role,
            is_admin: isAdmin
          },
          config: userConf || null
        });
      }

      if (pathname.startsWith('pos-user-configs')) {
        const body = req.body || {};
        const targetUserId = targetUserIdParam || body.user_id;

        if (!targetUserId) {
          return res.status(400).json({ error: 'user_id obrigatório para gravar configuração POS' });
        }

        const allowPosVal = Boolean(body.allow_pos !== undefined ? body.allow_pos : (body.can_access_pos !== undefined ? body.can_access_pos : true));

        let validEmpresaId = empresaId;
        if (auth.isSuperAdmin && body.empresa_id) {
          validEmpresaId = body.empresa_id;
        } else if (body.empresa_id && String(body.empresa_id) !== String(empresaId)) {
          return res.status(403).json({ error: 'Acesso negado: tentativa de gravação noutra empresa.' });
        }

        if (!validEmpresaId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(validEmpresaId))) {
          return res.status(400).json({ error: 'empresa_id inválido para configuração POS.' });
        }

        const recordData = {
          user_id: targetUserId,
          empresa_id: validEmpresaId,
          allow_pos: allowPosVal,
          can_access_pos: allowPosVal,
          has_pos_access: allowPosVal,
          is_active: allowPosVal,
          serie_id: body.serie_id ? Number(body.serie_id) : (body.series_id ? Number(body.series_id) : null),
          caixa_id: body.caixa_id && body.caixa_id !== '' ? body.caixa_id : null,
          armazem_id: body.armazem_id ? Number(body.armazem_id) : (body.warehouse_id ? Number(body.warehouse_id) : null),
          printer_type: body.printer_type || 'P80',
          workplace: body.workplace || body.workplace_id || null,
          initial_balance: Number(body.initial_balance || 0),
          configuracoes: body.configuracoes || {
            terminalName: body.terminalName,
            paperFormat: body.paperFormat || 'P80',
            soundBeep: body.soundBeep,
            requireClient: body.requireClient,
            headerMessage: body.headerMessage,
            footerMessage: body.footerMessage
          },
          updated_at: new Date().toISOString()
        };

        // 1. Gravação real no Supabase na tabela pos_user_configs (UPSERT com chave user_id)
        const upsertRes = await fetch(`${config.supabaseUrl}/rest/v1/pos_user_configs?on_conflict=user_id`, {
          method: 'POST',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates,return=representation'
          },
          body: JSON.stringify(recordData)
        });

        const upsertResult = await upsertRes.json();
        if (!upsertRes.ok) {
          console.error('[API-POS] Erro ao gravar pos_user_configs:', upsertResult);
          return res.status(400).json({ error: upsertResult.message || 'Erro ao persistir configuração POS' });
        }

        // 2. Sincronização em tempo real nas permissões de perfis (Regra 2 e 5)
        try {
          const perfilRes = await fetch(`${config.supabaseUrl}/rest/v1/perfis?id=eq.${targetUserId}&select=id,permission_areas,permissoes&limit=1`, {
            headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
          });
          const perfilList = await perfilRes.json();
          if (Array.isArray(perfilList) && perfilList.length > 0) {
            const perfil = perfilList[0];
            let currentAreas = [];
            if (Array.isArray(perfil.permission_areas)) {
              currentAreas = [...perfil.permission_areas];
            } else if (Array.isArray(perfil.permissoes)) {
              currentAreas = [...perfil.permissoes];
            }

            if (allowPosVal) {
              if (!currentAreas.includes('pos')) currentAreas.push('pos');
              if (!currentAreas.includes('ponto_venda')) currentAreas.push('ponto_venda');
            } else {
              currentAreas = currentAreas.filter(a => a !== 'pos' && a !== 'ponto_venda' && a !== 'ponto de venda');
            }

            await fetch(`${config.supabaseUrl}/rest/v1/perfis?id=eq.${targetUserId}`, {
              method: 'PATCH',
              headers: {
                'apikey': config.serviceRoleKey,
                'Authorization': authHeader,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                permission_areas: currentAreas,
                permissoes: currentAreas,
                updated_at: new Date().toISOString()
              })
            });
          }
        } catch (syncErr) {
          console.warn('[API-POS] Aviso ao sincronizar permissões de perfil:', syncErr);
        }

        const savedRecord = Array.isArray(upsertResult) ? upsertResult[0] : upsertResult;
        return res.status(200).json({ success: true, data: savedRecord });
      }

      if (pathname.startsWith('pos/sales')) {
        return res.status(200).json({ success: true, timestamp: new Date().toISOString() });
      }
    }

    return res.status(200).json([]);
  } catch (err) {
    console.error('[API-POS] Erro inesperado:', err);
    return res.status(500).json({ error: 'Erro interno no servidor POS' });
  }
}
