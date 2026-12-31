import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { PhotoGallery, type GalleryPhoto } from '../../components/PhotoGallery';
import { DragReorderList } from '../../components/DragReorderList';
import { ProductPhoto } from '../../components/ProductPhoto';
import type { ProductFieldErrors } from '../../data/catalog';
import { CATEGORIES, DEFAULT_MINIMUM_QUANTITY, requiresMinimumQuantity, type Category } from '../../data/categories';
import { formatPrice, parsePriceInput, priceToInput } from '../../data/money';
import { quoteEstimatedWeight, quoteMode } from '../../data/quote';
import { QuoteBar, QuoteHeaderButton, QUOTE_DESKTOP_WIDTH } from '../../components/QuoteBar';
import type { Filling, PhotoRef, Product } from '../../data/types';
import { useCatalog, type PendingPhoto } from '../../state/CatalogContext';
import { usePublicCatalog } from '../../state/usePublicCatalog';
import { QuoteProductPicker } from '../../components/QuoteProductPicker';
import { DismissibleModal } from '../../components/DismissibleModal';
import { useRole } from '../../state/RoleContext';
import { useTheme } from '../../theme/ThemeContext';
import type { ThemeColors } from '../../theme/tokens';

type PhotoDraft = GalleryPhoto & {
  mimeType: string;
};

type FillingDraft = {
  key: string;
  name: string;
  price: string;
};

type FormErrors = ProductFieldErrors & {
  photo?: string;
  fillingRows?: Record<string, string>;
};

let draftCounter = 0;

function nextDraftKey(prefix: string): string {
  draftCounter += 1;
  return `${prefix}-${draftCounter}`;
}

export default function ProductScreen({ publicMode = false }: { publicMode?: boolean }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const privateCatalog = useCatalog();
  const published = usePublicCatalog(publicMode);
  const loading = publicMode ? published.loading : privateCatalog.loading;
  const { isAdmin: adminRole } = useRole();
  const isAdmin = !publicMode && adminRole;
  const { colors } = useTheme();

  const isNew = id === 'new';

  if (publicMode && isNew) {
    return <View style={{ flex: 1, backgroundColor: colors.background, padding: 20 }}>
      <Text style={{ color: colors.dangerText }}>Este produto não está disponível.</Text>
    </View>;
  }

  if (!isAdmin && isNew) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: 20, justifyContent: 'center', alignItems: 'center', gap: 12 }}>
        <Text style={{ color: colors.dangerText, fontSize: 16, fontWeight: '600', textAlign: 'center' }}>
          Acesso restrito ao administrador
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 14, textAlign: 'center' }}>
          A criação de novos produtos é restrita ao painel de administração. Ative o modo Administrador em Configurações.
        </Text>
      </View>
    );
  }

  // Wait for the cached document before mounting the form: the form's fields
  // initialise from the product, so mounting early would leave them blank.
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!isNew) {
    const product = publicMode ? published.products.find((item) => item.id === id) : privateCatalog.getProduct(id);
    if (!product) {
      return (
        <View style={{ flex: 1, backgroundColor: colors.background, padding: 20 }}>
          <Text style={{ color: colors.dangerText }}>Este produto não está mais disponível.</Text>
        </View>
      );
    }
    return <View style={{ flex: 1, backgroundColor: colors.background }}>
      {isAdmin ? <ProductForm key={product.id} id={id} isNew={false} product={product} />
        : <ProductViewer product={product} publicMode={publicMode} />}
      <QuoteBar products={publicMode ? published.products : privateCatalog.products} publicMode={publicMode} />
    </View>;
  }

  return <ProductForm key="new" id={id} isNew product={undefined} />;
}

function priceHeaderLabel(category?: Category | null): string {
  if (category === 'bolos') return 'Preço por kg';
  if (category === 'salgados' || category === 'doces') return 'Preço por cento';
  return 'Preço';
}

function ProductViewer({ product, publicMode }: { product: Product; publicMode: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const [activePhoto, setActivePhoto] = useState(0);
  const { width } = useWindowDimensions();

  const galleryPhotos: GalleryPhoto[] = useMemo(
    () =>
      product.photos.map((photo, index) => ({
        key: `viewer-photo-${photo.fileId || index}`,
        photo,
        mimeType: photo.mimeType,
      })),
    [product.photos],
  );

  const priceHeader = priceHeaderLabel(product.category);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: product.name,
        headerRight: width >= QUOTE_DESKTOP_WIDTH ? () => <QuoteHeaderButton publicMode={publicMode} /> : undefined }} />

      <PhotoGallery
        photos={galleryPhotos}
        active={activePhoto}
        onChange={setActivePhoto}
      />

      {galleryPhotos.length > 1 ? (
        <Text style={styles.photoHint}>
          Foto {Math.min(activePhoto + 1, galleryPhotos.length)} de {galleryPhotos.length}
          {Platform.OS === 'web' ? ' · use as setas do teclado' : ''}
        </Text>
      ) : null}

      <View style={styles.viewerHeader}>
        <Text style={styles.viewerTitle}>{product.name}</Text>
        <Text style={styles.viewerPrice}>{formatPrice(product.priceCents)}{product.category === 'bolos' ? ' / kg' : requiresMinimumQuantity(product.category) ? ' / cento' : ''}</Text>
      </View>

      {requiresMinimumQuantity(product.category) && (
        <View style={styles.minimumNotice}>
          <Ionicons name="information-circle-outline" size={20} color={colors.primaryText} style={styles.noticeIcon} />
          <Text style={styles.minimumText}>Pedido mínimo: {product.minimumQuantity ?? DEFAULT_MINIMUM_QUANTITY} unidades</Text>
        </View>
      )}
      {product.description ? (
        <View style={styles.viewerSection}>
          <Text style={styles.viewerSectionTitle}>Descrição</Text>
          <Text style={styles.viewerDescription}>{product.description}</Text>
        </View>
      ) : null}

      {product.fillings.length > 0 && !quoteMode(product) ? (
        <View style={styles.viewerSection}>
          <Text style={styles.viewerSectionTitle}>Opções de recheio e preços</Text>
          <View style={styles.viewerTable}>
            <View style={styles.viewerTableHeader}>
              <Text style={styles.viewerTableHeaderCell}>Sabor / Recheio</Text>
              <Text style={[styles.viewerTableHeaderCell, styles.viewerTableHeaderCellRight]}>
                {priceHeader}
              </Text>
            </View>
            {product.fillings.map((filling, idx) => {
              const isLast = idx === product.fillings.length - 1;
              return (
                <View
                  key={`${filling.name}-${idx}`}
                  style={[styles.viewerTableRow, isLast && styles.viewerTableRowLast]}
                >
                  <Text style={[styles.viewerTableCell, styles.viewerTableCellName]}>{filling.name}</Text>
                  <Text style={[styles.viewerTableCell, styles.viewerTableCellPrice]}>
                    {formatPrice(filling.priceCents)}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
      <QuoteProductPicker product={product} />
    </ScrollView>
  );
}

function ProductForm({
  id,
  isNew,
  product,
}: {
  id: string;
  isNew: boolean;
  product?: Product;
}) {
  const { saveProduct, removeProduct } = useCatalog();
  const { width } = useWindowDimensions();
  const compactActions = width < 360;
  const { colors, scheme } = useTheme();
  const styles = useStyles(colors);

  const [name, setName] = useState(product?.name ?? '');
  const [price, setPrice] = useState(product ? priceToInput(product.priceCents) : '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [descriptionHeight, setDescriptionHeight] = useState(88);
  const [category, setCategory] = useState<Category | null>(product?.category ?? null);
  const [minimumQuantity, setMinimumQuantity] = useState(String(product?.minimumQuantity ?? DEFAULT_MINIMUM_QUANTITY));
  const [estimatedWeight, setEstimatedWeight] = useState(product ? quoteEstimatedWeight(product)?.toString() ?? '' : '');
  const [fillings, setFillings] = useState<FillingDraft[]>(() =>
    (product?.fillings ?? []).map((filling) => ({
      key: nextDraftKey('filling'),
      name: filling.name,
      price: priceToInput(filling.priceCents),
    })),
  );
  const [fillingName, setFillingName] = useState('');
  const [fillingPrice, setFillingPrice] = useState('');
  const [photoDrafts, setPhotoDrafts] = useState<PhotoDraft[]>(() =>
    (product?.photos ?? []).map((photo) => ({
      key: nextDraftKey('photo'),
      photo,
      mimeType: photo.mimeType,
    })),
  );
  const [activePhoto, setActivePhoto] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'save' | 'delete' | null>(null);
  const busy = busyAction !== null;
  const [confirmation, setConfirmation] = useState<{ kind: 'product' } | { kind: 'photo'; key: string } | null>(null);
  const [saveAttempted, setSaveAttempted] = useState(false);

  const parsedPrice = parsePriceInput(price);
  const hasFieldErrors = Object.entries(fieldErrors).some(([key, value]) =>
    key === 'fillingRows' ? Object.keys(value ?? {}).length > 0 : Boolean(value));

  function clearFieldError(field: 'name' | 'price' | 'description' | 'fillings' | 'photo' | 'minimumQuantity' | 'estimatedWeightGrams') {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      return { ...current, [field]: undefined };
    });
  }

  function clearFillingRowError(key: string) {
    setFieldErrors((current) => {
      if (!current.fillingRows?.[key]) return current;
      const fillingRows = { ...current.fillingRows };
      delete fillingRows[key];
      return { ...current, fillingRows };
    });
  }

  function addFilling() {
    const filling = fillingName.trim();
    const parsed = parsePriceInput(fillingPrice);

    if (!filling) {
      setFieldErrors((current) => ({ ...current, fillings: 'Enter a filling name.' }));
      return;
    }
    if (filling.length > 80) {
      setFieldErrors((current) => ({
        ...current,
        fillings: 'Filling names must be 80 characters or fewer.',
      }));
      return;
    }
    if (parsed === null) {
      setFieldErrors((current) => ({ ...current, fillings: 'Enter a price such as 12.50' }));
      return;
    }
    if (fillings.some((entry) => entry.name.trim().toLowerCase() === filling.toLowerCase())) {
      setFieldErrors((current) => ({ ...current, fillings: 'That filling is already listed.' }));
      return;
    }

    setFillings((current) => [
      ...current,
      { key: nextDraftKey('filling'), name: filling, price: priceToInput(parsed) },
    ]);
    setFillingName('');
    setFillingPrice('');
    clearFieldError('fillings');
  }

  function updateFilling(key: string, patch: Partial<Pick<FillingDraft, 'name' | 'price'>>) {
    setFillings((current) =>
      current.map((filling) => (filling.key === key ? { ...filling, ...patch } : filling)),
    );
    clearFillingRowError(key);
    clearFieldError('fillings');
  }

  function removeFilling(key: string) {
    setFillings((current) => current.filter((filling) => filling.key !== key));
    clearFillingRowError(key);
    clearFieldError('fillings');
  }

  function applyPicked(result: ImagePicker.ImagePickerResult) {
    if (result.canceled) return;

    const added = result.assets.map((asset) => ({
      key: nextDraftKey('photo'),
      uri: asset.uri,
      mimeType: asset.mimeType ?? 'image/jpeg',
    }));
    if (added.length === 0) return;

    setPhotoDrafts((current) => [...current, ...added]);
    setActivePhoto(photoDrafts.length);
    clearFieldError('photo');
  }

  async function pickPhoto(source: 'library' | 'camera') {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setFieldErrors((current) => ({
            ...current,
            photo: 'É necessária permissão da câmera para tirar uma foto.',
          }));
          return;
        }
        applyPicked(
          await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.7,
            allowsEditing: true,
            aspect: [1, 1],
          }),
        );
        return;
      }

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setFieldErrors((current) => ({
          ...current,
          photo: 'É necessária permissão da galeria para escolher uma foto.',
        }));
        return;
      }
      applyPicked(
        await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.7,
          allowsEditing: true,
          aspect: [1, 1],
        }),
      );
    } catch (cause) {
      setFieldErrors((current) => ({
        ...current,
        photo: cause instanceof Error ? cause.message : 'Não foi possível abrir o seletor de fotos.',
      }));
    }
  }

  function removePhoto(key: string) {
    const index = photoDrafts.findIndex((photo) => photo.key === key);
    if (index < 0) return;
    const selectedKey = photoDrafts[activePhoto]?.key;
    const next = photoDrafts.filter((photo) => photo.key !== key);
    const selectedIndex = next.findIndex((photo) => photo.key === selectedKey);
    setPhotoDrafts(next);
    setActivePhoto(selectedIndex >= 0 ? selectedIndex : Math.max(0, Math.min(index, next.length - 1)));
    setConfirmation(null);
  }

  function movePhoto(from: number, target: number) {
    if (from === target) return;
    const ordered = [...photoDrafts];
    const [moved] = ordered.splice(from, 1);
    ordered.splice(target, 0, moved);
    setPhotoDrafts(ordered);
    setActivePhoto(target);
  }

  async function onSave() {
    if (busy) return;
    setSaveAttempted(true);
    const basePrice = parsePriceInput(price);
    const errors: FormErrors = {};

    const trimmedName = name.trim();
    if (!trimmedName) errors.name = 'Give the product a name.';
    else if (trimmedName.length > 80) errors.name = 'Name must be 80 characters or fewer.';

    if (basePrice === null) errors.price = 'Enter a price such as 12.50';
    if (description.length > 600) {
      errors.description = 'Description must be 600 characters or fewer.';
    }
    const parsedMinimum = requiresMinimumQuantity(category) ? Number(minimumQuantity) : null;
    if (requiresMinimumQuantity(category) &&
        (!/^\d+$/.test(minimumQuantity.trim()) || !Number.isSafeInteger(parsedMinimum) || parsedMinimum! < 1)) {
      errors.minimumQuantity = 'Informe uma quantidade mínima inteira e positiva.';
    }
    const estimatedWeightGrams = category === 'bolos' && estimatedWeight.trim() ? Number(estimatedWeight) : undefined;
    if (estimatedWeightGrams !== undefined &&
        (!/^\d+$/.test(estimatedWeight.trim()) || !Number.isSafeInteger(estimatedWeightGrams) || estimatedWeightGrams < 1)) {
      errors.estimatedWeightGrams = 'Informe um peso estimado em gramas.';
    }

    const fillingRows: Record<string, string> = {};
    const cleanFillings: Filling[] = [];
    const seenFillings = new Set<string>();

    for (const filling of fillings) {
      const fillingNameValue = filling.name.trim();
      const fillingPriceValue = parsePriceInput(filling.price);

      if (!fillingNameValue) {
        fillingRows[filling.key] = 'Enter a filling name.';
        continue;
      }
      if (fillingNameValue.length > 80) {
        fillingRows[filling.key] = 'Filling names must be 80 characters or fewer.';
        continue;
      }
      if (fillingPriceValue === null) {
        fillingRows[filling.key] = 'Enter a price such as 12.50';
        continue;
      }

      const key = fillingNameValue.toLowerCase();
      if (seenFillings.has(key)) {
        fillingRows[filling.key] = 'Filling names must be unique.';
        continue;
      }

      seenFillings.add(key);
      cleanFillings.push({ name: fillingNameValue, priceCents: fillingPriceValue });
    }

    if (Object.keys(fillingRows).length > 0) errors.fillingRows = fillingRows;
    if (!errors.fillings && !errors.fillingRows && cleanFillings.length !== fillings.length) {
      errors.fillings = 'Fix the highlighted fillings.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || basePrice === null) {
      setError(null);
      return;
    }

    const photos = photoDrafts.flatMap((photo) => (photo.photo ? [photo.photo] : []));
    const photoSequence = photoDrafts.flatMap<PhotoRef | PendingPhoto>((photo) =>
      photo.photo ? [photo.photo] : photo.uri ? [{ uri: photo.uri, mimeType: photo.mimeType }] : [],
    );

    setBusyAction('save');
    setError(null);
    try {
      await saveProduct(
        {
          name: trimmedName,
          description,
          priceCents: basePrice,
          category,
          minimumQuantity: parsedMinimum,
          estimatedWeightGrams,
          fillings: cleanFillings,
          photos,
          photoSequence,
        },
        isNew ? undefined : id,
      );
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the product.');
    } finally {
      setBusyAction(null);
    }
  }

  async function doDelete() {
    if (!product || busy) return;
    setConfirmation(null);
    setBusyAction('delete');
    setError(null);
    try {
      await removeProduct(product.id);
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível excluir o produto.');
      setBusyAction(null);
    }
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: isNew ? 'Novo produto' : 'Editar produto',
        headerRight: !isNew && width >= QUOTE_DESKTOP_WIDTH ? () => <QuoteHeaderButton publicMode={false} /> : undefined }} />

      <View style={[styles.editorActions, compactActions && styles.editorActionsCompact]}>
        <View style={[styles.editorActionRow, compactActions && styles.editorActionRowCompact, isNew && styles.editorActionRowNew]}>
          {!isNew && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Excluir produto"
              accessibilityState={{ disabled: busy, busy: busyAction === 'delete' }}
              onPress={() => setConfirmation({ kind: 'product' })}
              disabled={busy}
              style={({ pressed }) => [styles.deleteButton, (pressed || busy) && styles.disabled]}
            >
              {busyAction === 'delete'
                ? <ActivityIndicator color={colors.destructiveText} />
                : <Ionicons name="trash-outline" size={20} color={colors.destructiveText} style={styles.noticeIcon} />}
              <Text style={styles.deleteLabel}>Excluir produto</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isNew ? 'Adicionar ao catálogo' : 'Salvar alterações'}
            accessibilityState={{ disabled: busy, busy: busyAction === 'save' }}
            onPress={onSave}
            disabled={busy}
            style={({ pressed }) => [styles.primaryButton, (pressed || busy) && styles.disabled]}
          >
            {busyAction === 'save'
              ? <ActivityIndicator color={colors.onPrimary} />
              : <Ionicons name="checkmark" size={20} color={colors.onPrimary} style={styles.noticeIcon} />}
            <Text style={styles.primaryLabel}>{isNew ? 'Adicionar ao catálogo' : compactActions ? 'Salvar' : 'Salvar alterações'}</Text>
          </Pressable>
        </View>
        {error ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
        ) : saveAttempted && hasFieldErrors ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>Revise os campos destacados antes de salvar.</Text>
        ) : null}
      </View>

      <ScrollView style={styles.formScroll} contentContainerStyle={styles.content}>
      <PhotoGallery
        photos={photoDrafts}
        active={activePhoto}
        onChange={setActivePhoto}
        showThumbnails={false}
      />

      {photoDrafts.length > 1 && (
        <View style={styles.photoReorder}>
          <Text style={styles.photoHint}>Arraste as fotos para ordenar. A primeira será a capa.</Text>
          <DragReorderList items={photoDrafts} keyOf={(draft) => draft.key}
            labelOf={(draft) => `foto ${photoDrafts.indexOf(draft) + 1}`}
            size={100} horizontal disabled={busy}
            onMove={movePhoto} onSelect={setActivePhoto}
            renderItem={(draft, index) => (
              <Pressable accessibilityRole="button" accessibilityLabel={`Selecionar foto ${index + 1}`}
                accessibilityState={{ selected: index === activePhoto }} onPress={() => setActivePhoto(index)}
                style={[styles.photoTile, index === activePhoto && styles.photoTileSelected]}>
                {draft.uri ? <Image source={{ uri: draft.uri }} style={styles.photoTileImage} resizeMode="cover" />
                  : <ProductPhoto photo={draft.photo ?? null} style={styles.photoTileImage} />}
                <Text style={styles.photoTileLabel}>{index === 0 ? 'Capa' : `Foto ${index + 1}`}</Text>
              </Pressable>
            )}
          />
        </View>
      )}

      <View style={styles.photoActions}>
        <Pressable style={styles.secondaryButton} onPress={() => pickPhoto('library')}>
          <Text style={styles.secondaryLabel}>Escolher foto</Text>
        </Pressable>
        <Pressable style={styles.secondaryButton} onPress={() => pickPhoto('camera')}>
          <Text style={styles.secondaryLabel}>Tirar foto</Text>
        </Pressable>
        {photoDrafts.length > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Remover foto selecionada"
            onPress={() => {
              const photo = photoDrafts[activePhoto];
              if (photo) setConfirmation({ kind: 'photo', key: photo.key });
            }} disabled={busy}
            style={({ pressed }) => [styles.deleteButton, (pressed || busy) && styles.disabled]}>
            <Ionicons name="trash-outline" size={20} color={colors.destructiveText} style={styles.noticeIcon} />
            <Text style={styles.deleteLabel}>Remover foto</Text>
          </Pressable>
        ) : null}
      </View>

      {fieldErrors.photo ? <Text style={styles.fieldError}>{fieldErrors.photo}</Text> : null}

      <Text style={styles.label}>Nome</Text>
      <TextInput
        value={name}
        onChangeText={(value) => {
          setName(value);
          clearFieldError('name');
        }}
        placeholder="Ex.: Pão artesanal"
        placeholderTextColor={colors.textMuted}
        keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
        style={[styles.input, fieldErrors.name ? styles.inputError : null]}
      />
      {fieldErrors.name ? <Text style={styles.fieldError}>{fieldErrors.name}</Text> : null}

      <Text style={styles.label}>{category === 'bolos' ? 'Preço base por kg' : 'Preço base'}</Text>
      <TextInput
        value={price}
        onChangeText={(value) => {
          setPrice(value);
          clearFieldError('price');
        }}
        placeholder="4,50"
        placeholderTextColor={colors.textMuted}
        keyboardType="decimal-pad"
        keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
        style={[styles.input, fieldErrors.price ? styles.inputError : null]}
      />
      {fieldErrors.price ? <Text style={styles.fieldError}>{fieldErrors.price}</Text> : null}
      {parsedPrice !== null && <Text style={styles.hint}>Exibido como {formatPrice(parsedPrice)}{category === 'bolos' ? ' / kg' : ''}</Text>}

      <Text style={styles.label}>Descrição</Text>
      <TextInput
        value={description}
        onChangeText={(value) => {
          setDescription(value);
          clearFieldError('description');
        }}
        placeholder="O que torna este produto especial"
        placeholderTextColor={colors.textMuted}
        multiline
        onContentSizeChange={({ nativeEvent }) => setDescriptionHeight(Math.max(88, Math.ceil(nativeEvent.contentSize.height / 4) * 4))}
        keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
        style={[styles.input, styles.multiline, { minHeight: descriptionHeight }, fieldErrors.description ? styles.inputError : null]}
      />
      {fieldErrors.description ? (
        <Text style={styles.fieldError}>{fieldErrors.description}</Text>
      ) : null}

      <Text style={styles.label}>Categoria</Text>
      <View style={styles.categoryRow}>
        {CATEGORIES.map((option) => {
          const selected = category === option.value;
          const IconComponent =
            option.iconLibrary === 'MaterialCommunityIcons' ? MaterialCommunityIcons : Ionicons;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setCategory(selected ? null : option.value)}
              style={[styles.categoryChip, selected && styles.categoryChipActive]}
            >
              <IconComponent
                // @ts-expect-error dynamic icon name across icon sets
                name={option.iconName}
                size={16}
                color={selected ? colors.onPrimary : colors.primary}
                style={styles.categoryIcon}
              />
              <Text style={[styles.categoryLabel, selected && styles.categoryLabelActive]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {requiresMinimumQuantity(category) && (
        <>
          <Text style={styles.label}>Pedido mínimo (unidades)</Text>
          <TextInput accessibilityLabel="Pedido mínimo (unidades)" value={minimumQuantity}
            onChangeText={(value) => { setMinimumQuantity(value); clearFieldError('minimumQuantity'); }}
            keyboardType="number-pad" keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
            style={[styles.input, fieldErrors.minimumQuantity ? styles.inputError : null]} />
          {fieldErrors.minimumQuantity && <Text style={styles.fieldError}>{fieldErrors.minimumQuantity}</Text>}
        </>
      )}
      {category === 'bolos' && (
        <>
          <Text style={styles.label}>Peso estimado por unidade (g)</Text>
          <Text style={styles.help}>Preencha para produtos vendidos inteiros com peso aproximado, como torta fria. Deixe vazio para bolos de peso escolhido pelo cliente.</Text>
          <TextInput accessibilityLabel="Peso estimado por unidade em gramas" value={estimatedWeight}
            placeholder="Ex.: 1500" placeholderTextColor={colors.textMuted}
            onChangeText={(value) => { setEstimatedWeight(value); clearFieldError('estimatedWeightGrams'); }}
            keyboardType="number-pad" keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
            style={[styles.input, fieldErrors.estimatedWeightGrams ? styles.inputError : null]} />
          {fieldErrors.estimatedWeightGrams && <Text style={styles.fieldError}>{fieldErrors.estimatedWeightGrams}</Text>}
        </>
      )}
      {product && <QuoteProductPicker product={product} />}
      <Text style={styles.label}>Opções de recheio</Text>
      <Text style={styles.help}>{category === 'bolos' ? 'Cada sabor pode ter seu próprio preço por kg.' : 'Cada sabor pode ter seu próprio preço.'}</Text>

      {fillings.map((filling) => {
        const rowError = fieldErrors.fillingRows?.[filling.key];
        return (
          <View key={filling.key} style={styles.fillingBlock}>
            <View style={styles.fillingRow}>
              <TextInput
                value={filling.name}
                onChangeText={(value) => updateFilling(filling.key, { name: value })}
                placeholder="Recheio / Sabor"
                placeholderTextColor={colors.textMuted}
                keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
                style={[styles.input, styles.fillingNameInput, rowError ? styles.inputError : null]}
              />
              <TextInput
                value={filling.price}
                onChangeText={(value) => updateFilling(filling.key, { price: value })}
                placeholder="0,00"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
                style={[styles.input, styles.fillingPriceInput, rowError ? styles.inputError : null]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remover ${filling.name.trim() || 'recheio'}`}
                onPress={() => removeFilling(filling.key)}
                style={styles.removeFilling}
              >
                <Ionicons
                  name="trash-outline"
                  size={20}
                  color={colors.destructiveText}
                  style={styles.removeFillingIcon}
                />
              </Pressable>
            </View>
            {rowError ? <Text style={styles.fieldError}>{rowError}</Text> : null}
          </View>
        );
      })}

      <View style={styles.fillingRow}>
        <TextInput
          value={fillingName}
          onChangeText={(value) => {
            setFillingName(value);
            clearFieldError('fillings');
          }}
          onSubmitEditing={addFilling}
          placeholder="Recheio / Sabor"
          placeholderTextColor={colors.textMuted}
          keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
          style={[styles.input, styles.fillingNameInput]}
          returnKeyType="done"
        />
        <TextInput
          value={fillingPrice}
          onChangeText={(value) => {
            setFillingPrice(value);
            clearFieldError('fillings');
          }}
          onSubmitEditing={addFilling}
          placeholder="0,00"
          placeholderTextColor={colors.textMuted}
          keyboardType="decimal-pad"
          keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
          style={[styles.input, styles.fillingPriceInput]}
          returnKeyType="done"
        />
        <Pressable style={styles.addFillingButton} onPress={addFilling}>
          <Text style={styles.secondaryLabel}>Adicionar</Text>
        </Pressable>
      </View>
      {fieldErrors.fillings ? <Text style={styles.fieldError}>{fieldErrors.fillings}</Text> : null}

      </ScrollView>

      {confirmation !== null && <DismissibleModal onClose={() => setConfirmation(null)}>
          <View accessibilityViewIsModal style={styles.confirmCard}>
            <Text accessibilityRole="header" style={styles.confirmTitle}>
              {confirmation?.kind === 'photo' ? 'Remover foto?' : 'Excluir produto?'}
            </Text>
            <Text style={styles.confirmMessage}>
              {confirmation?.kind === 'photo'
                ? 'A foto será removida desta edição. A alteração será aplicada ao salvar.'
                : 'O produto será removido do catálogo.'}
            </Text>
            <View style={styles.confirmActions}>
              <Pressable accessibilityRole="button" onPress={() => setConfirmation(null)} style={styles.secondaryButton}>
                <Text style={styles.secondaryLabel}>Cancelar</Text>
              </Pressable>
              <Pressable accessibilityRole="button"
                accessibilityLabel={confirmation?.kind === 'photo' ? 'Confirmar remoção da foto' : 'Confirmar exclusão do produto'}
                onPress={() => {
                  if (confirmation?.kind === 'photo') removePhoto(confirmation.key);
                  else if (confirmation?.kind === 'product') void doDelete();
                }}
                style={({ pressed }) => [styles.confirmDeleteButton, pressed && styles.disabled]}>
                <Ionicons name="trash-outline" size={20} color={colors.onDestructive} style={styles.noticeIcon} />
                <Text style={styles.confirmDeleteLabel}>{confirmation?.kind === 'photo' ? 'Remover foto' : 'Excluir produto'}</Text>
              </Pressable>
            </View>
          </View>
      </DismissibleModal>}
    </View>
  );
}

const useStyles = (colors: ThemeColors) =>
  useMemo(
    () =>
      StyleSheet.create({
        screen: { flex: 1, backgroundColor: colors.background },
        formScroll: { flex: 1 },
        editorActions: {
          backgroundColor: colors.surface,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
          paddingHorizontal: 16,
          paddingVertical: 8,
          gap: 8,
        },
        editorActionsCompact: { paddingHorizontal: 8 },
        editorActionRow: {
          width: '100%',
          maxWidth: 920,
          alignSelf: 'center',
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        },
        editorActionRowNew: { justifyContent: 'flex-end' },
        editorActionRowCompact: { gap: 8 },
        content: { width: '100%', maxWidth: 920, alignSelf: 'center', padding: 20, gap: 8, paddingBottom: 40 },
        photoActions: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          marginTop: 8,
        },
        secondaryButton: {
          backgroundColor: colors.surfaceAlt,
          borderRadius: 8,
          paddingVertical: 12,
          paddingHorizontal: 16,
          alignItems: 'center',
        },
        secondaryLabel: { color: colors.primaryText, fontWeight: '600' },
        photoHint: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
        photoReorder: { gap: 8 },
        photoTile: { padding: 4, borderRadius: 8, borderWidth: 2, borderColor: colors.border, gap: 4 },
        photoTileSelected: { borderColor: colors.primary },
        photoTileImage: { width: '100%', height: 72, borderRadius: 4 },
        photoTileLabel: { color: colors.text, fontSize: 12, fontWeight: '600', paddingBottom: 4 },
        label: { marginTop: 12, fontSize: 13, fontWeight: '600', color: colors.textMuted },
        help: { color: colors.textMuted, fontSize: 12 },
        input: {
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          color: colors.text,
          fontSize: 16,
          borderRadius: 8,
          paddingHorizontal: 12,
          paddingVertical: 12,
        },
        inputError: { borderColor: colors.danger },
        multiline: { minHeight: 88, textAlignVertical: 'top', ...(Platform.OS === 'web' ? { resize: 'vertical' } : null) },
        noticeIcon: { lineHeight: 20 },
        minimumNotice: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8, borderRadius: 8, backgroundColor: colors.surfaceAlt },
        minimumText: { flex: 1, color: colors.primaryText, fontWeight: '600' },
        hint: { color: colors.textMuted, fontSize: 12 },
        fieldError: { color: colors.dangerText, fontSize: 12 },
        fillingBlock: { gap: 4 },
        fillingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        fillingNameInput: { flex: 1, minWidth: 0 },
        fillingPriceInput: { width: 88 },
        removeFilling: { width: 44, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
        removeFillingIcon: { lineHeight: 20 },
        addFillingButton: {
          alignSelf: 'stretch',
          justifyContent: 'center',
          alignItems: 'center',
          paddingHorizontal: 16,
          borderRadius: 8,
          backgroundColor: colors.surfaceAlt,
        },
        error: { color: colors.dangerText, fontSize: 13 },
        primaryButton: {
          flexDirection: 'row',
          marginLeft: 'auto',
          flexShrink: 1,
          minHeight: 44,
          gap: 8,
          backgroundColor: colors.primaryFill,
          borderRadius: 8,
          paddingVertical: 8,
          paddingHorizontal: 12,
          alignItems: 'center',
          justifyContent: 'center',
        },
        primaryLabel: { color: colors.onPrimary, fontWeight: '600', flexShrink: 1 },
        disabled: { opacity: 0.6 },
        deleteButton: {
          flexDirection: 'row', flexShrink: 1, minHeight: 44, paddingVertical: 8, paddingHorizontal: 12,
          gap: 8, alignItems: 'center', borderRadius: 8, borderWidth: 1, borderColor: colors.destructiveText,
        },
        confirmCard: {
          width: '100%',
          maxWidth: 400,
          padding: 16,
          gap: 12,
          borderRadius: 12,
          backgroundColor: colors.surface,
        },
        confirmTitle: { color: colors.text, fontSize: 17, fontWeight: '600' },
        confirmMessage: { color: colors.textMuted },
        confirmActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
        confirmDeleteButton: {
          flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', minHeight: 44,
          paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.destructiveFill,
        },
        confirmDeleteLabel: { color: colors.onDestructive, fontWeight: '600' },
        categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
        categoryChip: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 8,
          backgroundColor: colors.surfaceAlt,
        },
        categoryChipActive: { backgroundColor: colors.primaryFill },
        categoryIcon: { lineHeight: 16 },
        categoryLabel: { color: colors.primaryText, fontWeight: '600', fontSize: 13 },
        categoryLabelActive: { color: colors.onPrimary },
        deleteLabel: { color: colors.destructiveText, fontWeight: '600', flexShrink: 1 },
        viewerHeader: {
          flexDirection: 'row',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          marginTop: 12,
          gap: 12,
        },
        viewerTitle: {
          flex: 1,
          minWidth: 0,
          fontSize: 22,
          fontWeight: '700',
          color: colors.text,
        },
        viewerPrice: {
          fontSize: 20,
          fontWeight: '700',
          color: colors.primaryText,
        },
        viewerSection: {
          marginTop: 12,
          gap: 6,
        },
        viewerSectionTitle: {
          fontSize: 13,
          fontWeight: '600',
          color: colors.textMuted,
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        },
        viewerDescription: {
          fontSize: 15,
          color: colors.text,
          lineHeight: 22,
        },
        viewerTable: {
          backgroundColor: colors.surface,
          borderRadius: 8,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          overflow: 'hidden',
        },
        viewerTableHeader: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: colors.surfaceAlt,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        viewerTableHeaderCell: {
          fontSize: 12,
          fontWeight: '700',
          color: colors.textMuted,
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        },
        viewerTableHeaderCellRight: {
          textAlign: 'right',
        },
        viewerTableRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 12,
          paddingVertical: 12,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        viewerTableRowLast: {
          borderBottomWidth: 0,
        },
        viewerTableCell: {
          fontSize: 14,
          color: colors.text,
          fontWeight: '500',
        },
        viewerTableCellName: { flex: 1, minWidth: 0 },
        viewerTableCellPrice: {
          fontWeight: '700',
          color: colors.primaryText,
          textAlign: 'right',
        },
      }),
    [colors],
  );
