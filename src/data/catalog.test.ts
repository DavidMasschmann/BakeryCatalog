import { describe, expect, it } from '@jest/globals';
import {
  ProductInput,
  applyProductEdit,
  cleanFillings,
  createProduct,
  moveProduct,
  tombstone,
  validateProductFields,
  validateProductInput,
} from './catalog';
import { Product, normalizeDocument, parseDocument, visibleProducts } from './types';

const input = (overrides: Partial<ProductInput> = {}): ProductInput => ({
  name: '  Croissant  ',
  description: '  Butter, laminated  ',
  priceCents: 350,
  fillings: [],
  photos: [],
  ...overrides,
});

const product = (overrides: Partial<Product> = {}): Product => ({
  id: 'p1',
  name: 'Croissant',
  description: '',
  priceCents: 350,
  fillings: [],
  photos: [],
  createdAt: 100,
  updatedAt: 100,
  deleted: false,
  ...overrides,
});

describe('validateProductInput', () => {
  it('requires a name', () => {
    expect(validateProductInput(input({ name: '   ' }))).toMatch(/nome/i);
  });

  it('rejects negative and fractional prices', () => {
    expect(validateProductInput(input({ priceCents: -1 }))).toMatch(/preço/i);
    expect(validateProductInput(input({ priceCents: 12.5 }))).toMatch(/preço/i);
  });

  it('rejects invalid filling prices', () => {
    expect(
      validateProductInput(input({ fillings: [{ name: 'Jam', priceCents: 12.5 }] })),
    ).toMatch(/recheio/i);
  });

  it('rejects duplicate filling names regardless of case', () => {
    expect(
      validateProductInput(
        input({
          fillings: [
            { name: 'Jam', priceCents: 350 },
            { name: ' jam ', priceCents: 400 },
          ],
        }),
      ),
    ).toMatch(/repetir/i);
  });

  it('accepts a complete input', () => {
    expect(validateProductInput(input())).toBeNull();
  });
});

describe('validateProductFields', () => {
  it('returns every invalid field separately', () => {
    expect(
      validateProductFields(
        input({
          name: '   ',
          priceCents: -1,
          description: 'x'.repeat(601),
          fillings: [{ name: '', priceCents: 1 }],
        }),
      ),
    ).toMatchObject({
      name: expect.any(String),
      price: expect.any(String),
      description: expect.any(String),
      fillings: expect.any(String),
    });
  });
});

describe('cleanFillings', () => {
  it('trims, drops blanks and dedupes case-insensitively while keeping prices', () => {
    expect(
      cleanFillings([
        { name: ' chocolate ', priceCents: 400 },
        { name: '', priceCents: 100 },
        { name: 'Chocolate', priceCents: 500 },
        { name: 'jam', priceCents: 350 },
      ]),
    ).toEqual([
      { name: 'chocolate', priceCents: 400 },
      { name: 'jam', priceCents: 350 },
    ]);
  });
});

describe('createProduct', () => {
  it('normalizes the input and stamps both timestamps', () => {
    const created = createProduct(
      input({
        fillings: [{ name: ' jam ', priceCents: 425 }],
        photos: [
          { fileId: 'f1', mimeType: 'image/png' },
          { fileId: 'f1', mimeType: 'image/png' },
          { fileId: 'f2', mimeType: 'image/jpeg' },
        ],
      }),
      'p9',
      5_000,
    );

    expect(created).toMatchObject({
      id: 'p9',
      name: 'Croissant',
      description: 'Butter, laminated',
      priceCents: 350,
      fillings: [{ name: 'jam', priceCents: 425 }],
      photos: [
        { fileId: 'f1', mimeType: 'image/png' },
        { fileId: 'f2', mimeType: 'image/jpeg' },
      ],
      createdAt: 5_000,
      updatedAt: 5_000,
      deleted: false,
    });
  });
});

describe('applyProductEdit', () => {
  it('keeps identity and creation time but bumps updatedAt', () => {
    const edited = applyProductEdit(product(), input({ name: 'Almond croissant' }), 9_000);

    expect(edited.id).toBe('p1');
    expect(edited.createdAt).toBe(100);
    expect(edited.updatedAt).toBe(9_000);
    expect(edited.name).toBe('Almond croissant');
  });
});

describe('minimum quantities and display order', () => {
  it('defaults to 50 units and preserves a custom minimum when editing', () => {
    const created = createProduct(input({ category: 'doces' }), 'p2', 100);
    expect(created.minimumQuantity).toBe(50);
    const edited = applyProductEdit(created, input({ category: 'doces', minimumQuantity: 75 }), 200);
    expect(edited.minimumQuantity).toBe(75);
    expect(applyProductEdit(edited, input({ category: 'bolos' }), 300).minimumQuantity).toBeUndefined();
    expect(validateProductInput(input({ category: 'doces', minimumQuantity: 0 }))).toMatch(/quantidade/i);
  });

  it('orders visible products without altering tombstones or the canonical ID order', () => {
    const a = product({ id: 'a' });
    const b = product({ id: 'b' });
    const deleted = product({ id: 'old', deleted: true });
    const next = moveProduct(normalizeDocument([a, b, deleted]), 'b', 0, 200);
    expect(next.products.map((item) => item.id)).toEqual(['a', 'b', 'old']);
    expect(visibleProducts(parseDocument(JSON.stringify(next))).map((item) => item.id)).toEqual(['b', 'a']);
    expect(next.products[2]).toEqual(deleted);
    expect(next.products[0].updatedAt).toBe(200);
  });

  it('moves a product across several positions without swapping intervening products', () => {
    const doc = normalizeDocument(['a', 'b', 'c', 'd'].map((id) => product({ id })));
    expect(visibleProducts(moveProduct(doc, 'a', 3, 200)).map((item) => item.id)).toEqual(['b', 'c', 'd', 'a']);
  });
});

describe('tombstone', () => {
  it('marks a product deleted without dropping it', () => {
    expect(tombstone(product(), 7_000)).toMatchObject({ deleted: true, updatedAt: 7_000 });
  });
});
