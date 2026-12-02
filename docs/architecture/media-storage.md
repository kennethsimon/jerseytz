# Media storage

NestJS owns the upload intent, processing status, metadata, usage checks and delivery controls. The storage port supports a local test adapter and S3-compatible storage including Cloudflare R2. Local storage is constrained to development and test.

Authorized staff request a time-limited signed PUT. The client uploads to a quarantine key and then completes the intent. The API verifies the uploaded size, content signature and decoded dimensions before transforming raster images. Sharp normalizes orientation and strips source metadata. Processing produces 320, 640 and 1,280-pixel WebP variants without enlarging the original. The worker supports retries. Clients can also request processing completion during the API call.

Product attachment requires a ready asset. Public delivery resolves the media key through the API, which checks readiness and archive state before reading storage. An optional CDN can serve generated derivatives. Keep the upload bucket private and configure any edge delivery to expose only the derivative prefix. Archive checks catalogue references and retains binaries for audit and recovery. If the edge URL is enabled, its cache and archive policy need separate verification in staging.
