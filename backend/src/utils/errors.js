/** Error HTTP yang aman dikirim ke client (tanpa stack trace). */
export class HttpError extends Error {
  constructor(statusCode, message, { code = 'ERROR', details = null } = {}) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, options) => new HttpError(400, message, { code: 'BAD_REQUEST', ...options });
export const unauthorized = (message = 'Sesi tidak valid atau sudah berakhir') =>
  new HttpError(401, message, { code: 'UNAUTHORIZED' });
export const forbidden = (message = 'Akses ditolak') => new HttpError(403, message, { code: 'FORBIDDEN' });
export const notFound = (message = 'Data tidak ditemukan') => new HttpError(404, message, { code: 'NOT_FOUND' });
export const conflict = (message, options) => new HttpError(409, message, { code: 'CONFLICT', ...options });
export const payloadTooLarge = (message) => new HttpError(413, message, { code: 'PAYLOAD_TOO_LARGE' });
export const serviceUnavailable = (message) => new HttpError(503, message, { code: 'SERVICE_UNAVAILABLE' });
