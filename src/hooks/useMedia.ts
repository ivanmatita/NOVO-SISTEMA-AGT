import { useState, useCallback, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services/authService';
import { realtimeManager } from '../lib/realtimeManager';

export interface MediaArquivo {
  id: string;
  empresa_id: string;
  utilizador_id?: string;
  tipo: 'imagem' | 'documento' | 'menu_logo' | 'sidebar_image' | 'avatar' | 'comprovativo' | 'anexo' | 'fatura' | 'contrato' | 'outros';
  nome_arquivo: string;
  nome_original: string;
  bucket: string;
  caminho_arquivo: string;
  url_publica: string;
  mime_type: string;
  tamanho_bytes: number;
  extensao: string;
  entidade?: string;
  entidade_id?: string;
  observacao?: string;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export const useMedia = () => {
  const { user: authUser } = useAuth();
  const activeEmpresaId = authUser?.empresa_id ? String(authUser.empresa_id) : null;
  const [media, setMedia] = useState<MediaArquivo[]>([]);
  const [loading, setLoading] = useState(true);
  const [empresaId, setEmpresaId] = useState<string | null>(activeEmpresaId);
  const reqIdRef = useRef(0);

  const resolveMediaUrl = useCallback(async (item: MediaArquivo): Promise<MediaArquivo> => {
    const rawUrl = item.url_publica || (item as any).url_arquivo || (item as any).url || '';
    if (rawUrl && /^https?:\/\//i.test(rawUrl)) return item;
    if (item.caminho_arquivo && (item.bucket || 'media')) {
      try {
        const { data: signed } = await supabase.storage
          .from(item.bucket || 'media')
          .createSignedUrl(item.caminho_arquivo, 3600);
        if (signed?.signedUrl) {
          return { ...item, url_publica: signed.signedUrl };
        }
        const { data: pub } = supabase.storage.from(item.bucket || 'media').getPublicUrl(item.caminho_arquivo);
        if (pub?.publicUrl) {
          return { ...item, url_publica: pub.publicUrl };
        }
      } catch {}
    }
    return item;
  }, []);

  const fetchMedia = useCallback(async () => {
    const myReqId = ++reqIdRef.current;
    try {
      setLoading(true);
      let currentEmpresaId = activeEmpresaId;
      if (!currentEmpresaId) {
        const session = await authService.getSessionSafe();
        const sessionUser = session?.user;
        if (!sessionUser) {
          if (reqIdRef.current === myReqId) setMedia([]);
          return;
        }
        const { data: profile } = await supabase
          .from('perfis')
          .select('empresa_id')
          .or(`id.eq.${sessionUser.id},user_id.eq.${sessionUser.id}`)
          .maybeSingle();
        currentEmpresaId = profile?.empresa_id || sessionUser.user_metadata?.empresa_id || null;
      }

      if (reqIdRef.current !== myReqId) return;
      setEmpresaId(currentEmpresaId || null);

      if (!currentEmpresaId) {
        setMedia([]);
        return;
      }

      const { data, error } = await supabase
        .from('media_arquivos')
        .select('*')
        .eq('empresa_id', currentEmpresaId)
        .order('created_at', { ascending: false });

      if (reqIdRef.current !== myReqId) return;

      if (error) {
        console.error('Error fetching media:', error);
        return;
      }

      const resolved = await Promise.all(((data || []) as MediaArquivo[]).map(resolveMediaUrl));
      if (reqIdRef.current === myReqId) {
        setMedia(resolved);
      }
    } catch (err) {
      console.error('Unexpected error fetching media:', err);
    } finally {
      if (reqIdRef.current === myReqId) setLoading(false);
    }
  }, [activeEmpresaId, resolveMediaUrl]);

  useEffect(() => {
    // Isolamento estrito: limpar media imediatamente ao mudar de empresa antes de carregar a nova
    setMedia([]);
    setEmpresaId(activeEmpresaId);
    fetchMedia();
  }, [activeEmpresaId, fetchMedia]);

  useEffect(() => {
    if (!empresaId) return;

    const onUpdate = () => fetchMedia();
    realtimeManager.subscribe('media_arquivos', empresaId, onUpdate);

    return () => {
      realtimeManager.unsubscribe('media_arquivos', empresaId, onUpdate);
    };
  }, [empresaId, fetchMedia]);

  const uploadFile = async (
    file: File,
    tipo: MediaArquivo['tipo'],
    entidade?: string,
    entidade_id?: string,
    observacao?: string
  ): Promise<MediaArquivo | null> => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Utilizador não autenticado');

      const currentEmpresaId = activeEmpresaId || empresaId || (await (async () => {
        const { data: profile } = await supabase
          .from('perfis')
          .select('empresa_id')
          .or(`id.eq.${user.id},user_id.eq.${user.id}`)
          .maybeSingle();
        return profile?.empresa_id || user.user_metadata?.empresa_id || null;
      })());
      if (!currentEmpresaId) throw new Error('Empresa não identificada');

      const extensao = file.name.split('.').pop() || '';
      const nomeArquivo = `${Date.now()}_${Math.random().toString(36).substring(2)}.${extensao}`;
      const caminhoArquivo = `${currentEmpresaId}/${tipo}/${nomeArquivo}`;

      const { error: uploadError } = await supabase.storage
        .from('media')
        .upload(caminhoArquivo, file, { upsert: false });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from('media')
        .getPublicUrl(caminhoArquivo);

      const urlPublica = publicUrlData.publicUrl;

      const { data: arquivoSalvo, error: dbError } = await supabase
        .from('media_arquivos')
        .insert({
          empresa_id: currentEmpresaId,
          utilizador_id: user.id,
          tipo,
          nome: file.name,
          nome_arquivo: nomeArquivo,
          nome_original: file.name,
          bucket: 'media',
          caminho_arquivo: caminhoArquivo,
          url_publica: urlPublica,
          url: urlPublica,
          url_arquivo: urlPublica,
          mime_type: file.type,
          tamanho_bytes: file.size,
          tamanho: file.size,
          extensao,
          entidade,
          entidade_id,
          observacao,
          ativo: true
        })
        .select()
        .single();

      if (dbError) throw dbError;

      await fetchMedia();
      return arquivoSalvo as MediaArquivo;
    } catch (e) {
      console.error('Erro no upload de arquivo:', e);
      throw e;
    }
  };

  const deleteFile = async (id: string, caminho_arquivo: string) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Não autenticado');

      const currentEmpresaId = activeEmpresaId || empresaId || (await (async () => {
        const { data: profile } = await supabase
          .from('perfis')
          .select('empresa_id')
          .or(`id.eq.${user.id},user_id.eq.${user.id}`)
          .maybeSingle();
        return profile?.empresa_id || user.user_metadata?.empresa_id || null;
      })());
      if (!currentEmpresaId) throw new Error('Empresa não identificada');

      // 1. Apagar do Banco
      const { error: dbError } = await supabase
        .from('media_arquivos')
        .delete()
        .eq('id', id)
        .eq('empresa_id', currentEmpresaId);

      if (dbError) throw dbError;

      // 2. Apagar do Storage apenas se o caminho pertencer estritamente à empresa autenticada
      if (caminho_arquivo && caminho_arquivo.startsWith(`${currentEmpresaId}/`)) {
        const { error: storageError } = await supabase.storage
          .from('media')
          .remove([caminho_arquivo]);
        
        if (storageError) {
          console.warn('Aviso storage remove:', storageError);
        }
      }

      await fetchMedia();
    } catch (e) {
      console.error('Erro a apagar arquivo:', e);
      throw e;
    }
  };

  const replaceFile = async (id: string, oldPath: string, newFile: File) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Não autenticado');

      const currentEmpresaId = activeEmpresaId || empresaId || (await (async () => {
        const { data: profile } = await supabase
          .from('perfis')
          .select('empresa_id')
          .or(`id.eq.${user.id},user_id.eq.${user.id}`)
          .maybeSingle();
        return profile?.empresa_id || user.user_metadata?.empresa_id || null;
      })());
      if (!currentEmpresaId) throw new Error('Empresa não identificada');

      // 1. Upload new file
      const extensao = newFile.name.split('.').pop() || '';
      const nomeArquivo = `${Date.now()}_${Math.random().toString(36).substring(2)}.${extensao}`;
      const newPath = `${currentEmpresaId}/replaced/${nomeArquivo}`;

      const { error: uploadError } = await supabase.storage
        .from('media')
        .upload(newPath, newFile, { upsert: false });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from('media')
        .getPublicUrl(newPath);

      const urlPublica = publicUrlData.publicUrl;

      // 2. Update DB
      const { error: dbError } = await supabase
        .from('media_arquivos')
        .update({
          nome: newFile.name,
          nome_arquivo: nomeArquivo,
          nome_original: newFile.name,
          caminho_arquivo: newPath,
          url_publica: urlPublica,
          url: urlPublica,
          url_arquivo: urlPublica,
          mime_type: newFile.type,
          tamanho_bytes: newFile.size,
          tamanho: newFile.size,
          extensao,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .eq('empresa_id', currentEmpresaId);

      if (dbError) throw dbError;

      // 3. Delete old file from storage apenas se pertencer ao tenant
      if (oldPath && oldPath.startsWith(`${currentEmpresaId}/`)) {
        await supabase.storage.from('media').remove([oldPath]);
      }

      // 4. Update company data if it was a special image (scoped to currentEmpresaId)
      const { data: fileData } = await supabase.from('media_arquivos').select('tipo').eq('id', id).eq('empresa_id', currentEmpresaId).maybeSingle();
      if (fileData?.tipo) {
        if (fileData.tipo === 'menu_logo') {
          await supabase.from('empresas').update({ logo_url: urlPublica }).eq('id', currentEmpresaId);
          window.dispatchEvent(new CustomEvent('companyLogoUpdated', { detail: urlPublica }));
        } else if (fileData.tipo === 'sidebar_image') {
          await supabase.from('empresas').update({ watermark_url: urlPublica }).eq('id', currentEmpresaId);
        } else if (fileData.tipo === 'anexo') {
          await supabase.from('empresas').update({ footer_image_url: urlPublica }).eq('id', currentEmpresaId);
        }
      }

      await fetchMedia();
      return urlPublica;
    } catch (e) {
      console.error('Erro a substituir arquivo:', e);
      throw e;
    }
  };

  const updateFile = async (id: string, updates: Partial<MediaArquivo>) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Não autenticado');

      const currentEmpresaId = activeEmpresaId || empresaId || (await (async () => {
        const { data: profile } = await supabase
          .from('perfis')
          .select('empresa_id')
          .or(`id.eq.${user.id},user_id.eq.${user.id}`)
          .maybeSingle();
        return profile?.empresa_id || user.user_metadata?.empresa_id || null;
      })());
      if (!currentEmpresaId) throw new Error('Empresa não identificada');

      const { error } = await supabase
        .from('media_arquivos')
        .update({
          ...updates,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .eq('empresa_id', currentEmpresaId);

      if (error) throw error;
      
      // Se alterou o tipo para um tipo especial, sincronizar com a tabela empresas
      if (updates.tipo && updates.url_publica) {
        if (updates.tipo === 'menu_logo') {
          await supabase.from('empresas').update({ logo_url: updates.url_publica }).eq('id', currentEmpresaId);
        } else if (updates.tipo === 'sidebar_image') {
          await supabase.from('empresas').update({ watermark_url: updates.url_publica }).eq('id', currentEmpresaId);
        } else if (updates.tipo === 'anexo') {
          await supabase.from('empresas').update({ footer_image_url: updates.url_publica }).eq('id', currentEmpresaId);
        }
      }

      await fetchMedia();
    } catch (e) {
      console.error('Erro a atualizar arquivo:', e);
      throw e;
    }
  };

  const getMediaByType = (tipo: string) => {
    return (media || []).filter(m => m.tipo === tipo && m.ativo !== false);
  };

  const getLatestMediaByType = (tipo: string) => {
    const list = getMediaByType(tipo);
    return list.length > 0 ? list[0] : null;
  };

  return {
    media,
    loading,
    refresh: fetchMedia,
    uploadFile,
    deleteFile,
    replaceFile,
    updateFile,
    getMediaByType,
    getLatestMediaByType
  };
};
