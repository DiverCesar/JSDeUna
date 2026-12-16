import { afterEach, describe, expect, jest, test } from '@jest/globals';

function createMockCollection(initialCount = 0) {
  return {
    countDocuments: jest.fn(async () => initialCount),
    insertMany: jest.fn(async () => ({ acknowledged: true })),
    insertOne: jest.fn(async () => ({ acknowledged: true }))
  };
}

let mockCollections;
let mockConnect;
let mockClose;
let mockDbFn;
const mockInstances = [];

jest.unstable_mockModule('mongodb', () => ({
  MongoClient: jest.fn().mockImplementation((uri) => {
    const instance = {
      uri,
      connect: mockConnect,
      close: mockClose,
      db: mockDbFn
    };
    mockInstances.push(instance);
    return instance;
  })
}));

const dbModule = await import('../../src/db/index.js');

describe('src/db/index.js', () => {
  afterEach(async () => {
    if (mockClose) {
      await dbModule.closeDatabase();
    }
    mockInstances.length = 0;
  });

  function setupMockClient(counts = {}) {
    mockCollections = {
      clientes: createMockCollection(counts.clientes ?? 0),
      cuentas: createMockCollection(counts.cuentas ?? 0),
      tarjetas: createMockCollection(counts.tarjetas ?? 0),
      transacciones: createMockCollection(counts.transacciones ?? 0)
    };
    mockConnect = jest.fn(async () => {});
    mockClose = jest.fn(async () => {});
    mockDbFn = jest.fn((name) => ({
      name,
      collection: (colName) => mockCollections[colName]
    }));
  }

  test('connectToDatabase reuses existing connection and closeDatabase resets it', async () => {
    setupMockClient();

    const firstDb = await dbModule.connectToDatabase();
    const secondDb = await dbModule.connectToDatabase();

    expect(firstDb).toBe(secondDb);
    expect(mockConnect).toHaveBeenCalledTimes(1);

    await dbModule.closeDatabase();
    expect(mockClose).toHaveBeenCalledTimes(1);

    await dbModule.closeDatabase();
    expect(mockClose).toHaveBeenCalledTimes(1);

    await dbModule.connectToDatabase();
    expect(mockConnect).toHaveBeenCalledTimes(2);
  });

  test('getCollections returns all four domain collections', async () => {
    setupMockClient();

    const collections = await dbModule.getCollections();

    expect(collections.clientes).toBe(mockCollections.clientes);
    expect(collections.cuentas).toBe(mockCollections.cuentas);
    expect(collections.tarjetas).toBe(mockCollections.tarjetas);
    expect(collections.transacciones).toBe(mockCollections.transacciones);
  });

  test('seedDatabase inserts initial records when collections are empty', async () => {
    setupMockClient({ clientes: 0, cuentas: 0, tarjetas: 0, transacciones: 0 });

    const result = await dbModule.seedDatabase();

    expect(result).toEqual({ message: 'Database seeded successfully' });
    expect(mockCollections.clientes.insertMany).toHaveBeenCalledTimes(1);
    expect(mockCollections.cuentas.insertMany).toHaveBeenCalledTimes(1);
    expect(mockCollections.tarjetas.insertMany).toHaveBeenCalledTimes(1);
    expect(mockCollections.transacciones.insertOne).toHaveBeenCalledTimes(1);
  });

  test('seedDatabase skips insertion when collections already have documents', async () => {
    setupMockClient({ clientes: 5, cuentas: 5, tarjetas: 5, transacciones: 1 });

    const result = await dbModule.seedDatabase();

    expect(result).toEqual({ message: 'Database seeded successfully' });
    expect(mockCollections.clientes.insertMany).not.toHaveBeenCalled();
    expect(mockCollections.cuentas.insertMany).not.toHaveBeenCalled();
    expect(mockCollections.tarjetas.insertMany).not.toHaveBeenCalled();
    expect(mockCollections.transacciones.insertOne).not.toHaveBeenCalled();
  });
});
