# Configure Cloudflare R2

Create a private bucket and issue object read and write credentials scoped to it. Configure the API with `STORAGE_PROVIDER=r2`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. Store secrets in the deployment secret manager. Set `R2_ENDPOINT_URL` only if an explicit S3 endpoint is needed. An isolated S3-compatible service uses `STORAGE_PROVIDER=local-s3` plus an explicit endpoint and credentials.

Apply a bucket CORS rule for the approved admin origin. Permit `PUT` and the signed `Content-Type` header. Verify preflight and upload from the actual admin origin. Keep public bucket access disabled so quarantined objects stay private. Leave `R2_PUBLIC_BASE_URL` empty for controlled delivery through the storefront/API. If using an edge service, point this setting at the service and allow it to fetch only the approved `public/` derivative keys. [Cloudflare presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) · [Cloudflare CORS](https://developers.cloudflare.com/r2/buckets/cors/)

Upload a licensed test image from the admin. Verify ready status in the library, product attachment, storefront image retrieval and thumbnail generation. Reject an invalid MIME type and check expiration. Record the result in the Phase 12.3 report before launch.
