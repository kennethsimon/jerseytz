import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../common/decorators/public.decorator.js';
import { PublicProductsQueryDto, PublicSearchQueryDto } from '../dto/catalogue.dto.js';
import { PublicCatalogueService } from '../services/public-catalogue.service.js';

@ApiTags('Public Catalogue')
@Controller('catalogue')
export class PublicCatalogueController {
  constructor(
    @Inject(PublicCatalogueService) private readonly publicCatalogue: PublicCatalogueService,
  ) {}

  @Get('storefront-bundle')
  @Public()
  @ApiOperation({
    summary:
      'Retrieve published storefront catalogue bundle (products, collections, leagues, brands, teams, redirects)',
  })
  async getStorefrontBundle() {
    return this.publicCatalogue.getStorefrontBundle();
  }

  @Get('products')
  @Public()
  @ApiOperation({
    summary: 'List published products with filtering, deterministic sorting, and pagination',
  })
  async listProducts(@Query() query: PublicProductsQueryDto) {
    return this.publicCatalogue.listPublicProducts(query);
  }

  @Get('products/:slug')
  @Public()
  @ApiOperation({
    summary:
      'Get published product detail by slug (or canonical redirect target if slug was aliased)',
  })
  async getProductBySlug(@Param('slug') slug: string) {
    return this.publicCatalogue.getPublicProductBySlug(slug);
  }

  @Get('teams')
  @Public()
  @ApiOperation({ summary: 'List active football clubs and national teams' })
  async listTeams() {
    return this.publicCatalogue.listPublicTeams();
  }

  @Get('teams/:slug')
  @Public()
  @ApiOperation({ summary: 'Get active football team detail and published jerseys' })
  async getTeam(@Param('slug') slug: string) {
    return this.publicCatalogue.getPublicTeamBySlug(slug);
  }

  @Get('leagues')
  @Public()
  @ApiOperation({ summary: 'List active football leagues and competitions' })
  async listLeagues() {
    return this.publicCatalogue.listPublicLeagues();
  }

  @Get('leagues/:slug')
  @Public()
  @ApiOperation({ summary: 'Get active league detail and published jerseys' })
  async getLeague(@Param('slug') slug: string) {
    return this.publicCatalogue.getPublicLeagueBySlug(slug);
  }

  @Get('brands')
  @Public()
  @ApiOperation({ summary: 'List active visible kit brands' })
  async listBrands() {
    return this.publicCatalogue.listPublicBrands();
  }

  @Get('brands/:slug')
  @Public()
  @ApiOperation({ summary: 'Get active brand detail and published jerseys' })
  async getBrand(@Param('slug') slug: string) {
    return this.publicCatalogue.getPublicBrandBySlug(slug);
  }

  @Get('collections')
  @Public()
  @ApiOperation({ summary: 'List published product collections' })
  async listCollections() {
    return this.publicCatalogue.listPublicCollections();
  }

  @Get('collections/:slug')
  @Public()
  @ApiOperation({ summary: 'Get published collection metadata and eligible product IDs' })
  async getCollection(@Param('slug') slug: string) {
    return this.publicCatalogue.getPublicCollectionBySlug(slug);
  }

  @Get('collections/:slug/products')
  @Public()
  @ApiOperation({ summary: 'List published products belonging to a published collection' })
  async getCollectionProducts(@Param('slug') slug: string, @Query() query: PublicProductsQueryDto) {
    return this.publicCatalogue.getPublicCollectionProducts(slug, query);
  }

  @Get('search')
  @Public()
  @ApiOperation({
    summary: 'Indexed PostgreSQL full-text + trigram similarity search across published catalogue',
  })
  async search(@Query() query: PublicSearchQueryDto) {
    return this.publicCatalogue.searchPublicCatalogue(query);
  }

  @Get('filters')
  @Public()
  @ApiOperation({ summary: 'Get published catalogue filter facets and counts' })
  async getFilters() {
    return this.publicCatalogue.getPublicFilters();
  }

  @Get('sitemap-entries')
  @Public()
  @ApiOperation({ summary: 'Get canonical sitemap slugs for published products and collections' })
  async getSitemapEntries() {
    return this.publicCatalogue.getSitemapEntries();
  }
}
