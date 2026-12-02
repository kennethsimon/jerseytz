import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { RequestWithCorrelation } from '../../../common/middleware/request-correlation.middleware.js';
import { CurrentStaff, RequirePermissions } from '../../permissions/auth.decorators.js';
import type { ResolvedAuthenticatedStaff } from '../../sessions/staff-session.service.js';
import {
  AdminCatalogueQueryDto,
  BulkProductsOperationDto,
  CreateOrUpdateProductDto,
  PatchProductDto,
  PatchProductVariantDto,
  PreviewCollectionRulesDto,
  ProductCsvImportDto,
  ProductVariantInputDto,
  UpsertBrandDto,
  UpsertCollectionDto,
  UpsertLeagueDto,
  UpsertSeasonDto,
  UpsertTeamDto,
} from '../dto/catalogue.dto.js';
import { CollectionsService } from '../services/collections.service.js';
import { ProductsService } from '../services/products.service.js';
import { PublicCatalogueService } from '../services/public-catalogue.service.js';
import { TaxonomyService } from '../services/taxonomy.service.js';

@ApiTags('Admin Catalogue & Taxonomy')
@ApiCookieAuth('staffSessionCookie')
@Controller('admin')
export class AdminCatalogueController {
  constructor(
    @Inject(ProductsService) private readonly products: ProductsService,
    @Inject(TaxonomyService) private readonly taxonomy: TaxonomyService,
    @Inject(CollectionsService) private readonly collections: CollectionsService,
    @Inject(PublicCatalogueService) private readonly publicCatalogue: PublicCatalogueService,
  ) {}

  @Get('catalogue/workspace')
  @RequirePermissions('products.read')
  @ApiOperation({
    summary:
      'Hydrate administrative catalogue workspace (products, collections, teams, leagues, brands)',
  })
  async getWorkspace(@CurrentStaff() auth: ResolvedAuthenticatedStaff) {
    return this.products.getAdminCatalogueWorkspace(auth.staff);
  }

  @Get('overview/catalogue-inventory-metrics')
  @RequirePermissions('inventory.read')
  @ApiOperation({
    summary: 'Real PostgreSQL catalogue and inventory summary metrics for Administrative Overview',
  })
  async getOverviewMetrics(@CurrentStaff() auth: ResolvedAuthenticatedStaff) {
    return this.publicCatalogue.getAdminOverviewMetrics(auth.staff);
  }

  @Get('products')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'List administrative products with search, filters, and pagination' })
  async listProducts(
    @Query() query: AdminCatalogueQueryDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
  ) {
    return this.products.listProducts(query, auth.staff);
  }

  @Post('products')
  @RequirePermissions('products.create')
  @ApiOperation({ summary: 'Create a new product with variants, media, and personalization' })
  async createProduct(
    @Body() dto: CreateOrUpdateProductDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.createProduct(dto, auth.staff, req.correlationId, req.ip);
  }

  @Post('products/bulk')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products.update')
  @ApiOperation({
    summary:
      'Execute bulk product operation (publish, unpublish, archive, assign-collection, set-featured) with per-item outcomes',
  })
  async bulkProducts(
    @Body() dto: BulkProductsOperationDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.executeBulkOperation(dto, auth.staff, req.correlationId);
  }

  @Post('products/import/dry-run')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products.create', 'products.update')
  @ApiOperation({ summary: 'Validate CSV product import and return dry-run preview' })
  async dryRunImport(
    @Body() dto: ProductCsvImportDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.previewOrApplyCsvImport(
      dto.csvText,
      'dry-run',
      auth.staff,
      req.correlationId,
    );
  }

  @Post('products/import/apply')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products.create', 'products.update')
  @ApiOperation({ summary: 'Confirm and apply validated CSV product import (never imports stock)' })
  async applyImport(
    @Body() dto: ProductCsvImportDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.previewOrApplyCsvImport(
      dto.csvText,
      'apply',
      auth.staff,
      req.correlationId,
    );
  }

  @Get('products/export-csv')
  @RequirePermissions('products.read')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({
    summary:
      'Export products CSV protected against formula injection (includes cost only with products.view_cost)',
  })
  async exportProductsCsv(
    @Query() query: AdminCatalogueQueryDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
    @Res() res: Response,
  ) {
    const csv = await this.products.exportProductsCsv(query, auth.staff, req.correlationId);
    res.setHeader('Content-Disposition', 'attachment; filename="jerseytz-products.csv"');
    res.status(HttpStatus.OK).send(csv);
  }

  @Get('products/:id')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'Get administrative product detail' })
  async getProduct(@Param('id') id: string, @CurrentStaff() auth: ResolvedAuthenticatedStaff) {
    return this.products.getProduct(id, auth.staff);
  }

  @Patch('products/:id')
  @RequirePermissions('products.update')
  @ApiOperation({
    summary: 'Update product metadata, pricing, variants, media, or personalization',
  })
  async updateProduct(
    @Param('id') id: string,
    @Body() dto: PatchProductDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.updateProduct(id, dto, auth.staff, req.correlationId, req.ip);
  }

  @Delete('products/:id')
  @RequirePermissions('products.delete')
  @ApiOperation({ summary: 'Delete an unused draft product without inventory history' })
  async deleteProduct(
    @Param('id') id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.deleteDraftProduct(id, auth.staff, req.correlationId);
  }

  @Post('products/:id/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products.update')
  @ApiOperation({ summary: 'Validate publication readiness and publish product to storefront' })
  async publishProduct(
    @Param('id') id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.publishProduct(id, auth.staff, req.correlationId);
  }

  @Post('products/:id/unpublish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products.update')
  @ApiOperation({ summary: 'Transition active product back to draft' })
  async unpublishProduct(
    @Param('id') id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.unpublishProduct(id, auth.staff, req.correlationId);
  }

  @Post('products/:id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products.archive')
  @ApiOperation({ summary: 'Archive product while preserving historical records' })
  async archiveProduct(
    @Param('id') id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.archiveProduct(id, auth.staff, req.correlationId);
  }

  @Post('products/:id/duplicate')
  @RequirePermissions('products.create')
  @ApiOperation({ summary: 'Duplicate product as a new draft with unique slug and SKUs' })
  async duplicateProduct(
    @Param('id') id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.duplicateProduct(id, auth.staff, req.correlationId);
  }

  @Get('products/:id/variants')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'List variants for a product' })
  async listVariants(@Param('id') id: string, @CurrentStaff() auth: ResolvedAuthenticatedStaff) {
    return this.products.listProductVariants(id, auth.staff);
  }

  @Post('products/:id/variants')
  @RequirePermissions('products.update')
  @ApiOperation({ summary: 'Add a new size/edition variant to a product' })
  async createVariant(
    @Param('id') id: string,
    @Body() dto: ProductVariantInputDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.createProductVariant(id, dto, auth.staff, req.correlationId);
  }

  @Patch('products/:id/variants/:variantId')
  @RequirePermissions('products.update')
  @ApiOperation({ summary: 'Update a product variant' })
  async updateVariant(
    @Param('id') id: string,
    @Param('variantId') variantId: string,
    @Body() dto: PatchProductVariantDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.products.updateProductVariant(id, variantId, dto, auth.staff, req.correlationId);
  }

  @Get('teams')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'List clubs and national teams' })
  async listTeams(@Query() query: AdminCatalogueQueryDto) {
    return this.taxonomy.listTeams(query);
  }

  @Get('teams/:id')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'Get team detail' })
  async getTeam(@Param('id') id: string) {
    return this.taxonomy.getTeam(id);
  }

  @Post('teams')
  @RequirePermissions('teams.manage')
  @ApiOperation({ summary: 'Create a football club or national team' })
  async createTeam(
    @Body() dto: UpsertTeamDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.createTeam(dto, auth.staff, req.correlationId);
  }

  @Patch('teams/:id')
  @RequirePermissions('teams.manage')
  @ApiOperation({ summary: 'Update a team and its competition memberships' })
  async updateTeam(
    @Param('id') id: string,
    @Body() dto: Partial<UpsertTeamDto>,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.updateTeam(id, dto, auth.staff, req.correlationId);
  }

  @Delete('teams/:id')
  @RequirePermissions('teams.manage')
  @ApiOperation({ summary: 'Delete an unreferenced team' })
  async deleteTeam(
    @Param('id') id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.deleteTeam(id, auth.staff, req.correlationId);
  }

  @Get('leagues')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'List leagues and competitions' })
  async listLeagues(@Query() query: AdminCatalogueQueryDto) {
    return this.taxonomy.listLeagues(query);
  }

  @Get('leagues/:id')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'Get league detail' })
  async getLeague(@Param('id') id: string) {
    return this.taxonomy.getLeague(id);
  }

  @Post('leagues')
  @RequirePermissions('leagues.manage')
  @ApiOperation({ summary: 'Create a league or competition' })
  async createLeague(
    @Body() dto: UpsertLeagueDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.createLeague(dto, auth.staff, req.correlationId);
  }

  @Patch('leagues/:id')
  @RequirePermissions('leagues.manage')
  @ApiOperation({ summary: 'Update a league' })
  async updateLeague(
    @Param('id') id: string,
    @Body() dto: Partial<UpsertLeagueDto>,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.updateLeague(id, dto, auth.staff, req.correlationId);
  }

  @Delete('leagues/:id')
  @RequirePermissions('leagues.manage')
  @ApiOperation({ summary: 'Delete an unreferenced league' })
  async deleteLeague(
    @Param('id') id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.deleteLeague(id, auth.staff, req.correlationId);
  }

  @Get('brands')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'List kit brands' })
  async listBrands(@Query() query: AdminCatalogueQueryDto) {
    return this.taxonomy.listBrands(query);
  }

  @Get('brands/:id')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'Get brand detail' })
  async getBrand(@Param('id') id: string) {
    return this.taxonomy.getBrand(id);
  }

  @Post('brands')
  @RequirePermissions('brands.manage')
  @ApiOperation({ summary: 'Create a kit brand' })
  async createBrand(
    @Body() dto: UpsertBrandDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.createBrand(dto, auth.staff, req.correlationId);
  }

  @Patch('brands/:id')
  @RequirePermissions('brands.manage')
  @ApiOperation({ summary: 'Update a brand' })
  async updateBrand(
    @Param('id') id: string,
    @Body() dto: Partial<UpsertBrandDto>,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.updateBrand(id, dto, auth.staff, req.correlationId);
  }

  @Delete('brands/:id')
  @RequirePermissions('brands.manage')
  @ApiOperation({ summary: 'Delete an unreferenced brand' })
  async deleteBrand(
    @Param('id') id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.deleteBrand(id, auth.staff, req.correlationId);
  }

  @Get('seasons')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'List normalized seasons and retro eras' })
  async listSeasons() {
    return this.taxonomy.listSeasons();
  }

  @Post('seasons')
  @RequirePermissions('products.update')
  @ApiOperation({ summary: 'Create or update a season label' })
  async upsertSeason(
    @Body() dto: UpsertSeasonDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.taxonomy.upsertSeason(dto, auth.staff, req.correlationId);
  }

  @Get('collections')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'List manual and automated collections' })
  async listCollections(@Query() query: AdminCatalogueQueryDto) {
    return this.collections.listCollections(query);
  }

  @Post('collections/preview-rules')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'Preview automated collection rules using authoritative evaluator' })
  async previewCollectionRules(@Body() dto: PreviewCollectionRulesDto) {
    return this.collections.previewRules(dto);
  }

  @Get('collections/:id')
  @RequirePermissions('products.read')
  @ApiOperation({ summary: 'Get collection detail' })
  async getCollection(@Param('id') id: string) {
    return this.collections.getCollection(id);
  }

  @Post('collections')
  @RequirePermissions('collections.manage')
  @ApiOperation({ summary: 'Create a manual or automated collection' })
  async createCollection(
    @Body() dto: UpsertCollectionDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.collections.createCollection(dto, auth.staff, req.correlationId);
  }

  @Patch('collections/:id')
  @RequirePermissions('collections.manage')
  @ApiOperation({ summary: 'Update a collection' })
  async updateCollection(
    @Param('id') id: string,
    @Body() dto: Partial<UpsertCollectionDto>,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.collections.updateCollection(id, dto, auth.staff, req.correlationId);
  }

  @Delete('collections/:id')
  @RequirePermissions('collections.manage')
  @ApiOperation({ summary: 'Delete a collection' })
  async deleteCollection(
    @Param('id') id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.collections.deleteCollection(id, auth.staff, req.correlationId);
  }
}
