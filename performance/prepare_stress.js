import dotenv from 'dotenv';

dotenv.config({ path: '.env.test', override: true });
dotenv.config();

process.env.DB_NAME = process.env.DB_NAME || 'deuna_test_db';

const { closeDatabase, getCollections, seedDatabase } = await import('../src/db/index.js');

try {
  const result = await seedDatabase();
  const { cuentas } = await getCollections();

  await cuentas.updateOne(
    { numero_cuenta: '0991234567' },
    { $set: { saldo: 500.0, estado_cuenta: 'ACTIVA', banco: 'Banco Pichincha' } }
  );
  await cuentas.updateOne(
    { numero_cuenta: '0987654321' },
    { $set: { saldo: 1200.5, estado_cuenta: 'ACTIVA', banco: 'Banco Guayaquil' } }
  );

  console.log(`[stress:prepare] ${result.message} en ${process.env.DB_NAME}`);
} catch (error) {
  console.error('[stress:prepare] Error preparando base de datos:', error.message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
