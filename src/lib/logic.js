export function calculateCommission(bankOrigin, bankDestination) {
  if (!bankOrigin || !bankDestination) return 0;
  return bankOrigin !== bankDestination ? 0.4 : 0;
}

export function isCardExpired(expirationDate) {
  if (!expirationDate || typeof expirationDate !== 'string') return true;

  const [month, year] = expirationDate.split('/');
  if (!month || !year) return true;

  const monthNum = Number.parseInt(month, 10);
  const yearNum = Number.parseInt(year, 10);

  if (Number.isNaN(monthNum) || Number.isNaN(yearNum)) return true;
  if (monthNum < 1 || monthNum > 12) return true;

  const now = new Date();
  const expiresAt = new Date(2000 + yearNum, monthNum, 0, 23, 59, 59);
  return now > expiresAt;
}

export function maskCardNumber(cardNumber) {
  if (!cardNumber) return '**** **** **** ****';
  const clean = String(cardNumber).replace(/\s+/g, '');
  return `**** **** **** ${clean.slice(-4)}`;
}

export function serializeDocument(document) {
  if (!document) return null;
  const clone = { ...document };
  if (clone._id) clone._id = String(clone._id);
  return clone;
}

export function serializeTarjeta(document) {
  const serialized = serializeDocument(document);
  if (!serialized) return null;
  if (serialized.numero_tarjeta) {
    serialized.numero_tarjeta = maskCardNumber(serialized.numero_tarjeta);
  }
  return serialized;
}

export function parsePaginationParams(query = {}) {
  let page = 1;
  if (query.page !== undefined) {
    const parsed = Number(query.page);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return { error: 'El parámetro page debe ser un número entero mayor o igual a 1.' };
    }
    page = parsed;
  }

  let limit = 6;
  if (query.limit !== undefined) {
    const parsed = Number(query.limit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      return { error: 'El parámetro limit debe ser un número entero entre 1 y 100.' };
    }
    limit = parsed;
  }

  return { page, limit };
}
