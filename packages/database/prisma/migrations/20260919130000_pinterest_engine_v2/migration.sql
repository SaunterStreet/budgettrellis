-- Pinterest Production Engine V2: QA statuses + board intelligence.
--
-- RENDER_BLOCKED / MATH_BLOCKED give operators an explicit, persisted reason
-- a creative cannot proceed (render layout QA failure / financial math
-- ambiguity) instead of a silently failing queue job.
-- Board.keywords powers deterministic board recommendation.

ALTER TYPE "CreativeStatus" ADD VALUE 'RENDER_BLOCKED';
ALTER TYPE "CreativeStatus" ADD VALUE 'MATH_BLOCKED';

ALTER TABLE "Board" ADD COLUMN "keywords" JSONB NOT NULL DEFAULT '[]';

-- Seed keyword clusters for the eight launch boards (idempotent).
UPDATE "Board" SET keywords = '["budget","checklist","steps","how to","plan","system","routine","monthly budget"]' WHERE slug = 'budgeting-tips';
UPDATE "Board" SET keywords = '["save","savings","goal","monthly","weekly","daily","5,000","target"]' WHERE slug = 'saving-money';
UPDATE "Board" SET keywords = '["challenge","tracker","milestone","12-month","52-week","30-day","streak"]' WHERE slug = 'savings-challenges';
UPDATE "Board" SET keywords = '["paycheck","paid every","biweekly","bi-weekly","payday","per paycheck","26 paychecks"]' WHERE slug = 'paycheck-budgeting';
UPDATE "Board" SET keywords = '["frugal","cheap","no-spend","cut costs","save money on"]' WHERE slug = 'frugal-living';
UPDATE "Board" SET keywords = '["emergency","rainy day","safety net","unexpected expenses"]' WHERE slug = 'emergency-fund-tips';
UPDATE "Board" SET keywords = '["sinking fund","envelope","earmarked","car repair","holidays"]' WHERE slug = 'sinking-funds';
UPDATE "Board" SET keywords = '["ideas","ways to save","tips","smart moves","hacks"]' WHERE slug = 'money-saving-ideas';
