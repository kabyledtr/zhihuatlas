import type { PlatformId } from "../core/index.ts";
import { amazonConnector } from "./platforms/amazon.ts";
import { quoraConnector } from "./platforms/quora.ts";
import { redditConnector } from "./platforms/reddit.ts";
import type { PlatformConnector } from "./platforms/types.ts";
import { forumsConnector } from "./platforms/forums.ts";
import { xiaohongshuConnector } from "./platforms/xiaohongshu.ts";
import { zhihuConnector } from "./platforms/zhihu.ts";

export * from "./budget.ts";
export * from "./cache.ts";
export * from "./context.ts";
export * from "./errors.ts";
export type { FetchLike } from "./http.ts";
export * from "./normalize/quora.ts";
export * from "./normalize/reddit.ts";
export * from "./normalize/zhihu.ts";
export * from "./platforms/types.ts";
export { defaultZhihuQueries, type ZhidaBriefing, zhidaBriefing, zhidaQuestion } from "./platforms/zhihu.ts";
export { apifyLimits } from "./providers/apify.ts";
export {
  parseQuota,
  ZHIHU_QUOTA_GROUP,
  type ZhidaAnswer,
  type ZhidaModel,
  zhidaAsk,
  zhihuQuota,
} from "./providers/zhihu.ts";
export * from "./relay.ts";
export { amazonConnector, forumsConnector, quoraConnector, redditConnector, xiaohongshuConnector, zhihuConnector };

/** Connecteurs disponibles. Les autres plateformes du marché arrivent au fil des phases. */
export const connectors: Partial<Record<PlatformId, PlatformConnector>> = {
  reddit: redditConnector,
  quora: quoraConnector,
  zhihu: zhihuConnector,
};
