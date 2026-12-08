'use strict';

class ApiError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function pagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawLimit = Number.parseInt(query.limit, 10) || 20;
  const limit = Math.min(200, Math.max(1, rawLimit));
  return { page, limit, offset: (page - 1) * limit };
}

function paged(items, total, page, limit, key) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    success: true,
    page,
    limit,
    total: Number(total),
    totalPages,
    count: items.length,
    [key]: items,
  };
}

function likeTerm(q) {
  return `%${String(q).replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
}

module.exports = { ApiError, asyncHandler, pagination, paged, likeTerm };
