import { API_PREFIX, type ExchangeRates } from '@tradingnerd/core';
import type { FastifyInstance } from 'fastify';
import type { RatesService } from '../rates/RatesService.ts';

/**
 * What currencies are worth now (D9a), for a position's account in another one than its symbol's.
 */
export function registerRatesRoutes(app: FastifyInstance, rates: RatesService): void {
  app.get(`${API_PREFIX}/rates`, (): Promise<ExchangeRates> => rates.rates());
}
