import { Global, Module } from '@nestjs/common';
import { AuthRateLimiterService } from './auth-rate-limiter.service.js';
import { CookieCsrfService } from './cookie-csrf.service.js';
import { IdentityCryptoService } from './crypto.service.js';
import { CustomerSessionService } from './customer-session.service.js';
import { StaffSessionService } from './staff-session.service.js';

@Global()
@Module({
  providers: [
    IdentityCryptoService,
    CookieCsrfService,
    AuthRateLimiterService,
    CustomerSessionService,
    StaffSessionService,
  ],
  exports: [
    IdentityCryptoService,
    CookieCsrfService,
    AuthRateLimiterService,
    CustomerSessionService,
    StaffSessionService,
  ],
})
export class SessionsModule {}
