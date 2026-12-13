# RecompOS v1.2 update
Overlay these files on the complete repository after Claude's update. Do not replace the entire repository with this archive. Back up existing app data first. Run `node --test tests/core.test.js`, then `npm ci`, `npm run build`, and your existing Android workflow from the complete repository.

Changes: editable calorie/protein paste review; multiline parsing; missing values require confirmation; 30-day dashboard with weight trend, weekly averages, logged-day protein adherence and training days; visible storage-write failures; basic backup record validation.

Limits: no full Vite/Android build or device testing was possible from the partial source archive. No changes to API keys, PR logic, data schema or carb/fat tracking. Parser remains heuristic; review every estimate. Backup validation is not exhaustive. Historical adherence uses current protein target.
