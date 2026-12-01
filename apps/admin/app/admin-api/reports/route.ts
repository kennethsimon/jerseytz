import { unstable_rethrow } from 'next/navigation';
import { isAdminPreviewEnabled } from '@jerseytz/config';
import { requireAdminPreview } from '../../../lib/access';
import { authorizeStaffApi, isSameOriginRequest } from '../../../lib/api-guard';
import { buildFullAnalyticsReport } from '../../../lib/analytics/engine';
import {
  ANALYTICS_TIMEZONE,
  dateRangePresets,
  parseAnalyticsFilters,
  type DateRangePreset,
} from '../../../lib/analytics/metrics';
import {
  deleteCustomReportRecord,
  duplicateCustomReportRecord,
  executeCustomReport,
  generatePredefinedReport,
  PREDEFINED_REPORTS,
  ReportError,
  saveCustomReportRecord,
  serializeFormulaSafeCsv,
} from '../../../lib/analytics/reports';
import { localReportsRepository } from '../../../lib/analytics/repository';
import { readAdminAnalyticsDataset } from '../../../lib/analytics/server';
import { catalogueDirectory } from '../../../lib/catalogue/repository';
import { resolveActiveStaffContext } from '../../../lib/settings/server';

export async function GET(request: Request) {
  if (!isAdminPreviewEnabled()) {
    return new Response('Not Found', { status: 404 });
  }
  const url = new URL(request.url);
  const queryObj = Object.fromEntries(url.searchParams.entries());
  const filters = parseAnalyticsFilters(queryObj);

  const exportMode = url.searchParams.get('export');
  const reportId = url.searchParams.get('reportId')?.trim() ?? '';

  const staffCtx = await resolveActiveStaffContext();

  if (exportMode === 'csv') {
    if (!staffCtx.permissionsSet.has('reports.export') && !staffCtx.permissionsSet.has('data.export')) {
      return Response.json({ error: 'Insufficient permission: reports.export required.' }, { status: 403 });
    }
    const preDef = PREDEFINED_REPORTS.find(r => r.id === reportId);
    if (preDef?.sensitive) {
      if (preDef.category === 'customers') {
        if (!staffCtx.permissionsSet.has('analytics.view_customer_data') && !staffCtx.permissionsSet.has('customers.export')) {
          return Response.json({ error: 'Insufficient permission to export sensitive customer spending report.' }, { status: 403 });
        }
      } else if (!staffCtx.permissionsSet.has('analytics.view_financials') && !staffCtx.permissionsSet.has('analytics.view_profit')) {
        return Response.json({ error: 'Insufficient permission to export restricted financial report.' }, { status: 403 });
      }
    } else {
      requireAdminPreview('reports:read');
    }

    const dataset = await readAdminAnalyticsDataset('reports:read');
    let generated;
    if (preDef) {
      generated = generatePredefinedReport(preDef.id, dataset, filters);
    } else {
      const saved = dataset.reportsState.savedReports.find(r => r.id === reportId);
      if (!saved) {
        return Response.json({ error: 'Report not found for export.' }, { status: 404 });
      }
      if (saved.dataSource === 'customers') requireAdminPreview('customers:analytics');
      if (saved.dataSource === 'payments' || saved.dataSource === 'refunds' || saved.dataSource === 'inventory') {
        requireAdminPreview('finance:read');
      }
      generated = executeCustomReport(saved, dataset, new Date().toISOString(), filters);
    }

    const csvBody = serializeFormulaSafeCsv(generated.columns, generated.rows);
    const bom = dataset.reportsState.settings.csvIncludeBom ? '\uFEFF' : '';
    const safeFilename = `${generated.id}-${filters.preset}-${new Date().toISOString().slice(0, 10)}.csv`.replace(/[^a-zA-Z0-9._-]/g, '-');

    // Record last generated timestamp non-blockingly when possible
    const dir = catalogueDirectory(process.cwd());
    const repo = localReportsRepository(dir);
    await repo.mutate(dataset.reportsState.revision, st => {
      const next = structuredClone(st);
      next.lastGeneratedAt[reportId] = new Date().toISOString();
      return { state: next };
    }).catch(() => undefined);

    return new Response(`${bom}${csvBody}`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (exportMode === 'analytics-csv') {
    if (!staffCtx.permissionsSet.has('reports.export') && !staffCtx.permissionsSet.has('data.export')) {
      return Response.json({ error: 'Insufficient permission: reports.export required.' }, { status: 403 });
    }
    const scope = url.searchParams.get('scope') ?? 'sales';
    if (scope === 'finance' || scope === 'payments' || scope === 'inventory') {
      if (!staffCtx.permissionsSet.has('analytics.view_financials') && !staffCtx.permissionsSet.has('inventory.view_cost')) {
        return Response.json({ error: 'Insufficient permission to export financial/valuation analytics.' }, { status: 403 });
      }
    } else if (scope === 'customers') {
      if (!staffCtx.permissionsSet.has('analytics.view_customer_data') && !staffCtx.permissionsSet.has('customers.export')) {
        return Response.json({ error: 'Insufficient permission to export customer analytics.' }, { status: 403 });
      }
    } else {
      requireAdminPreview('analytics:read');
    }

    const dataset = await readAdminAnalyticsDataset('analytics:read');
    const report = buildFullAnalyticsReport(dataset, filters, {
      slowMovingDays: dataset.reportsState.settings.slowMovingDays,
    });
    const bom = dataset.reportsState.settings.csvIncludeBom ? '\uFEFF' : '';

    let columns: { key: string; label: string }[];
    let rows: Record<string, string | number | null>[];

    if (scope === 'products') {
      columns = [
        { key: 'name', label: 'Product' },
        { key: 'teamName', label: 'Team' },
        { key: 'season', label: 'Season' },
        { key: 'edition', label: 'Edition' },
        { key: 'unitsSold', label: 'Units sold' },
        { key: 'netSales', label: 'Net sales (TZS)' },
        { key: 'knownGrossProfit', label: 'Known gross profit (TZS)' },
        { key: 'returnRate', label: 'Return rate (%)' },
        { key: 'availableStock', label: 'Available stock' },
      ];
      rows = report.products.rows.map(r => ({
        name: r.name,
        teamName: r.teamName,
        season: r.season,
        edition: r.edition,
        unitsSold: r.unitsSold,
        netSales: r.netSales,
        knownGrossProfit: r.grossProfit,
        returnRate: Number(r.returnRate.toFixed(1)),
        availableStock: r.availableStock,
      }));
    } else if (scope === 'teams') {
      columns = [
        { key: 'type', label: 'Entity type' },
        { key: 'name', label: 'Team / League' },
        { key: 'leagueName', label: 'League / Country' },
        { key: 'unitsSold', label: 'Units sold' },
        { key: 'netSales', label: 'Net sales (TZS)' },
        { key: 'uniqueCustomers', label: 'Unique buyers' },
      ];
      rows = [
        ...report.football.clubs.map(c => ({
          type: 'Club',
          name: c.name,
          leagueName: c.leagueName,
          unitsSold: c.unitsSold,
          netSales: c.netSales,
          uniqueCustomers: c.customersCount,
        })),
        ...report.football.nationalTeams.map(t => ({
          type: 'National team',
          name: t.name,
          leagueName: t.country,
          unitsSold: t.unitsSold,
          netSales: t.netSales,
          uniqueCustomers: t.customersCount,
        })),
      ];
    } else if (scope === 'geography') {
      columns = [
        { key: 'region', label: 'Region' },
        { key: 'orders', label: 'Orders' },
        { key: 'units', label: 'Units sold' },
        { key: 'netSales', label: 'Net sales (TZS)' },
        { key: 'deliveryFees', label: 'Delivery charges (TZS)' },
        { key: 'deliveredOrders', label: 'Delivered orders' },
        { key: 'aov', label: 'Average order value (TZS)' },
      ];
      rows = report.geography.byRegion;
    } else {
      columns = [
        { key: 'period', label: 'Period' },
        { key: 'orders', label: 'Orders' },
        { key: 'units', label: 'Units sold' },
        { key: 'grossSales', label: 'Gross sales (TZS)' },
        { key: 'discounts', label: 'Discounts (TZS)' },
        { key: 'returns', label: 'Returns (TZS)' },
        { key: 'netSales', label: 'Net sales (TZS)' },
        { key: 'collectedPayments', label: 'Collected payments (TZS)' },
        { key: 'refunds', label: 'Completed refunds (TZS)' },
        { key: 'grossProfit', label: 'Known gross profit (TZS)' },
      ];
      rows = report.timeSeries.map(pt => ({
        period: pt.startYmd === pt.endYmd ? pt.startYmd : `${pt.startYmd} – ${pt.endYmd}`,
        orders: pt.orders,
        units: pt.units,
        grossSales: pt.grossSales,
        discounts: pt.discounts,
        returns: pt.returns,
        netSales: pt.netSales,
        collectedPayments: pt.collectedPayments,
        refunds: pt.refunds,
        grossProfit: pt.grossProfit,
      }));
    }

    const csvBody = serializeFormulaSafeCsv(columns, rows);
    const safeFilename = `jerseytz-${scope}-${filters.preset}-${new Date().toISOString().slice(0, 10)}.csv`.replace(/[^a-zA-Z0-9._-]/g, '-');
    return new Response(`${bom}${csvBody}`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  requireAdminPreview('reports:read');
  const dir = catalogueDirectory(process.cwd());
  const state = await localReportsRepository(dir).read();
  return Response.json(state);
}

export async function POST(request: Request) {
  if (!isAdminPreviewEnabled()) {
    return new Response('Not Found', { status: 404 });
  }
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  try {
    const raw = await request.text();
    if (raw.length > 128_000) return Response.json({ error: 'Payload too large.' }, { status: 413 });
    const body = JSON.parse(raw) as { action?: string; revision?: number; payload?: Record<string, unknown> };
    const guard = await authorizeStaffApi(['reports.create', 'analytics.read']);
    if (!guard.ok) return guard.response;

    const dir = catalogueDirectory(process.cwd());
    const repo = localReportsRepository(dir);
    const revision = Number(body.revision ?? 0);

    if (body.action === 'preview-custom') {
      const dataset = await readAdminAnalyticsDataset('reports:read');
      const filters = parseAnalyticsFilters((body.payload?.filters as Record<string, string>) ?? {});
      const preview = executeCustomReport(
        body.payload?.config as Parameters<typeof executeCustomReport>[0],
        dataset,
        new Date().toISOString(),
        filters,
      );
      return Response.json({ preview });
    }

    const result = await repo.mutate(revision, state => {
      switch (body.action) {
        case 'save-custom': {
          const saved = saveCustomReportRecord(state, body.payload as Parameters<typeof saveCustomReportRecord>[1]);
          return { state: saved.state, meta: { report: saved.report } };
        }
        case 'duplicate-custom': {
          const dup = duplicateCustomReportRecord(state, String(body.payload?.reportId ?? ''));
          return { state: dup.state, meta: { report: dup.report } };
        }
        case 'delete-custom': {
          return { state: deleteCustomReportRecord(state, String(body.payload?.reportId ?? '')) };
        }
        case 'record-generated': {
          const id = String(body.payload?.reportId ?? '').trim();
          if (!id) return { state };
          const next = structuredClone(state);
          next.lastGeneratedAt[id] = new Date().toISOString();
          return { state: next };
        }
        case 'save-settings': {
          const next = structuredClone(state);
          const slowDays = Number(body.payload?.slowMovingDays ?? next.settings.slowMovingDays);
          if (!Number.isFinite(slowDays) || slowDays < 7 || slowDays > 365) {
            throw new ReportError('Slow-moving threshold must be between 7 and 365 days.', 400);
          }
          const presetRaw = String(body.payload?.defaultDatePreset ?? next.settings.defaultDatePreset);
          const validPreset = dateRangePresets.some(([id]) => id === presetRaw)
            ? (presetRaw as DateRangePreset)
            : next.settings.defaultDatePreset;
          next.settings = {
            timezone: ANALYTICS_TIMEZONE,
            defaultDatePreset: validPreset,
            slowMovingDays: Math.round(slowDays),
            csvIncludeBom: Boolean(body.payload?.csvIncludeBom ?? next.settings.csvIncludeBom),
          };
          return { state: next };
        }
        default:
          throw new ReportError('Unsupported reports action.', 400);
      }
    });

    return Response.json(result);
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ReportError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to save report configuration.' }, { status: 500 });
  }
}
