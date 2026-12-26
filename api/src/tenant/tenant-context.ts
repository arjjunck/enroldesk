import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  type EntityManager,
  type EntityTarget,
  type ObjectLiteral,
  Repository,
} from 'typeorm';

interface TenantStore {
  /** The transactional manager bound to the request's tenant connection. */
  manager: EntityManager;
}

/**
 * Carries the current request's tenant-scoped EntityManager through the async
 * call stack, without threading it through every function signature.
 *
 * TenantTransactionInterceptor opens a transaction, drops to the restricted
 * role, binds `app.provider_id`, and runs the handler inside `run()`. Any query
 * a service issues via `scoped()` then executes on that same connection, so
 * row-level security applies. Think of it as a request-scoped `DbContext`: the
 * EF Core analogy is `AsyncLocal<DbContext>` plus an ambient `TransactionScope`.
 *
 * Outside a request (unit tests, scripts, the seed) there is no store, so
 * `scoped()` returns the caller's own injected repository unchanged — which is
 * why the service unit tests keep working with their fake repositories.
 */
@Injectable()
export class TenantContext {
  private readonly als = new AsyncLocalStorage<TenantStore>();

  /** Run `fn` with `manager` bound as the active tenant manager. */
  run<T>(manager: EntityManager, fn: () => T): T {
    return this.als.run({ manager }, fn);
  }

  /** The active tenant manager, or undefined when not inside a tenant request. */
  get activeManager(): EntityManager | undefined {
    return this.als.getStore()?.manager;
  }

  /**
   * The repository to query with: the request's tenant-scoped one when a tenant
   * transaction is active, otherwise the `fallback` the service already holds.
   */
  scoped<T extends ObjectLiteral>(fallback: Repository<T>): Repository<T> {
    const manager = this.activeManager;
    if (!manager) {
      return fallback;
    }
    return manager.getRepository(fallback.target as EntityTarget<T>);
  }
}
