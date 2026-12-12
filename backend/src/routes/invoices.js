import { Router } from 'express';
import { z } from 'zod';
import { ethers } from 'ethers';
import { asyncHandler, HttpError } from '../errors.js';
import { requireAuth, isStaff } from '../auth.js';

const submission = z.object({
  invoiceNumber: z.string().trim().min(3).max(64),
  buyerName: z.string().trim().min(2).max(120),
  faceAmount: z.string().regex(/^\d+(?:\.\d{1,6})?$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  termDays: z.number().int().min(7).max(180),
});

// Includes the supplier wallet so separate suppliers can use the same invoice number.
export function invoiceFingerprint(supplier, buyerName, invoiceNumber) {
  return ethers.id(JSON.stringify([
    supplier.toLowerCase(), buyerName.trim().toLowerCase(), invoiceNumber.trim().toUpperCase(),
  ]));
}

export function invoiceRoutes({ db }) {
  const r = Router();
  r.post('/invoices', requireAuth, asyncHandler(async (req, res) => {
    const data = submission.parse(req.body);
    let face;
    try { face = ethers.parseUnits(data.faceAmount, 6); }
    catch { throw new HttpError(400, 'Invalid invoice face amount'); }
    if (face === 0n) throw new HttpError(400, 'Invoice face amount must be positive');
    const dueAt = Date.parse(`${data.dueDate}T00:00:00.000Z`);
    if (!Number.isFinite(dueAt) || new Date(dueAt).toISOString().slice(0, 10) !== data.dueDate ||
        dueAt < Date.now() + data.termDays * 86400_000 || dueAt > Date.now() + 180 * 86400_000) {
      throw new HttpError(400, 'Invoice due date must be within the next 180 days');
    }
    const invoiceHash = invoiceFingerprint(req.user.key, data.buyerName, data.invoiceNumber);
    const existing = await db('invoice_records').where({ invoice_hash: invoiceHash }).first();
    if (existing) {
      if (existing.supplier !== req.user.key || existing.face_amount !== face.toString() ||
          Number(existing.due_at) !== Math.floor(dueAt / 1000)) {
        throw new HttpError(409, 'Invoice reference already exists with different details');
      }
      return res.json({ invoiceHash, reused: true }); // retry after a cancelled wallet transaction
    }
    await db('invoice_records').insert({
      invoice_hash: invoiceHash, supplier: req.user.key, buyer_name: data.buyerName,
      invoice_number: data.invoiceNumber, face_amount: face.toString(),
      due_at: Math.floor(dueAt / 1000), created_at: Math.floor(Date.now() / 1000),
    });
    res.status(201).json({ invoiceHash });
  }));

  r.get('/invoices/:hash', requireAuth, asyncHandler(async (req, res) => {
    if (!ethers.isHexString(req.params.hash, 32)) throw new HttpError(400, 'Invalid invoice fingerprint');
    const row = await db('invoice_records').where({ invoice_hash: req.params.hash }).first();
    if (!row || (!isStaff(req.user) && row.supplier !== req.user.key)) throw new HttpError(404, 'Invoice not found');
    res.json({ invoiceHash: row.invoice_hash, supplier: row.supplier, buyerName: row.buyer_name,
      invoiceNumber: row.invoice_number, faceAmount: row.face_amount, dueAt: Number(row.due_at) });
  }));
  return r;
}
