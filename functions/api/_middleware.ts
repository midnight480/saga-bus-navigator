import { consume, createRateLimitResponse, isRateLimited } from '../lib/public-rate-limiter';

/** /api/* の前段で、公開REST APIにレート制限をかける */
export const onRequest: PagesFunction = async (context) => {
  if (isRateLimited(context.request as any)) {
    let retryAfter = 0;
    try {
      retryAfter = await consume(context.request as any, (caches as any).default);
    } catch (error) {
      // 記録に失敗してもAPI自体は止めない
      console.error('[Rate Limit Error]', error);
    }
    if (retryAfter > 0) return createRateLimitResponse(retryAfter) as any;
  }
  return context.next();
};
