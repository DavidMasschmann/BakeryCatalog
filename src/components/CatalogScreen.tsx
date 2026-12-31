import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { FlashList } from '@shopify/flash-list';
import { useFonts } from 'expo-font';
import { Link, Stack, router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { ProductPhoto } from '../components/ProductPhoto';
import { DragReorderList } from '../components/DragReorderList';
import { SyncStatusButton } from '../components/SyncStatusButton';
import { QuoteBar, QuoteHeaderButton, QUOTE_DESKTOP_WIDTH } from './QuoteBar';
import { CATEGORIES, type Category } from '../data/categories';
import { formatPrice } from '../data/money';
import type { Product } from '../data/types';
import { useAuth } from '../state/AuthContext';
import { useCatalog } from '../state/CatalogContext';
import { useRole } from '../state/RoleContext';
import { usePublicCatalog } from '../state/usePublicCatalog';
import { useViewPreference } from '../state/useViewPreference';
import { useTheme } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/tokens';

const GRID_CELL_PADDING = 8;
const SCREEN_PADDING = 16;

/** 2 columns on phones, 3 on tablets, 4 on desktop; follows window size. */
function columnsForWidth(width: number): number {
  if (width >= 1200) return 4;
  if (width >= 768) return 3;
  return 2;
}

function productPrice(product: Product) {
  const prices = [product.priceCents, ...product.fillings.map((filling) => filling.priceCents)];
  const amount = formatPrice(Math.min(...prices));
  const from = prices.some((price) => price !== product.priceCents);
  const unit = product.category === 'bolos' ? 'kg' :
    product.category === 'doces' || product.category === 'salgados' ? 'cento' : null;
  return { amount, from, unit, label: `${from ? 'a partir de ' : ''}${amount}${unit ? ` / ${unit}` : ''}` };
}

const priceLabel = (product: Product) => productPrice(product).label;

export default function CatalogScreen({ publicMode = false }: { publicMode?: boolean }) {
  const [iconsReady] = useFonts(Ionicons.font);
  const { ready, configured, accessToken } = useAuth();
  const privateCatalog = useCatalog();
  const published = usePublicCatalog(publicMode);
  const { products, loading } = publicMode ? published : privateCatalog;
  const { reorderProduct } = privateCatalog;
  const { isAdmin: adminRole } = useRole();
  const isAdmin = !publicMode && adminRole;
  const { view, setView } = useViewPreference();
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [reordering, setReordering] = useState(false);
  const [reorderError, setReorderError] = useState<string | null>(null);
  const [driveNoticeDismissed, setDriveNoticeDismissed] = useState(false);
  const ordering = isAdmin && reordering && products.length > 1;
  const { width, fontScale } = useWindowDimensions();
  const usePriceColumn = width / fontScale >= 768;

  const visible = useMemo(() => {
    if (ordering) return products;
    const needle = query.trim().toLowerCase();
    return products.filter((product) => {
      if (category && product.category !== category) return false;
      if (!needle) return true;
      const haystack = [
        product.name,
        product.description,
        ...product.fillings.map((filling) => filling.name),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [products, query, category, ordering]);

  const gridColumns = columnsForWidth(width);
  const openProduct = (id: string) => publicMode ? router.push({ pathname: '/catalog/product/[id]', params: { id } }) :
    router.push({ pathname: '/product/[id]', params: { id } });

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerActions}>
              {width >= QUOTE_DESKTOP_WIDTH && <QuoteHeaderButton publicMode={publicMode} />}
              {!publicMode && <SyncStatusButton />}
              {!publicMode && <Link href="/settings" asChild>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Configurações"
                  hitSlop={8}
                  style={({ pressed }) => [styles.settingsButton, pressed && styles.settingsButtonPressed]}
                >
                  <Ionicons name="settings-outline" size={20} color={colors.primary} style={styles.settingsIcon} />
                </Pressable>
              </Link>}
            </View>
          ),
        }}
      />
      <View style={styles.browsing}>

      {!publicMode && ready && !accessToken && !driveNoticeDismissed && (
        <View style={styles.driveNotice}>
          <View style={styles.noticeHeading}>
          <Text accessibilityLiveRegion="polite" style={[styles.driveNoticeTitle, styles.noticeTitle]}>
            Google Drive desconectado
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Dispensar aviso do Google Drive"
            onPress={() => setDriveNoticeDismissed(true)} style={styles.noticeClose}>
            <Ionicons name="close" size={20} color={colors.textMuted} style={styles.settingsIcon} />
          </Pressable>
          </View>
          <Text style={styles.driveNoticeBody}>
            Conecte sua conta para sincronizar o catálogo e as fotos.
          </Text>
          <Link href="/settings" asChild>
            <Pressable
              accessibilityRole="link"
              style={({ pressed }) => [styles.driveNoticeAction, pressed && styles.settingsButtonPressed]}
            >
              <Text style={styles.driveNoticeActionLabel}>
                {configured ? 'Conectar Google Drive' : 'Configurar Google Drive'}
              </Text>
            </Pressable>
          </Link>
        </View>
      )}
      {publicMode && published.error && (
        <View style={styles.driveNotice}>
          <Text style={styles.driveNoticeTitle}>{published.error}</Text>
          <Pressable onPress={() => void published.refresh().catch(() => undefined)} accessibilityRole="button">
            <Text style={styles.driveNoticeActionLabel}>Tentar novamente</Text>
          </Pressable>
        </View>
      )}

      {!ordering && <>
      <View style={styles.toolbar}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar por nome, recheio ou descrição"
          placeholderTextColor={colors.textMuted}
          style={styles.search}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={view === 'grid' ? 'Exibir em lista' : 'Exibir em grade'}
          onPress={() => setView(view === 'grid' ? 'list' : 'grid')}
          style={styles.viewToggle}
        >
          {iconsReady ? (
            <Ionicons
              name={view === 'grid' ? 'list-outline' : 'grid-outline'}
              size={20}
              color={colors.primary}
              style={styles.viewToggleIcon}
            />
          ) : (
            <Text style={styles.viewToggleFallback}>{view === 'grid' ? 'Lista' : 'Grade'}</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.filters}>
        {CATEGORIES.map((option) => {
          const selected = category === option.value;
          const IconComponent =
            option.iconLibrary === 'MaterialCommunityIcons' ? MaterialCommunityIcons : Ionicons;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={`Filtrar por: ${option.label}`}
              accessibilityState={{ selected }}
              onPress={() => setCategory(selected ? null : option.value)}
              style={[styles.filterChip, selected && styles.filterChipActive]}
            >
              <IconComponent
                // @ts-expect-error dynamic icon name across icon sets
                name={option.iconName}
                size={16}
                color={selected ? colors.onPrimary : colors.primary}
                style={styles.filterIcon}
              />
              <Text style={[styles.filterLabel, selected && styles.filterLabelActive]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      </>}

      {isAdmin && products.length > 1 && (
        <View style={[styles.reorderBar, ordering && styles.reorderBarActive]}>
          <View style={styles.reorderControls}>
          <Pressable accessibilityRole="button" onPress={() => { setReordering(!ordering); setReorderError(null); }}
            style={[styles.reorderAction, ordering && styles.filterChipActive]}>
            <Ionicons name={ordering ? 'checkmark' : 'reorder-four-outline'} size={20}
              color={ordering ? colors.onPrimary : colors.primary} style={styles.viewToggleIcon} />
            <Text style={ordering ? styles.reorderActiveLabel : styles.filterLabel}>
              {ordering ? 'Concluir ordenação' : 'Reordenar produtos'}
            </Text>
          </Pressable>
          {ordering && <Text style={styles.reorderHint}>Arraste os produtos para alterar a ordem.</Text>}
          </View>
          {reorderError && <Text style={styles.driveNoticeTitle}>{reorderError}</Text>}
        </View>
      )}

      {loading ? (
        <ActivityIndicator style={styles.loader} color={colors.primary} />
      ) : ordering ? (
        <View style={styles.dragCatalog}>
          <DragReorderList
            items={products}
            keyOf={(product) => product.id}
            labelOf={(product) => product.name}
            size={80}
            renderItem={(product) => (
              <View style={styles.dragProduct}>
                <ProductPhoto photo={product.photos[0] ?? null} style={styles.dragPhoto} />
                <View style={styles.dragProductCopy}>
                  <Text style={styles.name} numberOfLines={1}>{product.name}</Text>
                  <Text style={styles.price} numberOfLines={1}>{priceLabel(product)}</Text>
                </View>
              </View>
            )}
            onMove={(from, to) => void reorderProduct(products[from].id, to)
              .catch(() => setReorderError('Não foi possível salvar a ordem.'))}
          />
        </View>
      ) : view === 'grid' && !ordering ? (
        <FlashList
          // numColumns cannot change in place: remount when the layout changes.
          key={`grid-${gridColumns}`}
          data={visible}
          masonry
          optimizeItemArrangement={false}
          numColumns={gridColumns}
          keyExtractor={(product) => product.id}
          style={styles.listFill}
          contentContainerStyle={[styles.gridList, visible.length === 0 && styles.emptyList]}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {products.length === 0
                ? publicMode ? 'Nenhum produto publicado ainda.' : 'Nenhum produto cadastrado ainda. Toque em + para adicionar.'
                : 'Nenhum produto encontrado com essa busca.'}
            </Text>
          }
          renderItem={({ item }) => (
            <View style={styles.gridCell}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${priceLabel(item)}`}
                onPress={() => openProduct(item.id)}
                style={styles.gridCard}
              >
                <ProductPhoto photo={item.photos[0] ?? null} style={styles.gridPhoto} />
                <View style={styles.gridBody}>
                  <Text style={styles.gridName} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <Text style={styles.gridPrice}>{priceLabel(item)}</Text>

                  {item.fillings.length > 0 ? (
                    <Text style={styles.gridFillings} numberOfLines={1}>
                      {item.fillings.map((filling) => filling.name).join(' · ')}
                    </Text>
                  ) : null}

                  {item.description ? (
                    <Text style={styles.gridDescription} numberOfLines={2}>
                      {item.description}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            </View>
          )}
        />
      ) : (
        <FlatList
          key="list"
          data={visible}
          keyExtractor={(product) => product.id}
          style={[styles.listFill, styles.listBackdrop]}
          contentContainerStyle={[styles.list, visible.length === 0 && styles.emptyList]}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {products.length === 0
                ? publicMode ? 'Nenhum produto publicado ainda.' : 'Nenhum produto cadastrado ainda. Toque em + para adicionar.'
                : 'Nenhum produto encontrado com essa busca.'}
            </Text>
          }
          renderItem={({ item }) => {
            const price = productPrice(item);
            const photo = item.photos[0];
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${price.label}`}
                style={({ pressed, hovered, focused }: { pressed: boolean; hovered?: boolean; focused?: boolean }) => [
                  styles.card, (pressed || hovered) && styles.cardActive, focused && styles.cardFocused,
                ]}
                onPress={() => openProduct(item.id)}
              >
                {photo && <ProductPhoto photo={photo} style={[styles.cardPhoto, width < 360 && styles.cardPhotoCompact]} />}
                <View style={[styles.cardBody, usePriceColumn && styles.cardBodyWide]}>
                  <View style={styles.cardDetails}>
                    <Text style={styles.cardName} numberOfLines={2}>{item.name}</Text>
                    {item.fillings.length > 0 && <Text style={styles.cardFillings} numberOfLines={1}>
                      {item.fillings.map((filling) => filling.name).join(', ')}
                    </Text>}
                    {!!item.description && <Text style={styles.cardDescription} numberOfLines={1}>{item.description}</Text>}
                  </View>
                  <Text style={[styles.cardAmount, usePriceColumn && styles.cardAmountWide]}>
                    {price.from && <Text style={styles.cardPriceDetail}>A partir de{' '}</Text>}
                    {price.amount}{price.unit && <Text style={styles.cardPriceDetail}> / {price.unit}</Text>}
                  </Text>
                </View>
                <View style={styles.cardArrow} aria-hidden>
                  {iconsReady && <Ionicons name="chevron-forward" size={16} color={colors.primaryText} style={styles.cardChevron} />}
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {isAdmin ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Adicionar produto"
          onPress={() => router.push('/product/new')}
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        >
          {iconsReady ? (
            <Ionicons name="add" size={28} color={colors.onPrimary} style={styles.fabIcon} />
          ) : (
            <Text style={styles.fabFallback}>Novo</Text>
          )}
        </Pressable>
      ) : null}
      </View>
      <QuoteBar products={products} publicMode={publicMode} />
    </View>
  );
}

const useStyles = (colors: ThemeColors) =>
  useMemo(
    () =>
      StyleSheet.create({
        screen: { flex: 1, backgroundColor: colors.background },
        browsing: { flex: 1 },
        noticeHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
        noticeTitle: { flex: 1 },
        noticeClose: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
        headerActions: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 16,
          // Mirror the monogram's web-only 8px margin (doubled on right to 16px).
          ...(Platform.OS === 'web' ? { marginRight: 16 } : null),
        },
        settingsButton: {
          width: 32,
          height: 32,
          alignItems: 'center',
          justifyContent: 'center',
        },
        settingsButtonPressed: { opacity: 0.6 },
        settingsIcon: { lineHeight: 20 },
        driveNotice: {
          gap: 4,
          marginHorizontal: SCREEN_PADDING,
          marginTop: 12,
          padding: 12,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: 8,
        },
        driveNoticeTitle: { color: colors.dangerText, fontWeight: '600' },
        driveNoticeBody: { color: colors.textMuted },
        driveNoticeAction: {
          alignSelf: 'flex-start',
          justifyContent: 'center',
          minHeight: 44,
        },
        driveNoticeActionLabel: { color: colors.primaryText, fontWeight: '600', textDecorationLine: 'underline' },
        toolbar: { flexDirection: 'row', gap: 8, margin: 16, marginBottom: 8 },
        reorderBar: { marginHorizontal: 16, marginBottom: 12, gap: 8 },
        reorderBarActive: { marginTop: 12 },
        reorderControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
        reorderAction: {
          flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8,
          minHeight: 44, gap: 8, borderRadius: 8, backgroundColor: colors.surfaceAlt,
        },
        reorderHint: { flexGrow: 1, flexShrink: 1, minWidth: 0, flexBasis: 200, color: colors.textMuted, fontSize: 13, lineHeight: 20 },
        reorderActiveLabel: { color: colors.onPrimary, fontWeight: '600' },
        dragCatalog: { flex: 1, marginHorizontal: 12, paddingBottom: 80 },
        dragProduct: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8 },
        dragPhoto: { width: 64, height: 64, borderRadius: 8 },
        dragProductCopy: { flex: 1, minWidth: 0, gap: 4 },
        filters: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          marginHorizontal: 16,
          marginBottom: 8,
        },
        filterChip: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 8,
          backgroundColor: colors.surfaceAlt,
        },
        filterChipActive: { backgroundColor: colors.primaryFill },
        filterIcon: { lineHeight: 16 },
        filterLabel: { color: colors.primaryText, fontWeight: '600', fontSize: 13 },
        filterLabelActive: { color: colors.onPrimary },
        search: {
          flex: 1,
          minWidth: 0,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          color: colors.text,
          fontSize: 16,
          borderRadius: 8,
          paddingHorizontal: 12,
          paddingVertical: 12,
        },
        viewToggle: {
          justifyContent: 'center',
          alignItems: 'center',
          width: 44,
          minHeight: 44,
          flexShrink: 0,
          borderRadius: 8,
          backgroundColor: colors.surfaceAlt,
        },
        viewToggleIcon: { lineHeight: 20 },
        viewToggleFallback: { color: colors.primaryText, fontSize: 12, fontWeight: '600' },
        loader: { marginTop: 24 },
        listFill: { flex: 1 },
        listBackdrop: {
          ...(Platform.OS === 'web' ? {
            backgroundImage: `radial-gradient(ellipse 480px 320px at 65% 12%, ${colors.glassWash}, transparent)`,
          } : null),
        },
        list: { paddingHorizontal: SCREEN_PADDING, paddingTop: 8, paddingBottom: 96, gap: 8 },
        // FlashList masonry assigns one column per item and packs each column
        // independently, so cards of different heights leave no row gaps.
        gridList: {
          paddingHorizontal: GRID_CELL_PADDING,
          paddingTop: GRID_CELL_PADDING,
          paddingBottom: 96,
        },
        gridCell: { padding: GRID_CELL_PADDING },
        emptyList: { flexGrow: 1, justifyContent: 'center' },
        empty: { textAlign: 'center', color: colors.textMuted, paddingHorizontal: 24 },
        card: {
          flexDirection: 'row',
          width: '100%',
          maxWidth: 760,
          alignSelf: 'center',
          alignItems: 'center',
          borderRadius: 20,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: Platform.OS === 'web' ? colors.glassSurface : colors.surface,
          padding: 12,
          gap: 12,
          minHeight: 76,
          ...(Platform.OS === 'web' ? {
            backdropFilter: 'blur(12px)',
            boxShadow: `inset 0 1px 0 ${colors.glassHighlight}`,
          } : null),
        },
        cardActive: { backgroundColor: colors.surfaceAlt },
        cardFocused: { borderColor: colors.primaryText },
        cardPhoto: { width: 72, height: 72, borderRadius: 12, flexShrink: 0 },
        cardPhotoCompact: { width: 56, height: 56 },
        cardBody: { flex: 1, minWidth: 0, gap: 4 },
        cardBodyWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
        cardDetails: { flexShrink: 1, minWidth: 0 },
        cardName: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: colors.text },
        cardFillings: { fontSize: 13, lineHeight: 20, color: colors.text },
        cardDescription: { fontSize: 13, lineHeight: 20, color: colors.textMuted },
        cardPriceDetail: { fontSize: 13, fontWeight: '500', color: colors.textMuted },
        cardAmount: { color: colors.primaryText, fontSize: 16, fontWeight: '700', lineHeight: 24, fontVariant: ['tabular-nums'] },
        cardAmountWide: { flexShrink: 0, textAlign: 'right' },
        cardArrow: {
          width: 32, height: 32, flexShrink: 0, borderRadius: 16,
          alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt,
        },
        cardChevron: { lineHeight: 16 },
        name: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '600', color: colors.text },
        price: { fontSize: 15, fontWeight: '600', color: colors.primaryText },
        gridCard: {
          borderRadius: 12,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          overflow: 'hidden',
        },
        gridPhoto: { width: '100%', aspectRatio: 1, borderRadius: 0 },
        gridBody: { padding: 12, gap: 4 },
        gridName: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.text },
        gridPrice: { fontSize: 14, fontWeight: '600', color: colors.primaryText },
        gridFillings: { fontSize: 12, color: colors.text },
        gridDescription: { fontSize: 12, color: colors.textMuted, lineHeight: 16 },
        fab: {
          position: 'absolute',
          right: 16,
          bottom: 24,
          width: 56,
          height: 56,
          borderRadius: 28,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.primaryFill,
          shadowColor: colors.shadow,
          shadowOpacity: 0.24,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 8,
          zIndex: 10,
        },
        fabPressed: { opacity: 0.85 },
        fabIcon: { lineHeight: 28 },
        fabFallback: { color: colors.onPrimary, fontSize: 12, fontWeight: '600' },
      }),
    [colors],
  );
