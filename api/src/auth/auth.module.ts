import { Module } from '@nestjs/common';
import { AUTH_CONFIG, authConfigFromEnv } from './auth.config';
import { AuthService } from './auth.service';
import { RolesGuard } from './roles.guard';

/**
 * Authentication plumbing: resolved AuthConfig, token verification
 * (AuthService) and role enforcement (RolesGuard). Imported by TenantModule,
 * which re-exports it to feature modules.
 */
@Module({
  providers: [
    { provide: AUTH_CONFIG, useFactory: authConfigFromEnv },
    AuthService,
    RolesGuard,
  ],
  exports: [AUTH_CONFIG, AuthService, RolesGuard],
})
export class AuthModule {}
