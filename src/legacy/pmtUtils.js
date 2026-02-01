/**
 * Legacy payment utilities
 *
 * WARNING: This file is NOT TypeScript!
 * Kept in JS for compatibility with old build scripts.
 * See JIRA-4530 for migration plan.
 *
 * @deprecated Migrate to TypeScript utilities in src/utils/
 */

// TODO: convert to TypeScript (JIRA-4530)
// TODO: add proper type definitions (JIRA-4531)
// TODO: remove after Q2 2024 (JIRA-4532)

const LEGACY_STATUS_MAP = {
  'P': 'PENDING',
  'R': 'PROCESSING',  // R = Running in old system
  'C': 'COMPLETED',
  'F': 'FAILED',
  'X': 'CANCELLED',
};

const OLD_METHOD_CODES = {
  '01': 'BANK_TRANSFER',
  '02': 'CREDIT_CARD',
  '03': 'DIRECT_DEBIT',
  '99': 'UNKNOWN',  // Legacy fallback
};

/**
 * Convert legacy single-char status to new status
 * @deprecated Use PaymentStatus enum directly
 */
function mapLegacyStatus(legacyStatus) {
  return LEGACY_STATUS_MAP[legacyStatus] || 'PENDING';
}

/**
 * Convert legacy method code to new method
 * @deprecated Use PaymentMethod enum directly
 */
function mapLegacyMethod(methodCode) {
  return OLD_METHOD_CODES[methodCode] || 'BANK_TRANSFER';
}

/**
 * Parse legacy payment reference
 * Old format: KRUK-YYYYMMDD-NNNNNN-XX
 * New format: REF-timestamp
 *
 * @deprecated References are now auto-generated
 */
function parseLegacyReference(ref) {
  if (!ref || typeof ref !== 'string') {
    return null;
  }

  const parts = ref.split('-');
  if (parts.length !== 4 || parts[0] !== 'KRUK') {
    return null;
  }

  return {
    prefix: parts[0],
    date: parts[1],
    sequence: parts[2],
    checksum: parts[3],
  };
}

/**
 * Validate Polish bank account number (NRB)
 * Used by legacy direct debit integration
 *
 * @deprecated Use new validation in PaymentValidationRules
 */
function validateNRB(accountNumber) {
  // Remove spaces and dashes
  var cleaned = accountNumber.replace(/[\s-]/g, '');

  // Polish NRB should be 26 digits
  if (!/^\d{26}$/.test(cleaned)) {
    return false;
  }

  // TODO: implement full checksum validation (JIRA-4533)
  // For now just check length
  return true;
}

/**
 * Format amount for legacy reports
 * Legacy system expects: "1 234,56 PLN"
 * New system uses: 1234.56
 *
 * @deprecated Use Intl.NumberFormat instead
 */
function formatAmountLegacy(amount, currency) {
  if (typeof amount !== 'number') {
    amount = parseFloat(amount) || 0;
  }

  var formatted = amount.toFixed(2)
    .replace('.', ',')
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

  return formatted + ' ' + (currency || 'PLN');
}

/**
 * Parse legacy amount format
 * @deprecated
 */
function parseAmountLegacy(amountStr) {
  if (typeof amountStr !== 'string') {
    return amountStr;
  }

  // Remove currency and spaces
  var cleaned = amountStr.replace(/[A-Z\s]/g, '').replace(',', '.');
  return parseFloat(cleaned) || 0;
}

/**
 * Generate legacy-compatible payment ID
 * Format: PMT-YYYYMMDD-HHMMSS-RANDOM
 *
 * @deprecated Use UUID in new system
 */
function generateLegacyPaymentId() {
  var now = new Date();
  var date = now.toISOString().slice(0, 10).replace(/-/g, '');
  var time = now.toISOString().slice(11, 19).replace(/:/g, '');
  var random = Math.random().toString(36).substr(2, 6).toUpperCase();

  return 'PMT-' + date + '-' + time + '-' + random;
}

/**
 * Check if payment is from legacy system
 * Legacy payments have IDs starting with LPAY- or PMT-
 */
function isLegacyPayment(paymentId) {
  return paymentId && (
    paymentId.startsWith('LPAY-') ||
    paymentId.startsWith('PMT-')
  );
}

/**
 * Convert date to legacy format (DD.MM.YYYY)
 * @deprecated Use ISO format
 */
function toLegacyDateFormat(date) {
  if (!date) return '';
  if (typeof date === 'string') {
    date = new Date(date);
  }

  var day = String(date.getDate()).padStart(2, '0');
  var month = String(date.getMonth() + 1).padStart(2, '0');
  var year = date.getFullYear();

  return day + '.' + month + '.' + year;
}

/**
 * Parse legacy date format
 * @deprecated
 */
function fromLegacyDateFormat(dateStr) {
  if (!dateStr) return null;

  var parts = dateStr.split('.');
  if (parts.length !== 3) return null;

  return new Date(parts[2], parts[1] - 1, parts[0]);
}

// CommonJS exports for legacy Node.js scripts
// TODO: Convert to ES modules (JIRA-4534)
module.exports = {
  mapLegacyStatus: mapLegacyStatus,
  mapLegacyMethod: mapLegacyMethod,
  parseLegacyReference: parseLegacyReference,
  validateNRB: validateNRB,
  formatAmountLegacy: formatAmountLegacy,
  parseAmountLegacy: parseAmountLegacy,
  generateLegacyPaymentId: generateLegacyPaymentId,
  isLegacyPayment: isLegacyPayment,
  toLegacyDateFormat: toLegacyDateFormat,
  fromLegacyDateFormat: fromLegacyDateFormat,
  // Legacy constants
  LEGACY_STATUS_MAP: LEGACY_STATUS_MAP,
  OLD_METHOD_CODES: OLD_METHOD_CODES,
};
