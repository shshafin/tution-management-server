import { Request, Response } from 'express';
import httpStatus from 'http-status';
import catchAsync from '../../shared/catchAsync';
import sendResponse from '../../shared/sendResponse';
import { GeoService } from './geo.service';

const num = (v: unknown) => {
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const str = (v: unknown) =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;

const autocomplete = catchAsync(async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const limit =
    typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;

  const filters = {
    districtLng: num(req.query.districtLng),
    districtLat: num(req.query.districtLat),
    districtNameEn: str(req.query.districtNameEn),
    districtNameBn: str(req.query.districtNameBn),
    upazilaNameEn: str(req.query.upazilaNameEn),
    upazilaNameBn: str(req.query.upazilaNameBn),
    radiusKm: num(req.query.radiusKm),
  };

  const result = GeoService.autocompleteFromDB(q, limit, filters);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message:
      result.length > 0
        ? 'Location suggestions found'
        : 'No matching locations found',
    data: result,
  });
});

const resolveUpazila = catchAsync(async (req: Request, res: Response) => {
  const lng = num(req.query.lng);
  const lat = num(req.query.lat);
  if (lng === undefined || lat === undefined) {
    sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: 'lng and lat are required',
      data: null,
    });
    return;
  }

  let candidates: Array<{ id: string; nameEn: string; nameBn: string }> = [];
  const raw = typeof req.query.candidates === 'string' ? req.query.candidates : '';
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        candidates = parsed
          .map((c: any) => ({
            id: String(c?.id || ''),
            nameEn: String(c?.nameEn || c?.name || ''),
            nameBn: String(c?.nameBn || c?.bn_name || ''),
          }))
          .filter((c) => c.id && (c.nameEn || c.nameBn));
      }
    } catch {
      candidates = [];
    }
  }

  const result = GeoService.resolveNearestUpazila(lng, lat, candidates);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: result ? 'Nearest upazila resolved' : 'No upazila match found',
    data: result,
  });
});

export const GeoController = {
  autocomplete,
  resolveUpazila,
};
