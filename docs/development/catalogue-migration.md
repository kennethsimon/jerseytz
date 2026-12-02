# Migrate the legacy catalogue

Take a backup and copy the catalogue JSON to a restricted staging workspace. Apply the Prisma migrations to a dedicated database. Run the importer from the repository root.

```sh
pnpm --filter @jerseytz/api exec tsx scripts/migrate-catalogue.ts /path/to/catalogue.json
pnpm --filter @jerseytz/api exec tsx scripts/migrate-catalogue.ts /path/to/catalogue.json --apply
```

The first command validates the source and reports counts without writes. The apply command requires `DATABASE_URL` and an empty catalogue. It creates records in a single transaction and preserves product and variant IDs, SKUs and aliases. The tool rejects invalid or duplicate references and stops when it encounters a conflict. Keep the source snapshot and exact import output for reconciliation.

Products and collections enter as drafts. Review the migrated prices and rules. For each media reference, verify usage rights and upload the approved file through the media workflow. Reattach ready assets, initialize tracked quantities through the opening-balance workflow, review the public preview and then publish. The importer reports legacy media references and quantities for review and leaves them out of the stock and media tables.
