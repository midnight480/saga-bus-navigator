import { consume, createRateLimitResponse, getPolicy } from '../lib/api-rate-limiter';

/** /api/* の前段で、公開REST APIと翻訳にレート制限をかける */
export const onRequest: PagesFunction = async (context) => {
  const request = context.request as any;
  const policy = getPolicy(request);
  if (policy) {
    const retryAfter = await consume(request, (caches as any).default, policy);
    if (retryAfter > 0) return createRateLimitResponse(retryAfter, policy.limit) as any;
  }
  return context.next();
};
