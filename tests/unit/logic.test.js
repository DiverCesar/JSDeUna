import { describe, expect, test } from '@jest/globals';
import { ObjectId } from 'mongodb';
import {
  calculateCommission,
  isCardExpired,
  maskCardNumber,
  parsePaginationParams,
  serializeDocument,
  serializeTarjeta
} from '../../src/lib/logic.js';
import { buildClienteQuery, validateClienteData } from '../../src/services/clienteService.js';
import { buildTarjetaQuery, validateTarjetaData } from '../../src/services/tarjetaService.js';
import { buildTransaccionQuery } from '../../src/services/transaccionService.js';

describe('logic helpers', () => {
  describe('calculateCommission', () => {
    test('charges 0.40 when banks differ', () => {
      expect(calculateCommission('Banco Pichincha', 'Banco Guayaquil')).toBe(0.4);
    });

    test('charges 0 when banks match', () => {
      expect(calculateCommission('Banco Pichincha', 'Banco Pichincha')).toBe(0);
    });

    test('charges 0 when either bank is missing', () => {
      expect(calculateCommission('', 'Banco Pichincha')).toBe(0);
      expect(calculateCommission('Banco Pichincha', null)).toBe(0);
      expect(calculateCommission(undefined, undefined)).toBe(0);
    });
  });

  describe('isCardExpired', () => {
    test('detects expired and future MM/AA dates', () => {
      expect(isCardExpired('01/20')).toBe(true);
      expect(isCardExpired('12/35')).toBe(false);
    });

    test('treats invalid or missing formats as expired', () => {
      expect(isCardExpired(null)).toBe(true);
      expect(isCardExpired(1234)).toBe(true);
      expect(isCardExpired('1228')).toBe(true);
      expect(isCardExpired('aa/bb')).toBe(true);
      expect(isCardExpired('00/30')).toBe(true);
      expect(isCardExpired('13/30')).toBe(true);
    });
  });

  describe('serializeDocument', () => {
    test('returns null for falsy input', () => {
      expect(serializeDocument(null)).toBeNull();
      expect(serializeDocument(undefined)).toBeNull();
    });

    test('converts ObjectId _id to string without mutating original', () => {
      const objectId = new ObjectId();
      const raw = { _id: objectId, nombre: 'Ana' };
      const serialized = serializeDocument(raw);

      expect(serialized._id).toBe(String(objectId));
      expect(raw._id).toBe(objectId);
    });

    test('returns clone when _id is absent', () => {
      const serialized = serializeDocument({ id: 10, alias: 'test' });
      expect(serialized).toEqual({ id: 10, alias: 'test' });
    });
  });

  describe('maskCardNumber and serializeTarjeta', () => {
    test('masks card numbers leaving only the last 4 digits', () => {
      expect(maskCardNumber('4111222233334444')).toBe('**** **** **** 4444');
      expect(maskCardNumber('4111 2222 3333 4444')).toBe('**** **** **** 4444');
      expect(maskCardNumber('')).toBe('**** **** **** ****');
      expect(maskCardNumber(null)).toBe('**** **** **** ****');
    });

    test('serializeTarjeta masks numero_tarjeta without mutating original and handles falsy/absent card', () => {
      expect(serializeTarjeta(null)).toBeNull();
      const raw = { _id: new ObjectId(), id: 1, numero_tarjeta: '4222333344445555', banco: 'Produbanco' };
      const serialized = serializeTarjeta(raw);
      expect(serialized.numero_tarjeta).toBe('**** **** **** 5555');
      expect(raw.numero_tarjeta).toBe('4222333344445555');
      expect(serializeTarjeta({ id: 2, banco: 'Produbanco' })).toEqual({ id: 2, banco: 'Produbanco' });
    });
  });

  describe('parsePaginationParams', () => {
    test('applies defaults and accepts valid integer ranges', () => {
      expect(parsePaginationParams()).toEqual({ page: 1, limit: 6 });
      expect(parsePaginationParams({ page: '2', limit: '25' })).toEqual({ page: 2, limit: 25 });
    });

    test('rejects invalid page and limit values', () => {
      expect(parsePaginationParams({ page: '0' }).error).toMatch(/page/i);
      expect(parsePaginationParams({ page: '1.5' }).error).toMatch(/page/i);
      expect(parsePaginationParams({ page: 'abc' }).error).toMatch(/page/i);
      expect(parsePaginationParams({ limit: '0' }).error).toMatch(/limit/i);
      expect(parsePaginationParams({ limit: '101' }).error).toMatch(/limit/i);
      expect(parsePaginationParams({ limit: 'xyz' }).error).toMatch(/limit/i);
    });
  });
});

describe('service validators and query builders', () => {
  test('validateClienteData checks create and update rules', () => {
    expect(validateClienteData()).toHaveLength(3);
    expect(validateClienteData({ nombre: 'Lu', email: 'invalido', telefono: '0812345678' })).toHaveLength(3);
    expect(validateClienteData({ email: 'a@b' }, true)).toHaveLength(1);
    expect(validateClienteData({ email: 'a@b.' }, true)).toHaveLength(1);
    expect(validateClienteData({ email: 'a@.com' }, true)).toHaveLength(1);
    expect(validateClienteData({ email: 123 }, true)).toHaveLength(1);
    expect(validateClienteData({ nombre: 'Ana Maria', email: 'ana@dominio.com', telefono: '0991122334' })).toEqual([]);
  });

  test('buildClienteQuery resolves numeric id, ObjectId, email, telefono and empty inputs', () => {
    const oid = new ObjectId().toString();
    expect(buildClienteQuery(null)).toBeNull();
    expect(buildClienteQuery('   ')).toBeNull();
    expect(buildClienteQuery('42')).toEqual({ id: 42 });
    expect(buildClienteQuery(oid)).toEqual({ _id: new ObjectId(oid) });
    expect(buildClienteQuery('USER@MAIL.COM')).toEqual({ email: 'user@mail.com' });
    expect(buildClienteQuery('0991234567')).toEqual({ id: 991234567 });
    expect(buildClienteQuery('tel-custom')).toEqual({ telefono: 'tel-custom' });
  });

  test('validateTarjetaData checks create and update rules', () => {
    expect(validateTarjetaData()).toHaveLength(4);
    expect(validateTarjetaData({
      cliente_id: 0,
      numero_tarjeta: '1234',
      banco: 'A',
      fecha_expiracion: '13/28'
    })).toHaveLength(4);
    expect(validateTarjetaData({ banco: 'Banco Guayaquil' }, true)).toEqual([]);
    expect(validateTarjetaData({ fecha_expiracion: null }, true)).toHaveLength(1);
  });

  test('buildTarjetaQuery resolves ObjectId, 16-digit card, numeric id and fallback string', () => {
    const oid = new ObjectId().toString();
    expect(buildTarjetaQuery(null)).toBeNull();
    expect(buildTarjetaQuery('')).toBeNull();
    expect(buildTarjetaQuery(oid)).toEqual({ _id: new ObjectId(oid) });
    expect(buildTarjetaQuery('4111222233334444')).toEqual({ numero_tarjeta: '4111222233334444' });
    expect(buildTarjetaQuery('15')).toEqual({ id: 15 });
    expect(buildTarjetaQuery('CARD-TEXT')).toEqual({ numero_tarjeta: 'CARD-TEXT' });
  });

  test('buildTransaccionQuery resolves ObjectId, numeric id and rejects invalid values', () => {
    const oid = new ObjectId().toString();
    expect(buildTransaccionQuery(null)).toBeNull();
    expect(buildTransaccionQuery('  ')).toBeNull();
    expect(buildTransaccionQuery(oid)).toEqual({ _id: new ObjectId(oid) });
    expect(buildTransaccionQuery('123')).toEqual({ id: 123 });
    expect(buildTransaccionQuery('no-valido')).toBeNull();
  });
});
