import { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DB_FILE_NAME } from '../drive/config';
import { findDatabaseFile } from '../drive/client';
import { describeDriveError } from '../drive/errors';
import { downloadCatalog, saveCatalogDownload, type CatalogDownload } from '../export/downloadCatalog';
import { pickCatalogArchive, readCatalogArchive, type ImportedCatalog } from '../export/importCatalog';
import { useAuth } from '../state/AuthContext';
import { useCatalog } from '../state/CatalogContext';
import { useRole, type UserRole } from '../state/RoleContext';
import { useTheme } from '../theme/ThemeContext';
import type { ThemeColors, ThemeMode } from '../theme/tokens';

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];

const ROLE_OPTIONS: { value: UserRole; label: string; description: string }[] = [
  {
    value: 'viewer',
    label: 'Visualizador padrão',
    description: 'Acesso somente leitura. Navegue e busque produtos no catálogo sem permissões de edição.',
  },
  {
    value: 'admin',
    label: 'Painel do administrador',
    description: 'Acesso completo. Adicionar, editar, gerenciar fotos, alterar preços e excluir produtos.',
  },
];

export default function SettingsScreen() {
  const { configured, accessToken, email, error, ready, redirectUri, signIn, signOut } = useAuth();
  const { products, loading, message, syncing, sync, importCatalog } = useCatalog();
  const { role, isAdmin, setRole } = useRole();
  const { colors, mode, setMode } = useTheme();
  const styles = useStyles(colors);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [exportState, setExportState] = useState<{ status: 'working' | 'done' | 'error'; text: string } | null>(null);
  const [preparedDownload, setPreparedDownload] = useState<CatalogDownload | null>(null);
  const exporting = exportState?.status === 'working';
  const [importState, setImportState] = useState<{ status: 'working' | 'done' | 'error'; text: string } | null>(null);
  const [pendingImport, setPendingImport] = useState<ImportedCatalog | null>(null);
  const importing = importState?.status === 'working';

  async function chooseImport() {
    setPendingImport(null);
    setImportState({ status: 'working', text: 'Abrindo arquivo ZIP…' });
    try {
      const file = await pickCatalogArchive();
      if (file) setPendingImport(readCatalogArchive(new Uint8Array(await file.arrayBuffer())));
      setImportState(null);
    } catch (cause) {
      setImportState({ status: 'error', text: cause instanceof Error ? cause.message : 'Não foi possível abrir o ZIP.' });
    }
  }

  async function applyImport() {
    if (!pendingImport) return;
    setImportState({ status: 'working', text: 'Importando catálogo…' });
    try {
      await importCatalog(pendingImport, (done, total) => {
        if (total) setImportState({ status: 'working', text: `Importando fotos (${done}/${total})…` });
      });
      setImportState({ status: 'done', text: 'Catálogo importado com sucesso.' });
      setPendingImport(null);
    } catch (cause) {
      setImportState({ status: 'error', text: cause instanceof Error ? cause.message : 'Não foi possível importar o catálogo.' });
    }
  }

  useEffect(() => {
    if (preparedDownload) return () => URL.revokeObjectURL(preparedDownload.url);
  }, [preparedDownload]);

  async function exportCatalog() {
    setPreparedDownload(null);
    setExportState({ status: 'working', text: 'Preparando exportação…' });
    try {
      const saved = await downloadCatalog(products, accessToken, (completed, total) => {
        if (total > 0) {
          setExportState({ status: 'working', text: `Preparando fotos (${completed}/${total})…` });
        }
      });
      if (saved && saved !== 'saved') setPreparedDownload(saved);
      setExportState(saved ? { status: 'done', text: 'Exportação ZIP pronta.' } : null);
    } catch (cause) {
      setExportState({
        status: 'error',
        text: cause instanceof Error ? cause.message : 'Não foi possível exportar o catálogo.',
      });
    }
  }

  async function testConnection() {
    if (!accessToken) return;

    setTesting(true);
    setTestResult(null);
    try {
      const file = await findDatabaseFile(accessToken);
      setTestResult({
        ok: true,
        text: file
          ? `Conectado ao Drive com sucesso. O arquivo ${DB_FILE_NAME} existe na pasta do aplicativo.`
          : `Conectado ao Drive com sucesso. O arquivo ${DB_FILE_NAME} será criado na primeira sincronização.`,
      });
    } catch (cause) {
      setTestResult({ ok: false, text: describeDriveError(cause) });
    } finally {
      setTesting(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Google Drive</Text>

        {!configured ? (
          <>
            <Text style={styles.body}>
              ID de cliente OAuth não configurado. Para habilitar a conexão:
            </Text>
            <Text style={styles.step}>1. No Google Cloud Console, ative a Google Drive API.</Text>
            <Text style={styles.step}>2. Crie um cliente OAuth do tipo “Aplicativo da Web”.</Text>
            <Text style={styles.step}>3. Adicione este URI de redirecionamento autorizado:</Text>
            <Text selectable style={[styles.code, styles.redirectUri]}>
              {redirectUri}
            </Text>
            <Text style={styles.step}>
              4. Insira o client ID no arquivo .env como EXPO_PUBLIC_GOOGLE_CLIENT_ID e reinicie com
              `npx expo start --clear`.
            </Text>
            <Text style={styles.hint}>
              O client secret nunca é necessário. Instruções completas em README.md.
            </Text>
          </>
        ) : accessToken ? (
          <>
            <Text style={styles.body}>
              Conectado{email ? ` como ${email}` : ''}. O catálogo e as fotos são sincronizados na pasta oculta do aplicativo no Google Drive.
            </Text>

            <View style={styles.buttonRow}>
              <Pressable
                onPress={testConnection}
                disabled={testing}
                style={[styles.button, styles.secondary, testing && styles.disabled]}
              >
                {testing ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Text style={styles.secondaryLabel}>Testar conexão</Text>
                )}
              </Pressable>
              <Pressable onPress={signOut} style={[styles.button, styles.danger]}>
                <Text style={styles.dangerLabel}>Desconectar</Text>
              </Pressable>
            </View>

            {testResult ? (
              <Text style={[styles.result, { color: testResult.ok ? colors.primaryText : colors.dangerText }]}>
                {testResult.text}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <Text style={styles.body}>
              Não conectado. Apenas os arquivos criados por este aplicativo ficam acessíveis.
              Fotos exigem conexão para sincronização com o Google Drive.
            </Text>
            <Pressable
              onPress={signIn}
              disabled={!ready}
              style={[styles.button, styles.primary, !ready && styles.disabled]}
            >
              <Text style={styles.primaryLabel}>Conectar Google Drive</Text>
            </Pressable>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Text style={[styles.hint, styles.redirectUri]}>URI de redirecionamento: {redirectUri}</Text>
          </>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Catálogo</Text>
        <Text style={styles.body}>
          {products.length} {products.length === 1 ? 'produto salvo' : 'produtos salvos'} neste dispositivo.
        </Text>
        <Text style={styles.hint}>{message}</Text>
        <Pressable
          onPress={sync}
          disabled={syncing || importing}
          style={[styles.button, styles.primary, (syncing || importing) && styles.disabled]}
        >
          <Text style={styles.primaryLabel}>{syncing ? 'Sincronizando...' : 'Sincronizar agora'}</Text>
        </Pressable>
        {isAdmin && Platform.OS === 'web' && (
          <>
            <Pressable accessibilityRole="button" onPress={() => router.push('/catalog')}
              style={[styles.button, styles.secondary]}>
              <Text style={styles.secondaryLabel}>Abrir catálogo público</Text>
            </Pressable>
            <Text style={styles.hint}>Compartilhe o endereço /catalog depois de publicar uma versão do catálogo.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void exportCatalog()}
              disabled={loading || syncing || exporting || importing}
              style={[styles.button, styles.secondary, (loading || syncing || exporting || importing) && styles.disabled]}
            >
              <Text style={styles.secondaryLabel}>Exportar catálogo (.zip)</Text>
            </Pressable>
            {exportState && (
              <Text accessibilityLiveRegion="polite" style={exportState.status === 'error' ? styles.error : styles.hint}>
                {exportState.text}
              </Text>
            )}
            {preparedDownload && (
              <Pressable
                accessibilityRole="button"
                onPress={() => saveCatalogDownload(preparedDownload)}
                style={[styles.button, styles.primary]}
              >
                <Text style={styles.primaryLabel}>Baixar ZIP</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => void chooseImport()}
              disabled={loading || syncing || exporting || importing}
              style={[styles.button, styles.secondary, (loading || syncing || exporting || importing) && styles.disabled]}
            >
              <Text style={styles.secondaryLabel}>Importar catálogo (.zip)</Text>
            </Pressable>
            {pendingImport && (
              <View style={styles.importPreview}>
                <Text style={styles.body}>
                  {pendingImport.catalog.products.length} produtos e {pendingImport.photos.size} arquivos de foto no ZIP.
                </Text>
                <Text style={styles.hint}>
                  Produtos com o mesmo ID serão atualizados. Os demais produtos serão mantidos.
                </Text>
                {pendingImport.photos.size > 0 && !accessToken && (
                  <Text style={styles.error}>Conecte o Google Drive para importar as fotos.</Text>
                )}
                <Pressable accessibilityRole="button" onPress={() => void applyImport()}
                  disabled={importing || syncing || (pendingImport.photos.size > 0 && !accessToken)}
                  style={[styles.button, styles.primary, (importing || syncing || (pendingImport.photos.size > 0 && !accessToken)) && styles.disabled]}>
                  <Text style={styles.primaryLabel}>Confirmar importação</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={importing} onPress={() => { setPendingImport(null); setImportState(null); }}
                  style={[styles.button, styles.secondary, importing && styles.disabled]}>
                  <Text style={styles.secondaryLabel}>Cancelar</Text>
                </Pressable>
              </View>
            )}
            {importState && (
              <Text accessibilityLiveRegion="polite" style={importState.status === 'error' ? styles.error : styles.hint}>
                {importState.text}
              </Text>
            )}
          </>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Modo de acesso</Text>
        <Text style={styles.body}>
          Alterne entre visualização padrão e o painel de administração com recursos de edição.
        </Text>
        <View style={styles.roleOptions}>
          {ROLE_OPTIONS.map((option) => {
            const selected = role === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setRole(option.value)}
                style={[styles.roleCard, selected && styles.roleCardActive]}
              >
                <View style={[styles.radioOuter, selected && styles.radioOuterActive]}>
                  {selected ? <View style={styles.radioInner} /> : null}
                </View>
                <View style={styles.roleCopy}>
                  <Text style={[styles.roleTitle, selected && styles.roleTitleActive]}>
                    {option.label}
                  </Text>
                  <Text style={styles.roleDescription}>{option.description}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Aparência</Text>
        <View style={styles.segment}>
          {THEME_OPTIONS.map((option) => {
            const selected = mode === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => setMode(option.value)}
                style={[styles.segmentItem, selected && styles.segmentItemActive]}
              >
                <Text style={[styles.segmentLabel, selected && styles.segmentLabelActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

const useStyles = (colors: ThemeColors) =>
  useMemo(
    () =>
      StyleSheet.create({
        screen: { flex: 1, backgroundColor: colors.background },
        content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 16, gap: 12 },
        card: {
          backgroundColor: colors.surface,
          borderRadius: 12,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          padding: 16,
          gap: 12,
        },
        cardTitle: { fontSize: 17, fontWeight: '600', color: colors.text },
        importPreview: { gap: 8, padding: 12, borderRadius: 8, backgroundColor: colors.surfaceAlt },
        body: { color: colors.text, lineHeight: 20 },
        hint: { color: colors.textMuted, fontSize: 12, lineHeight: 16 },
        redirectUri: {
          minWidth: 0,
          ...(Platform.OS === 'web' ? { wordBreak: 'break-all' } : {}),
        },
        step: { color: colors.text, lineHeight: 20, fontSize: 13 },
        code: {
          color: colors.chipText,
          backgroundColor: colors.chipBackground,
          borderRadius: 8,
          paddingHorizontal: 8,
          paddingVertical: 8,
          fontSize: 12,
        },
        error: { color: colors.dangerText, lineHeight: 18 },
        result: { lineHeight: 18, fontSize: 13 },
        buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
        button: { borderRadius: 8, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' },
        primary: { backgroundColor: colors.primaryFill },
        primaryLabel: { color: colors.onPrimary, fontWeight: '600' },
        secondary: { backgroundColor: colors.surfaceAlt, flex: 1 },
        secondaryLabel: { color: colors.primaryText, fontWeight: '600' },
        danger: { backgroundColor: colors.surfaceAlt },
        dangerLabel: { color: colors.dangerText, fontWeight: '600' },
        disabled: { opacity: 0.5 },
        segment: {
          flexDirection: 'row',
          backgroundColor: colors.surfaceAlt,
          borderRadius: 8,
          padding: 4,
          gap: 4,
        },
        segmentItem: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
        segmentItemActive: { backgroundColor: colors.surface },
        segmentLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '500' },
        segmentLabelActive: { color: colors.text, fontWeight: '600' },
        roleOptions: { gap: 8 },
        roleCard: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 12,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceAlt,
        },
        roleCardActive: {
          borderColor: colors.primary,
          backgroundColor: colors.surface,
        },
        roleCopy: { flex: 1, gap: 4 },
        roleTitle: {
          fontSize: 14,
          fontWeight: '600',
          color: colors.text,
        },
        roleTitleActive: {
          color: colors.primaryText,
        },
        roleDescription: {
          fontSize: 12,
          color: colors.textMuted,
          lineHeight: 16,
        },
        radioOuter: {
          width: 20,
          height: 20,
          flexShrink: 0,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
        },
        radioOuterActive: {
          borderColor: colors.primary,
        },
        radioInner: {
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: colors.primary,
        },
      }),
    [colors],
  );
