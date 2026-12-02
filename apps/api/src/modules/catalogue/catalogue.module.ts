import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { PersonalizationModule } from '../personalization/personalization.module.js';
import { SecurityAuditModule } from '../security-audit/security-audit.module.js';
import { SessionsModule } from '../sessions/sessions.module.js';
import { StaffIdentityModule } from '../staff-identity/staff-identity.module.js';
import { AdminCatalogueController } from './controllers/admin-catalogue.controller.js';
import { PublicCatalogueController } from './controllers/public-catalogue.controller.js';
import { CollectionsService } from './services/collections.service.js';
import { ProductsService } from './services/products.service.js';
import { PublicCatalogueService } from './services/public-catalogue.service.js';
import { TaxonomyService } from './services/taxonomy.service.js';

@Module({
  imports: [
    MediaModule,
    PersonalizationModule,
    SecurityAuditModule,
    SessionsModule,
    StaffIdentityModule,
  ],
  controllers: [PublicCatalogueController, AdminCatalogueController],
  providers: [TaxonomyService, CollectionsService, ProductsService, PublicCatalogueService],
  exports: [TaxonomyService, CollectionsService, ProductsService, PublicCatalogueService],
})
export class CatalogueModule {}
